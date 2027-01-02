import { WEBSITE } from "virtual:manifest";
import { decodeEntities, normalizeText } from "../../../_shared/core/html";
import { fetchText } from "../../../_shared/core/http";
import { absUrl } from "../../../_shared/core/url";
import { emptyServer, resolveEpisodeServer } from "../../../_shared/onlinestream/provider-helpers";
import { AnimeSource } from "../../../_shared/onlinestream/source";
import { extractAnimegg } from "./extractor";

const SERVER = "default";
const VERSIONS = [
    { tab: "subbed-Animegg", label: "SUB" },
    { tab: "dubbed-Animegg", label: "DUB" },
    { tab: "raw-Animegg", label: "RAW" },
] as const;

const SEARCH_RE = /<a href="(\/series\/[^"]+)" class="mse">[\s\S]*?<h2>([\s\S]*?)<\/h2>/g;
const EPISODE_RE = /<a href="([^"]+)" class="anm_det_pop">[\s\S]*?<strong>(.*?)<\/strong>[\s\S]*?<i class="anititle">(.*?)<\/i>/g;
const EPISODE_SLUG_RE = /-episode-(\d+)/;
const TRAILING_NUMBER_RE = /(\d+)$/;
const QUOTES_RE = /['’`´"“”]/g;
const PUNCTUATION_RE = /[:;!?.,/\\|()\[\]{}<>~@#$%^&*_+=–—-]+/g;
const ORDINAL_SEASON_RE = /\b(\d+)(?:st|nd|rd|th)\s+season\b/gi;
const NUMBERED_SEASON_RE = /\bseason\s+(\d+)\b/gi;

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

    protected async findInstallments(id: string): Promise<EpisodeDetails[]> {
        const html = await fetchText(`${WEBSITE}/series/${id}`);
        if (!html) return [];

        return [...html.matchAll(EPISODE_RE)]
            .map(([, href = "", label = "", title = ""]) => ({
                id: href,
                number: parseInt(EPISODE_SLUG_RE.exec(href)?.[1] || TRAILING_NUMBER_RE.exec(label)?.[1] || "0", 10),
                url: absUrl(href, `${WEBSITE}/`),
                title: decodeEntities(title).trim(),
            }))
            .sort((a, b) => a.number - b.number);
    }

    protected async findEpisodeServer(episode: EpisodeDetails, server: string): Promise<EpisodeServer> {
        const html = await fetchText(absUrl(episode.id, `${WEBSITE}/`));
        if (!html) return emptyServer(server);

        const entries = VERSIONS.flatMap(({ tab, label }) => {
            const src = new RegExp(`<div id="${tab}"[^>]*>\\s*<iframe src="([^"]*)"`).exec(html)?.[1];

            return src ? [{ url: absUrl(src, `${WEBSITE}/`), label }] : [];
        });
        const serversMap: ServersMap = entries.length > 0 ? { [SERVER]: entries } : {};

        return resolveEpisodeServer(serversMap, server, (_, entry) => extractAnimegg(entry.url, entry.label));
    }

    private async fetchSearchResults(query: string): Promise<SearchResult[]> {
        const html = await fetchText(`${WEBSITE}/search/?q=${encodeURIComponent(query)}`);
        if (!html) return [];

        return [...html.matchAll(SEARCH_RE)].map(([, path = "", title = ""]) => ({
            id: path.replace("/series/", ""),
            title: decodeEntities(title).trim(),
            url: `${WEBSITE}${path}`,
            subOrDub: "both",
        }));
    }
}
