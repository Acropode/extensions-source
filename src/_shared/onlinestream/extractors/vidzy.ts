import { fetchText } from "../../core/http";
import { settleSome } from "../../core/settle";
import { absUrl, queryParam, withQuery } from "../../core/url";
import { fetchHlsSources, isPlaylist } from "../hls";
import { noSources } from "../provider-helpers";

const SRC_RE = /\bSRC\s*=\s*"(https?:[^"]+)"/;
const ESCAPED_SLASH_RE = /\\\//g;
const SEGMENT_RE = /^(?!#)\S+/gm;
const URI_ATTRIBUTE_RE = /\bURI="([^"]+)"/g;
const OTHER_SCHEME_RE = /^(?!https?:)[a-z][a-z\d+.-]*:/i;

function sign(url: string, src: string): string {
    return withQuery(url, { s: queryParam(src, "s") ?? "", e: queryParam(src, "e") ?? "" });
}

async function hasSignedSegments(master: string): Promise<boolean> {
    const child = master.match(SEGMENT_RE)?.[0];
    const playlist = child ? await fetchText(child) : null;
    const segment = playlist?.match(SEGMENT_RE)?.[0];

    return segment !== undefined && queryParam(segment, "s") !== null;
}

async function signPlaylist(source: VideoSource, src: string): Promise<VideoSource | null> {
    const url = sign(source.url, src);
    const playlist = await fetchText(url);
    if (!isPlaylist(playlist)) return null;

    const signUri = (uri: string) => (OTHER_SCHEME_RE.test(uri) ? uri : sign(absUrl(uri, url), src));
    const signed = playlist
        .replace(SEGMENT_RE, signUri)
        .replace(URI_ATTRIBUTE_RE, (_, uri: string) => `URI="${signUri(uri)}"`);
    if (signed.includes("#EXT-X-STREAM-INF") && !(await hasSignedSegments(signed))) return null;

    return { ...source, url: `data:application/vnd.apple.mpegurl,${encodeURIComponent(signed)}#.m3u8` };
}

export async function extractVidzy(playerUrl: string, label: string): Promise<ExtractorResult> {
    const html = await fetchText(playerUrl);
    const src = SRC_RE.exec(html ?? "")?.[1]?.replace(ESCAPED_SLASH_RE, "/");
    if (!src) return noSources();

    const signAll = async (keepAudioMaster: boolean) => {
        const variants = await fetchHlsSources(src, {}, label, keepAudioMaster);
        const sources = await settleSome(variants.map((variant) => signPlaylist(variant, src)));

        return sources.filter((source): source is VideoSource => source !== null);
    };
    const preserved = await signAll(true);

    return { sources: preserved.length > 0 ? preserved : await signAll(false) };
}
