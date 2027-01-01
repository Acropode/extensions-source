import type { CatalogSource } from "../core/source";
import { episodeServerList } from "../onlinestream/provider-helpers";

export function createAnimeProvider(source: CatalogSource, servers: string[]) {
    const toRef = (nativeId: string): Ref => ({ providerId: "", type: "video", nativeId });

    return {
        getSettings(): AnimeSettings {
            return { episodeServers: servers.length > 0 ? episodeServerList(servers) : ["default"], supportsDub: true };
        },

        async search(opts: SearchOptions): Promise<SearchResult[]> {
            const { items } = await source.search({}, { q: opts.query, limit: 0 });

            return items.map(({ ref, name, extra }) => ({
                id: ref.nativeId,
                title: name,
                url: extra?.url ?? "",
                subOrDub: extra?.subOrDub ?? "both",
            }));
        },

        async findEpisodes(id: string): Promise<EpisodeDetails[]> {
            const { installments } = await source.list({}, toRef(id));

            return installments.map(({ ref, number, name, extra }, index) => ({
                id: ref.nativeId,
                number: number ?? index + 1,
                url: extra?.url ?? "",
                title: name,
            }));
        },

        async findEpisodeServer(episode: EpisodeDetails, server: string): Promise<EpisodeServer> {
            const ref = toRef(episode.id);
            const context = { server: server || "default" };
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
