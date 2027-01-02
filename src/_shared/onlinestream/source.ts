import { unavailable } from "../core/failure";
import { extractorNames } from "./extractors";
import { numberDuplicates } from "./provider-helpers";
import { settleSome } from "../core/settle";
import { CatalogSource, recall, sourceExpiry, stageText, store, toHandle } from "../core/source";
import { originOf } from "../core/url";

const EXPIRY_PARAM_RE = /[?&](?:e|exp|expires)=(\d{10})(?!\d)/g;
const EXPIRY_MARGIN_MS = 60 * 1000;
const HLS_MEDIA_TYPE = "application/vnd.apple.mpegurl";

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

function urlExpiry(url: string): number {
    let text = url;
    try {
        text = decodeURIComponent(url);
    } catch {}

    let expiry = Infinity;
    for (const [, seconds] of text.matchAll(EXPIRY_PARAM_RE)) expiry = Math.min(expiry, Number(seconds) * 1000);

    return expiry;
}

function secondsLeft({ videoSources }: EpisodeServer): number {
    const expiry = Math.min(...videoSources.map((video) => urlExpiry(video.url)));

    return (expiry - EXPIRY_MARGIN_MS - Date.now()) / 1000;
}

function earliest(date: string | undefined, url: string): string | undefined {
    const expiry = urlExpiry(url);

    return expiry < Date.parse(date ?? "") ? new Date(expiry).toISOString() : date;
}

function sourceIds(server: string, videos: VideoSource[]): string[] {
    const counts: Record<string, number> = {};

    return videos.map((video) => {
        const host = originOf(video.url)?.split("//")[1] ?? "";
        const id = [server, ...[audioOf(video), video.quality, host].map(encodeURIComponent)].join("|");
        const count = (counts[id] = (counts[id] ?? 0) + 1);

        return count > 1 ? `${id}|${count}` : id;
    });
}

function findVideo(id: string, server: string, videos: VideoSource[]): VideoSource | undefined {
    const ids = sourceIds(server, videos);
    const exact = ids.indexOf(id);
    if (exact !== -1) return videos[exact];

    const withoutHost = `${id.split("|").slice(0, 3).join("|")}|`;

    return videos[ids.findIndex((candidate) => candidate.startsWith(withoutHost))];
}

function openVideo(url: string, headers: Record<string, string>): Promise<Handle> {
    if (__SEANIME__ || !url.startsWith("data:")) return toHandle(url, headers);

    const playlist = decodeURIComponent(url.slice(url.indexOf(",") + 1, url.lastIndexOf("#")));

    return stageText(playlist, HLS_MEDIA_TYPE);
}

function toSource(id: string, server: string, video: VideoSource): Source {
    return {
        id,
        origin: video.type === "m3u8" ? "hls" : "http",
        capabilities: ["video"],
        expiresAt: earliest(sourceExpiry(), video.url),
        tracks: [{ id: "main", kind: "video", language: "und", label: video.quality }],
        ranges: [],
        choices: { server: __SEANIME__ ? server : id.split("|")[0]!, audio: audioOf(video), quality: "auto" },
    };
}

export function videoDelivery(findServer: (episode: Episode, server: string) => Promise<EpisodeServer>): Delivery {
    async function loadVideos(id: string, server: string, preferredAudio?: AudioPreference): Promise<EpisodeServer> {
        const key = `videos:${server}:${preferredAudio ?? ""}:${id}`;
        const cached = __SEANIME__ ? null : await recall<EpisodeServer>(key);
        if (cached && secondsLeft(cached) > 0) return cached;

        return store(
            key,
            () => findServer({ id, number: 0, url: "", preferredAudio }, server),
            (result) => result.videoSources.length === 0,
            secondsLeft,
        );
    }

    return {
        capability: "video",
        type: "video",
        installmentType: "video",

        async find(context, ref) {
            const servers = context.server ? [context.server] : serverNames();
            const found = await settleSome(servers.map(async (server) => ({ server, result: await loadVideos(ref.nativeId, server, context.audio) })));
            const seen = new Set<string>();
            const items: Source[] = [];

            for (const { server, result } of found) {
                const ids = sourceIds(server, result.videoSources);

                result.videoSources.forEach((video, index) => {
                    if (seen.has(video.url)) return;
                    seen.add(video.url);
                    items.push(toSource(ids[index]!, result.server, video));
                });
            }

            const sorted = __SEANIME__ ? items : items.sort((a, b) => heightOf(b) - heightOf(a));
            const labels = numberDuplicates(sorted.map((item) => item.tracks[0]?.label ?? "Auto"));

            return {
                items: sorted.map((item, index) => ({ ...item, tracks: item.tracks.map((track) => ({ ...track, label: labels[index] })) })),
                state: "complete",
            };
        },

        async resolve(context, input) {
            const server = input.sourceId.split("|")[0] ?? "";
            const cached = await recall<EpisodeServer>(`videos:${server}:${context.audio ?? ""}:${input.ref.nativeId}`);
            const result = cached && secondsLeft(cached) > 0 ? cached : await loadVideos(input.ref.nativeId, server, context.audio);
            const video = findVideo(input.sourceId, server, result.videoSources);
            if (!video) throw unavailable("Source not found.");

            const handle = await openVideo(video.url, (video as HostedVideoSource).headers ?? result.headers);

            return { ...toSource(input.sourceId, result.server, video), expiresAt: earliest(handle.expiresAt, video.url), handle };
        },

        choices(installments): SourceListResult["choices"] {
            if (__SEANIME__) return {};

            return {
                server: serverNames().map((server) => ({ id: server, label: server })),
                audio: toAudioChoices(installments.flatMap((installment) => installment.audio ?? []).map((audio) => audio.toLowerCase())),
                quality: [{ id: "auto", label: "Auto" }],
            };
        },
    };
}

export abstract class AnimeSource extends CatalogSource {
    readonly delivery = videoDelivery((episode, server) => this.findEpisodeServer(episode, server));

    protected abstract override findInstallments(id: string): Promise<Episode[] | null>;

    protected abstract findEpisodeServer(episode: Episode, server: string): Promise<EpisodeServer>;
}
