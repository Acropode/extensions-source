import { WEBSITE } from "virtual:manifest";
import { getText, loadHtml, normalizeText, toArray } from "../../../_shared/core/html";
import { fetchText } from "../../../_shared/core/http";
import { absUrl } from "../../../_shared/core/url";
import { emptyServer, filterByAudio, resolveEpisodeServer } from "../../../_shared/onlinestream/provider-helpers";
import { AnimeSource } from "../../../_shared/onlinestream/source";
import { extractAnimegg } from "./extractor";

const SERVER = "default";
const VERSIONS = [
    { tab: "subbed-Animegg", label: "SUB" },
    { tab: "dubbed-Animegg", label: "DUB" },
    { tab: "raw-Animegg", label: "RAW" },
] as const;

const EPISODE_SLUG_RE = /-episode-(\d+)/;
const TRAILING_NUMBER_RE = /(\d+)$/;
const QUOTES_RE = /['’`´"“”]/g;
const PUNCTUATION_RE = /[:;!?.,/\\|()\[\]{}<>~@#$%^&*_+=–—-]+/g;
const ORDINAL_SEASON_RE = /\b(\d+)(?:st|nd|rd|th)\s+season\b/gi;
const NUMBERED_SEASON_RE = /\bseason\s+(\d+)\b/gi;

function findNear(anchor: Selection, selector: string): string {
    let node = anchor;

    while (node.length() > 0 && node.find("a.anm_det_pop").length() <= 1) {
        const match = node.find(selector).first();
        if (match.length() > 0) return getText(match);
        node = node.parent();
    }

    return "";
}

function findVersions(html: string): { url: string; label: string }[] {
    const $ = loadHtml(html);

    return VERSIONS.flatMap(({ tab, label }) => {
        const src = $(`div#${tab} iframe[src]`).first().attr("src");

        return src ? [{ url: absUrl(src, `${WEBSITE}/`), label }] : [];
    });
}

function sanitizeQuery(text: string): string {
    return normalizeText(text.replace(QUOTES_RE, "").replace(PUNCTUATION_RE, " "));
}

function toOrdinal(value: string): string {
    const number = parseInt(value, 10);
    const teen = number % 100 >= 11 && number % 100 <= 13;
    const suffix = teen ? "th" : (["th", "st", "nd", "rd"][number % 10] ?? "th");

    return `${number}${suffix}`;
}

function swapSeason(query: string): string {
    const swapped = query.replace(ORDINAL_SEASON_RE, "Season $1");

    return swapped !== query ? swapped : query.replace(NUMBERED_SEASON_RE, (_, number: string) => `${toOrdinal(number)} Season`);
}

function searchQueries(query: string): string[] {
    const raw = normalizeText(query);
    const sanitized = sanitizeQuery(raw);
    const candidates = [raw, sanitized, swapSeason(raw), swapSeason(sanitized)];

    return [...new Set(candidates.filter(Boolean))];
}

export class Provider extends AnimeSource {
    protected async searchTitles(query: string): Promise<SearchResult[]> {
        for (const [index, candidate] of searchQueries(query).entries()) {
            const search = this.fetchSearchResults(candidate);
            const results = await (index === 0 ? search : search.catch(() => []));
            if (results.length > 0) return results;
        }

        return [];
    }

    protected async findInstallments(id: string): Promise<Episode[]> {
        const html = await fetchText(`${WEBSITE}/series/${id}`);
        if (!html) return [];

        const episodes = toArray(loadHtml(html)("a.anm_det_pop[href]"))
            .map((anchor) => {
                const href = anchor.attr("href") ?? "";
                const label = findNear(anchor, "strong");

                return {
                    id: href,
                    number: parseInt(EPISODE_SLUG_RE.exec(href)?.[1] || TRAILING_NUMBER_RE.exec(label)?.[1] || "0", 10),
                    url: absUrl(href, `${WEBSITE}/`),
                    title: findNear(anchor, "i.anititle"),
                };
            })
            .sort((a, b) => a.number - b.number);

        const audio = __SEANIME__ ? [] : await this.findAudio(episodes);

        return episodes.map((episode) => ({ ...episode, audio }));
    }

    protected async findEpisodeServer(episode: Episode, server: string): Promise<EpisodeServer> {
        const html = await fetchText(absUrl(episode.id, `${WEBSITE}/`));
        if (!html) return emptyServer(server);

        const entries = findVersions(html);
        const serversMap: ServersMap = entries.length > 0 ? { [SERVER]: entries } : {};

        return resolveEpisodeServer(filterByAudio(serversMap, episode.preferredAudio, (entry) => entry.label), server, (_, entry) => extractAnimegg(entry.url, entry.label));
    }

    private async findAudio(episodes: EpisodeDetails[]): Promise<string[]> {
        const samples = [...new Set([episodes[0], episodes[episodes.length - 1]].flatMap((episode) => (episode ? [episode.url] : [])))];
        const pages = await Promise.all(samples.map((url) => fetchText(url).catch(() => null)));

        return [...new Set(pages.flatMap((page) => (page ? findVersions(page).map(({ label }) => label) : [])))];
    }

    private async fetchSearchResults(query: string): Promise<SearchResult[]> {
        const html = await fetchText(`${WEBSITE}/search/?q=${encodeURIComponent(query)}`);
        if (!html) return [];

        return toArray(loadHtml(html)('a.mse[href^="/series/"]')).flatMap((anchor) => {
            const path = anchor.attr("href") ?? "";
            const title = getText(anchor.find("h2").first());

            return title ? [{ id: path.replace("/series/", ""), title, url: `${WEBSITE}${path}`, subOrDub: "both" as const }] : [];
        });
    }
}
