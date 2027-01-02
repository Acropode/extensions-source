import { WEBSITE } from "virtual:manifest";
import { createTtlCache } from "../../../_shared/core/cache";
import { decodeEntities, getText, joinPieces, normalizeText, scriptContaining, loadHtml } from "../../../_shared/core/html";
import { fetchForm, fetchJson, fetchText } from "../../../_shared/core/http";
import { parseJson } from "../../../_shared/core/json";
import { settleSome } from "../../../_shared/core/settle";
import { absUrl, relativePath, trimLeadingSlashes } from "../../../_shared/core/url";
import { extract, hasExtractor } from "../../../_shared/onlinestream/extractors";
import { emptyServer, filterByAudio, noSources, resolveEpisodeServer } from "../../../_shared/onlinestream/provider-helpers";
import { AnimeSource } from "../../../_shared/onlinestream/source";
import type { EpisodeId, LecteursInfos, LinkEntry, SeasonLinks, SeasonPath } from "./dto";

const CACHE_TTL_MS = 6 * 60 * 60 * 1000;
const SEARCH_LIMIT = 10;
const ANIME_META_RE = /\banime\b/i;
const JS_TOKEN_RE = /(["'])(?:\\.|(?!\1)[^\\\n])*\1|\/\/[^\n]*|\/\*[\s\S]*?\*\//g;
const EPS_ARRAY_RE = /(?:var|let|const)\s+eps\d+\s*=\s*\[((?:[^\]"']|"[^"]*"|'[^']*')*)\]/g;
const QUOTED_RE = /(["'])(.*?)\1/g;
const LECTEURS_RE = /lecteursInfos\s*=\s*(\{[\s\S]*?\})\s*;/;
const EPS_DECL_RE = /(?:var|let|const)\s+eps\d+\s*=\s*\[/;
const EPS_META_RE = /epsMeta\s*=\s*(\{[\s\S]*?\})\s*;/;
const EPS_TOKEN_RE = /epsJeton\s*=\s*(["'])(.*?)\1/;
const LINK_REF_RE = /^lien:(\d+)$/;
const WWW_RE = /^www\./;
const PANNEAU_CALL_RE = /^[ \t]*panneauAnime\(\s*(?:"([^"]*)"|'([^']*)')\s*,\s*(?:"([^"]*)"|'([^']*)')/gm;
const BLOCK_COMMENT_RE = /\/\*[\s\S]*?\*\//g;
const EPISODE_RANGE_RE = /\[\s*[EÉ]pisodes?\s+(\d+)\s+[àa]\s+\d+\s*\]/i;
const LANGUES_RE = /languesDispo\s*=\s*(\[[^\]]*\])/;

function searchTitle(heading: Selection): string {
    let title = "";
    let markOnLeft = false;

    heading.contents().each((_, node) => {
        const text = node.text();
        if (!text) return;

        const isMark = node.is("mark");
        title = isMark === markOnLeft ? title + text : joinPieces(title, text, markOnLeft);
        markOnLeft = isMark;
    });

    return normalizeText(title);
}

function splitSeasonPath(path: string): SeasonPath | null {
    const [rawPath = "", rawStart = ""] = path.split("#");
    const segments = trimLeadingSlashes(rawPath).split("/").filter(Boolean);
    const lang = segments.pop();
    const start = Number.parseInt(rawStart, 10);

    return lang && segments.length > 0 ? { base: segments.join("/"), lang, start: start >= 1 ? start : 1 } : null;
}

function parseEpisodeStart(name: string | null): number {
    const start = Number.parseInt(EPISODE_RANGE_RE.exec(name ?? "")?.[1] ?? "", 10);

    return start >= 1 ? start : 1;
}

function pageUrl(base: string, lang: string): string {
    return `${WEBSITE}/${base}/${lang}/`;
}

function serverNameFor(host: string, lecteurs: LecteursInfos): string {
    const name = host.toLowerCase();

    return (lecteurs[name] ?? lecteurs[name.replace(WWW_RE, "")])?.nom ?? name;
}

function parseAvailableLangs(html: string): string[] {
    const script = scriptContaining(html, "languesDispo");
    const raw = script ? LANGUES_RE.exec(script)?.[1] : undefined;
    const langs = raw ? parseJson<unknown[]>(raw) : null;

    return (langs ?? []).filter((lang): lang is string => typeof lang === "string");
}

function parseLecteurs(html: string): LecteursInfos {
    const script = scriptContaining(html, "lecteursInfos");
    const raw = script ? LECTEURS_RE.exec(script)?.[1] : undefined;

    return (raw ? parseJson<LecteursInfos>(raw) : null) ?? {};
}

function parseSeasonLinks(html: string): SeasonLinks | null {
    const script = scriptContaining(html, EPS_DECL_RE);
    if (!script) return null;

    const source = script.replace(JS_TOKEN_RE, (match) => (match.startsWith("/") ? "" : match));
    const token = EPS_TOKEN_RE.exec(source)?.[2];
    if (!token) return null;

    const lists = [...source.matchAll(EPS_ARRAY_RE)].map(([, body = ""]) => [...body.matchAll(QUOTED_RE)].map(([, , ref = ""]) => LINK_REF_RE.exec(ref)?.[1] ?? ""));
    const meta = parseJson<Record<string, string[]>>(EPS_META_RE.exec(source)?.[1] ?? "") ?? {};

    return { lists, meta, token };
}

export class Provider extends AnimeSource {
    private readonly cachePage = createTtlCache<string>(CACHE_TTL_MS);
    private readonly cacheCatalogue = createTtlCache<string>(CACHE_TTL_MS, "catalogue");
    private readonly cacheLang = createTtlCache<SeasonLinks>(CACHE_TTL_MS);

    protected async searchTitles(query: string): Promise<SearchResult[]> {
        const html = await fetchForm(`${WEBSITE}/template-php/defaut/fetch.php`, { query });
        if (!html) return [];

        const animes: { url: string; title: string }[] = [];

        loadHtml(html)("a.asn-search-result").each((_, block) => {
            const href = block.attr("href");
            const meta = getText(block.find("p.asn-search-meta").first());
            const title = searchTitle(block.find("h3.asn-search-result-title").first());

            if (!href || !title || !ANIME_META_RE.test(meta)) return;

            animes.push({ url: absUrl(href, `${WEBSITE}/`), title });
        });

        const groups = await settleSome(animes.slice(0, SEARCH_LIMIT).map((anime) => this.findSeasons(anime.url, anime.title)));
        const seen = new Set<string>();

        return groups.flat().filter((result) => {
            if (seen.has(result.id)) return false;
            seen.add(result.id);
            return true;
        });
    }

    protected async findInstallments(id: string): Promise<Episode[]> {
        const season = splitSeasonPath(id);
        if (!season) return [];

        const links = await this.loadLang(season.base, season.lang);
        const count = Math.max(0, ...(links?.lists ?? []).map((list) => list.length));

        const languages = __SEANIME__ || count === 0 ? [] : await this.loadLanguages(season.base, season.lang);

        return Array.from({ length: count }, (_, index) => {
            const number = season.start + index;
            const episodeId = JSON.stringify({ base: season.base, lang: season.lang, index } satisfies EpisodeId);
            const audio = languages.filter(({ links: other }) => other?.lists.some((list) => list[index])).map(({ lang }) => lang);
            return { id: episodeId, number, url: pageUrl(season.base, season.lang), title: `Episode ${number}`, audio };
        });
    }

    protected async findEpisodeServer(episode: Episode, server: string): Promise<EpisodeServer> {
        const episodeInfo = parseJson<EpisodeId>(episode.id);
        if (!episodeInfo) return emptyServer(server);

        const serversMap = await this.getServers(episodeInfo);

        return resolveEpisodeServer(
            filterByAudio(serversMap, episode.preferredAudio, (entry) => entry.lang),
            server,
            async (name, { id, lang }) => {
                const url = await this.resolveLink(episodeInfo.base, lang, id);

                return url ? extract(name, url, lang.toUpperCase()) : noSources();
            },
            hasExtractor,
        );
    }

    private fetchPage(url: string): Promise<string | null> {
        return this.cachePage(url, () => fetchText(url));
    }

    private async findSeasons(catalogueUrl: string, title: string): Promise<SearchResult[]> {
        const html = await this.cacheCatalogue(catalogueUrl, () => fetchText(catalogueUrl));
        if (!html) return [];

        const base = catalogueUrl.endsWith("/") ? catalogueUrl : `${catalogueUrl}/`;
        const panels: { href: string; name: string | null; start: number }[] = [];

        loadHtml(html)("a.oe-panneau").each((_, block) => {
            const href = block.attr("href");
            if (!href || block.is(".oe-panneau-scan")) return;

            panels.push({ href, name: getText(block.find("span.oe-panneau-nom").first()) || null, start: 1 });
        });

        const entries = panels.length > 0
            ? panels
            : [...html.replace(BLOCK_COMMENT_RE, "").matchAll(PANNEAU_CALL_RE)].map((match) => {
                const name = decodeEntities(match[1] ?? match[2] ?? "").trim() || null;
                return { href: match[3] ?? match[4] ?? "", name, start: parseEpisodeStart(name) };
            });

        return entries.flatMap(({ href, name, start }) => {
            if (!href) return [];

            const url = absUrl(href, base);
            const path = relativePath(url);
            if (!splitSeasonPath(path)) return [];

            return [{
                id: start > 1 ? `${path}#${start}` : path,
                title: name ? `${title}: ${name}` : title,
                url,
                subOrDub: "both" as const,
            }];
        });
    }

    private async getServers(episodeInfo: EpisodeId): Promise<Record<string, LinkEntry[]>> {
        const firstHtml = await this.fetchPage(pageUrl(episodeInfo.base, episodeInfo.lang));
        if (!firstHtml) return {};

        const lecteurs = parseLecteurs(firstHtml);
        const seasons = await this.loadLanguages(episodeInfo.base, episodeInfo.lang);

        const servers: Record<string, LinkEntry[]> = {};

        for (const { lang, links } of seasons) {
            for (const list of links?.lists ?? []) {
                const id = list[episodeInfo.index];
                const host = id ? links?.meta[id]?.[0] : undefined;

                if (id && host) (servers[serverNameFor(host, lecteurs)] ??= []).push({ id, lang });
            }
        }

        return servers;
    }

    private async loadLanguages(base: string, requested: string): Promise<{ lang: string; links: SeasonLinks | null }[]> {
        const html = await this.fetchPage(pageUrl(base, requested));
        const langs = html ? parseAvailableLangs(html) : [];

        return Promise.all(
            (langs.length > 0 ? langs : [requested]).map(async (lang) => {
                const links = this.loadLang(base, lang);

                return { lang, links: await (lang === requested ? links : links.catch(() => null)) };
            }),
        );
    }

    private loadLang(base: string, lang: string): Promise<SeasonLinks | null> {
        return this.cacheLang(`${base}/${lang}`, async () => {
            const html = await this.fetchPage(pageUrl(base, lang));

            return html ? parseSeasonLinks(html) : null;
        });
    }

    private async resolveLink(base: string, lang: string, id: string): Promise<string | null> {
        const links = await this.loadLang(base, lang);
        if (!links) return null;

        const query = new URLSearchParams({ j: links.token, l: id }).toString();
        const data = await fetchJson<{ u?: string }>(`${WEBSITE}/api/lien.php?${query}`, { noCloudflareBypass: true });

        return data?.u ?? null;
    }
}
