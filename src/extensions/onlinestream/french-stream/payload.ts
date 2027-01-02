import { WEBSITE } from "virtual:manifest";
import { createTtlCache } from "../../../_shared/core/cache";
import { decodeEntities } from "../../../_shared/core/html";
import { fetchForm, fetchJson } from "../../../_shared/core/http";
import { parseJson } from "../../../_shared/core/json";
import { extract, hasExtractor } from "../../../_shared/onlinestream/extractors";
import { emptyServer, filterByAudio, resolveEpisodeServer } from "../../../_shared/onlinestream/provider-helpers";
import { AnimeSource } from "../../../_shared/onlinestream/source";
import type { EpisodeId, EpisodesData, FilmData, MovieEpisodeId, TvEpisodeId } from "./dto";

const CACHE_TTL_MS = 6 * 60 * 60 * 1000;
const IGNORED_SERVERS = new Set(["premium"]);
const NON_VERSION_KEYS = new Set(["info"]);

const SEARCH_RE = /location\.href='\/(\d+)-([^']+?)\.html'(?:(?!location\.href=)[\s\S])*?<div class='search-title'>([^<]+)<\/div>/g;

function hasPlayer(servers: Record<string, string | null> | undefined): boolean {
    return Object.entries(servers ?? {}).some(([name, url]) => !IGNORED_SERVERS.has(name) && Boolean(url));
}

function filmAudio(film: FilmData): string[] {
    const versions = Object.entries(film.players ?? {})
        .filter(([name]) => !IGNORED_SERVERS.has(name))
        .flatMap(([, entries]) => Object.entries(entries).filter(([, url]) => url));

    return [...new Set(versions.map(([version]) => (version === "default" ? "VO" : version)))];
}

function episodeVersions(data: EpisodesData): [string, EpisodesData[string]][] {
    return Object.entries(data).filter(([key]) => !NON_VERSION_KEYS.has(key));
}

export class Provider extends AnimeSource {
    private readonly cacheEpisodes = createTtlCache<EpisodesData>(CACHE_TTL_MS, "episodes");

    private readonly cacheFilm = createTtlCache<FilmData>(CACHE_TTL_MS, "film");

    protected async searchTitles(query: string): Promise<SearchResult[]> {
        const html = await fetchForm(`${WEBSITE}/engine/ajax/search.php`, { query, page: "1" });
        if (!html) return [];

        return [...html.matchAll(SEARCH_RE)].map(([, id = "", slug = "", title = ""]) => ({
            id,
            title: decodeEntities(title.trim()),
            url: `${WEBSITE}/${id}-${slug}.html`,
            subOrDub: "both",
        }));
    }

    protected async findInstallments(id: string): Promise<Episode[]> {
        const json = await this.fetchEpisodesData(id);
        if (!json) return [];

        const url = `${WEBSITE}/index.php?newsid=${encodeURIComponent(id)}`;
        const episodeNumbers = new Set(episodeVersions(json).flatMap(([, episodes]) => Object.keys(episodes ?? {})));

        if (episodeNumbers.size === 0) {
            const film = await this.fetchFilmData(id);
            if (!film || Object.keys(film.players ?? {}).length === 0) return [];

            return [{ id: JSON.stringify({ id, type: "movie" }), number: 1, url, title: "Film", audio: filmAudio(film) }];
        }

        const episodes = new Map<number, string>();

        for (const num of episodeNumbers) {
            const number = parseFloat(num);
            if (Number.isFinite(number) && !episodes.has(number)) episodes.set(number, num);
        }

        return [...episodes]
            .sort(([a], [b]) => a - b)
            .map(([number, num]) => {
                const episodeId = JSON.stringify({ id, type: "tv", num });
                const audio = episodeVersions(json).flatMap(([version, list]) => (hasPlayer(list?.[num]) ? [version] : []));

                return { id: episodeId, number, url, title: `Episode ${num}`, audio };
            });
    }

    protected async findEpisodeServer(episode: Episode, server: string): Promise<EpisodeServer> {
        const episodeInfo = parseJson<EpisodeId>(episode.id);
        if (!episodeInfo) return emptyServer(server);

        const serversMap = episodeInfo.type === "tv"
            ? await this.getTvServers(episodeInfo)
            : await this.getMovieServers(episodeInfo);

        return resolveEpisodeServer(filterByAudio(serversMap, episode.preferredAudio, (entry) => entry.label), server, (name, entry) => extract(name, entry.url, entry.label.toUpperCase()), hasExtractor);
    }

    private fetchEpisodesData(id: string): Promise<EpisodesData | null> {
        return this.cacheEpisodes(id, () => fetchJson<EpisodesData>(`${WEBSITE}/ep-data.php?id=${encodeURIComponent(id)}`));
    }

    private fetchFilmData(id: string): Promise<FilmData | null> {
        return this.cacheFilm(id, () => fetchJson<FilmData>(`${WEBSITE}/engine/ajax/film_api.php?id=${encodeURIComponent(id)}`));
    }

    private async getTvServers(episodeInfo: TvEpisodeId): Promise<ServersMap> {
        const json = (await this.fetchEpisodesData(episodeInfo.id)) ?? {};
        const map: ServersMap = {};

        for (const [version, episodes] of episodeVersions(json)) {
            const servers = episodes?.[episodeInfo.num] ?? {};

            for (const [name, url] of Object.entries(servers)) {
                if (IGNORED_SERVERS.has(name) || !url) continue;
                (map[name] ??= []).push({ url, label: version });
            }
        }

        return map;
    }

    private async getMovieServers(episodeInfo: MovieEpisodeId): Promise<ServersMap> {
        const json = await this.fetchFilmData(episodeInfo.id);
        const map: ServersMap = {};

        for (const [name, versions] of Object.entries(json?.players ?? {})) {
            if (IGNORED_SERVERS.has(name)) continue;

            const entries = Object.entries(versions);
            const specificUrls = new Set(entries.filter(([version]) => version !== "default").map(([, url]) => url));

            for (const [version, url] of entries) {
                if (!url) continue;
                if (version === "default" && specificUrls.has(url)) continue;

                (map[name] ??= []).push({ url, label: version === "default" ? "VO" : version });
            }
        }

        return map;
    }
}
