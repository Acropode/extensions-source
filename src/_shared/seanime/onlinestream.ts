import type { CatalogSource } from "../core/source";
import { episodeServerList } from "../onlinestream/provider-helpers";

const AUDIO_SUFFIX_RE = /\$(sub|dub)$/;

function splitId(id: string): { nativeId: string; suffix: string; audio?: AudioPreference } {
    const match = AUDIO_SUFFIX_RE.exec(id);

    return match ? { nativeId: id.slice(0, match.index), suffix: match[0], audio: match[1] as AudioPreference } : { nativeId: id, suffix: "" };
}

export function createAnimeProvider(source: CatalogSource, servers: string[]) {
    const toRef = (nativeId: string): Ref => ({ providerId: "", type: "video", nativeId });

    return {
        getSettings(): AnimeSettings {
            return { episodeServers: servers.length > 0 ? episodeServerList(servers) : ["default"], supportsDub: true };
        },

        async search(opts: SearchOptions): Promise<SearchResult[]> {
            const { items } = await source.search({}, { q: opts.query, limit: 0 });

            return items.map(({ ref, name, extra }) => ({
                id: `${ref.nativeId}$${opts.dub ? "dub" : "sub"}`,
                title: name,
                url: extra?.url ?? "",
                subOrDub: extra?.subOrDub ?? "both",
            }));
        },

        async findEpisodes(id: string): Promise<EpisodeDetails[]> {
            const { nativeId, suffix } = splitId(id);
            const { installments } = await source.list({}, toRef(nativeId));

            return installments.map(({ ref, number, name, extra }, index) => ({
                id: `${ref.nativeId}${suffix}`,
                number: number ?? index + 1,
                url: extra?.url ?? "",
                title: name,
            }));
        },

        async findEpisodeServer(episode: EpisodeDetails, server: string): Promise<EpisodeServer> {
            const { nativeId, audio } = splitId(episode.id);
            const ref = toRef(nativeId);
            const context = { server: server || "default", audio };
            const { items } = await source.delivery.find(context, ref);
            const videoSources: VideoSource[] = [];
            let headers: Record<string, string> = {};

            for (const item of items) {
                const { handle } = await source.delivery.resolve(context, { ref, sourceId: item.id });
                if (!handle?.url) continue;

                headers = { ...headers, ...handle.headers };
                videoSources.push({
                    url: handle.url,
                    type: item.origin === "hls" ? "m3u8" : "mp4",
                    quality: item.tracks[0]?.label ?? "Auto",
                    subtitles: [],
                });
            }

            return { server: items[0]?.choices?.server ?? server, headers, videoSources };
        },
    };
}
