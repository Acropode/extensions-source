import { ErrorCollector, errorCollector } from "../core/settle";
type CollectedSources = {
    headers: { [key: string]: string };
    videoSources: VideoSource[];
};

const AUDIO_RES: Record<AudioPreference, RegExp> = { dub: /^(?:vf|dub)/i, sub: /^(?:vostfr|vo$|sub|raw)/i };

type ExtractFn<T> = (serverName: string, entry: T) => Promise<ExtractorResult>;

export function noSources(): ExtractorResult {
    return { sources: [] };
}

export function videoSource(type: VideoSourceType, url: string, label: string, quality?: string | null): VideoSource {
    return { url, type, quality: `${quality || "Auto"} - ${label}`, label, subtitles: [] };
}

export function numberDuplicates(labels: string[]): string[] {
    const used = new Set<string>();

    return labels.map((label) => {
        let unique = label;
        for (let count = 2; used.has(unique); count++) unique = `${label} (${count})`;
        used.add(unique);

        return unique;
    });
}

function withUniqueQualities(videos: VideoSource[]): VideoSource[] {
    const qualities = numberDuplicates(videos.map((video) => video.quality));

    return videos.map((video, index) => ({ ...video, quality: qualities[index]! }));
}

export function emptyServer(server: string): EpisodeServer {
    return { server, headers: {}, videoSources: [] };
}

function capitalize(value: string): string {
    return value.charAt(0).toUpperCase() + value.slice(1);
}

export function episodeServerList(names: string[]): string[] {
    return names.map(capitalize);
}

function pickServer(availableServers: string[], server: string): string | undefined {
    const wanted = server.toLowerCase();
    const byName = availableServers.find((name) => name.toLowerCase().includes(wanted));
    if (byName) return byName;

    const legacy = /^server\s*(\d+)$/i.exec(server);
    return legacy?.[1] ? availableServers[parseInt(legacy[1], 10) - 1] : undefined;
}

async function collectSources<T>(serverName: string, entries: T[], extract: ExtractFn<T>, errors: ErrorCollector): Promise<CollectedSources> {
    const results = await Promise.all(entries.map(async (entry) => (await errors.attempt(extract(serverName, entry))) ?? noSources()));

    const videoSources: VideoSource[] = [];
    const headers: { [key: string]: string } = {};

    for (const result of results) {
        const sources = __SEANIME__ ? result.sources : result.sources.map((source): HostedVideoSource => ({ ...source, headers: result.headers ?? {} }));
        videoSources.push(...sources);
        Object.assign(headers, result.headers);
    }

    return { headers, videoSources };
}

export function filterByAudio<T>(
    serversMap: Record<string, T[]>,
    wanted: AudioPreference | undefined,
    audioOf: (entry: T) => string,
): Record<string, T[]> {
    if (!wanted) return serversMap;

    const filtered: Record<string, T[]> = {};
    for (const [name, entries] of Object.entries(serversMap)) {
        const matching = entries.filter((entry) => AUDIO_RES[wanted].test(audioOf(entry)));
        if (matching.length > 0) filtered[name] = matching;
    }

    return filtered;
}

export async function resolveEpisodeServer<T>(
    serversMap: Record<string, T[]>,
    server: string,
    extract: ExtractFn<T>,
    isSupported: (serverName: string) => boolean = () => true,
): Promise<EpisodeServer> {
    const availableServers = Object.keys(serversMap);
    const isDefault = !server || server === "default";
    const picked = isDefault ? undefined : pickServer(availableServers, server);
    if (!isDefault && picked === undefined) return emptyServer(server);

    const ordered = picked === undefined ? availableServers : [picked];
    const candidates = ordered.filter(isSupported);

    const errors = errorCollector();

    for (const name of candidates) {
        const collected = await collectSources(name, serversMap[name] ?? [], extract, errors);
        if (collected.videoSources.length > 0) return { server: name, ...collected, videoSources: withUniqueQualities(collected.videoSources) };
    }
    errors.rethrow();

    return emptyServer(candidates[0] ?? server);
}
