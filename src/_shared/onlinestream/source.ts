import { extractorNames } from "./extractors";
import { readRecord, recall, rememberNames, sourceExpiry, store, toHandle, toRecords, toRef } from "../core/source";

export abstract class AnimeSource implements ProviderSource {
    readonly capability = "video";

    protected abstract searchAnime(opts: { query: string }): Promise<SearchResult[]>;

    protected abstract findEpisodes(id: string): Promise<EpisodeDetails[]>;

    protected abstract findEpisodeServer(episode: EpisodeDetails, server: string): Promise<EpisodeServer>;

    async search(_context: Context, query: Query): Promise<SourceRecords> {
        return rememberNames(toRecords("video", await this.searchAnime({ query: query.q ?? "" })));
    }

    read(_context: Context, ref: Ref): Promise<SourceRecord> {
        return readRecord(ref);
    }

    async list(_context: Context, ref: Ref): Promise<SourceListResult> {
        const episodes = await this.findEpisodes(ref.nativeId);

        return {
            installments: episodes.map(({ id, number, title, url }) => ({ ref: toRef("video", id), number, name: title, extra: { url } })),
            choices: { server: extractorNames().map((id) => ({ id, label: id })) },
        };
    }

    async find(context: Context, ref: Ref): Promise<SourcePage> {
        const servers = context.server ? [context.server] : extractorNames();
        const found = await Promise.all(servers.map(async (server) => ({ server, result: await this.loadVideos(ref.nativeId, server) })));
        const seen = new Set<string>();
        const items: Source[] = [];

        for (const { server, result } of found) {
            result.videoSources.forEach((video, index) => {
                if (seen.has(video.url)) return;
                seen.add(video.url);
                items.push(this.toSource(`${server}|${index}`, result.server, video));
            });
        }

        return { items, state: "complete" };
    }

    async resolve(_context: Context, input: SourceResolveInput): Promise<Source> {
        const [server = "", index = ""] = input.sourceId.split("|");
        const result = (await recall<EpisodeServer>(`videos:${server}:${input.ref.nativeId}`)) ?? (await this.loadVideos(input.ref.nativeId, server));
        const video = result.videoSources[Number(index)];
        if (!video) throw { code: "unavailable", message: "Source not found." };

        const handle = await toHandle(video.url, result.headers);

        return { ...this.toSource(input.sourceId, result.server, video), expiresAt: handle.expiresAt, handle };
    }

    private toSource(id: string, server: string, video: VideoSource): Source {
        return {
            id,
            origin: video.type === "m3u8" ? "hls" : "http",
            capabilities: ["video"],
            expiresAt: sourceExpiry(),
            tracks: [{ id: "main", kind: "video", language: "und", label: video.quality }],
            ranges: [],
            choices: { server },
        };
    }

    private loadVideos(id: string, server: string): Promise<EpisodeServer> {
        return store(
            `videos:${server}:${id}`,
            () => this.findEpisodeServer({ id, number: 0, url: "" }, server),
            (result) => result.videoSources.length === 0,
        );
    }
}
