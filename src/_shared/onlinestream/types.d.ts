declare type Episode = EpisodeDetails & { audio?: string[]; preferredAudio?: AudioPreference }

declare type HostedVideoSource = VideoSource & { headers?: { [key: string]: string } }

declare type ExtractorResult = {
    sources: VideoSource[]
    headers?: { [key: string]: string }
}

declare type Extractor = (playerUrl: string, label: string) => Promise<ExtractorResult>

declare type ServerEntry = {
    url: string
    label: string
}

declare type ServersMap = Record<string, ServerEntry[]>

declare module "virtual:extractors-map" {
    export const EXTRACTORS: Record<string, Extractor>;
    export const EXTRACTOR_ALIASES: Record<string, string>;
}
