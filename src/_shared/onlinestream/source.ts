import { extractorNames } from "./extractors";
import { readRecord, recall, rememberNames, sourceExpiry, store, toHandle, toRecords, toRef } from "../core/source";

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

export abstract class AnimeSource implements ProviderSource {
    readonly capability = "video";

    protected abstract searchAnime(opts: { query: string }): Promise<SearchResult[]>;

    protected abstract findEpisodes(id: string): Promise<EpisodeDetails[]>;

    protected abstract findEpisodeServer(episode: EpisodeDetails, server: string): Promise<EpisodeServer>;

    async search(_context: Context, query: Query): Promise<SourceRecords> {
        if (!query.q?.trim()) return toRecords("video", []);

        return rememberNames(toRecords("video", await this.searchAnime({ query: query.q ?? "" })));
    }

    read(_context: Context, ref: Ref): Promise<SourceRecord> {
        return readRecord(ref);
    }

    async list(_context: Context, ref: Ref): Promise<SourceListResult> {
        const episodes = await this.findEpisodes(ref.nativeId);

        return {
            installments: episodes.map(({ id, number, title, url }) => ({ ref: toRef("video", id), number, name: title, extra: { url } })),
            choices: __SEANIME__ ? {} : await this.listChoices(episodes[0]?.id),
        };
    }

    async find(context: Context, ref: Ref): Promise<SourcePage> {
        const servers = context.server ? [context.server] : serverNames();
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

        return { items: __SEANIME__ ? items : items.sort((a, b) => heightOf(b) - heightOf(a)), state: "complete" };
    }

    async resolve(_context: Context, input: SourceResolveInput): Promise<Source> {
        const [server = "", index = ""] = input.sourceId.split("|");
        const result = (await recall<EpisodeServer>(`videos:${server}:${input.ref.nativeId}`)) ?? (await this.loadVideos(input.ref.nativeId, server));
        const video = result.videoSources[Number(index)];
        if (!video) throw { code: "unavailable", message: "Source not found." };

        const handle = await toHandle(video.url, result.headers);

        return { ...this.toSource(input.sourceId, result.server, video), expiresAt: handle.expiresAt, handle };
    }

    private async listChoices(episodeId?: string): Promise<SourceListResult["choices"]> {
        const servers = serverNames();
        const results = await Promise.all(episodeId ? servers.map((server) => this.loadVideos(episodeId, server).catch(() => null)) : []);
        const videos = results.flatMap((result) => result?.videoSources ?? []);

        return {
            server: servers.map((server) => ({ id: server, label: server })),
            audio: toAudioChoices(videos.map(audioOf)),
            quality: [{ id: "auto", label: "Auto" }],
        };
    }

    private toSource(id: string, server: string, video: VideoSource): Source {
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

    private async loadVideos(id: string, server: string): Promise<EpisodeServer> {
        const key = `videos:${server}:${id}`;
        const cached = __SEANIME__ ? null : await recall<EpisodeServer>(key);
        if (cached) return cached;

        return store(
            key,
            () => this.findEpisodeServer({ id, number: 0, url: "" }, server),
            (result) => result.videoSources.length === 0,
        );
    }
}
