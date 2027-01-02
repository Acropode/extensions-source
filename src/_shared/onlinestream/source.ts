import { unavailable } from "../core/failure";
import { extractorNames } from "./extractors";
import { settleSome } from "../core/settle";
import { CatalogSource, recall, sourceExpiry, store, toHandle } from "../core/source";

function serverNames(): string[] {
    const names = extractorNames();

    return names.length > 0 ? names : ["default"];
}

function toAudioChoices(ids: string[]): { id: string; label: string }[] {
    return [...new Set(ids.filter(Boolean))].map((id) => ({ id, label: id.toUpperCase() }));
}

function audioOf(video: VideoSource): string {
    return (video.label ?? "").toLowerCase();
}

function heightOf(source: Source): number {
    return parseInt(source.tracks[0]?.label ?? "", 10) || 0;
}

function toSource(id: string, server: string, video: VideoSource): Source {
    return {
        id,
        origin: video.type === "m3u8" ? "hls" : "http",
        capabilities: ["video"],
        expiresAt: sourceExpiry(),
        tracks: [{ id: "main", kind: "video", language: "und", label: video.quality }],
        ranges: [],
        choices: { server: __SEANIME__ ? server : id.split("|")[0]!, audio: audioOf(video), quality: "auto" },
    };
}

export function videoDelivery(findServer: (episode: EpisodeDetails, server: string) => Promise<EpisodeServer>): Delivery {
    async function loadVideos(id: string, server: string): Promise<EpisodeServer> {
        const key = `videos:${server}:${id}`;
        const cached = __SEANIME__ ? null : await recall<EpisodeServer>(key);
        if (cached) return cached;

        return store(
            key,
            () => findServer({ id, number: 0, url: "" }, server),
            (result) => result.videoSources.length === 0,
        );
    }

    return {
        capability: "video",
        type: "video",
        installmentType: "video",

        async find(context, ref) {
            const servers = context.server ? [context.server] : serverNames();
            const found = await settleSome(servers.map(async (server) => ({ server, result: await loadVideos(ref.nativeId, server) })));
            const seen = new Set<string>();
            const items: Source[] = [];

            for (const { server, result } of found) {
                result.videoSources.forEach((video, index) => {
                    if (seen.has(video.url)) return;
                    seen.add(video.url);
                    items.push(toSource(`${server}|${index}`, result.server, video));
                });
            }

            return { items: __SEANIME__ ? items : items.sort((a, b) => heightOf(b) - heightOf(a)), state: "complete" };
        },

        async resolve(_context, input) {
            const [server = "", index = ""] = input.sourceId.split("|");
            const result = (await recall<EpisodeServer>(`videos:${server}:${input.ref.nativeId}`)) ?? (await loadVideos(input.ref.nativeId, server));
            const video = result.videoSources[Number(index)];
            if (!video) throw unavailable("Source not found.");

            const handle = await toHandle(video.url, result.headers);

            return { ...toSource(input.sourceId, result.server, video), expiresAt: handle.expiresAt, handle };
        },

        async choices(episodeId): Promise<SourceListResult["choices"]> {
            if (__SEANIME__) return {};

            const servers = serverNames();
            const results = await Promise.all(episodeId ? servers.map((server) => loadVideos(episodeId, server).catch(() => null)) : []);
            const videos = results.flatMap((result) => result?.videoSources ?? []);

            return {
                server: servers.map((server) => ({ id: server, label: server })),
                audio: toAudioChoices(videos.map(audioOf)),
                quality: [{ id: "auto", label: "Auto" }],
            };
        },
    };
}

export abstract class AnimeSource extends CatalogSource {
    readonly delivery = videoDelivery((episode, server) => this.findEpisodeServer(episode, server));

    protected abstract findEpisodeServer(episode: EpisodeDetails, server: string): Promise<EpisodeServer>;
}
