import { scriptContaining } from "../../../_shared/core/html";
import { fetchText } from "../../../_shared/core/http";
import { absUrl, originOf } from "../../../_shared/core/url";
import { noSources, videoSource } from "../../../_shared/onlinestream/provider-helpers";

const SOURCES_RE = /var\s+videoSources\s*=\s*(\[[\s\S]*?\])/;
const SOURCE_RE = /\{[^{}]*\}/g;
const FILE_RE = /\bfile:\s*["']([^"']+)["']/;
const LABEL_RE = /\blabel:\s*["']([^"']*)["']/;

export async function extractAnimegg(playerUrl: string, label: string): Promise<ExtractorResult> {
    const origin = originOf(playerUrl);
    if (!origin) return noSources();

    const headers = { Referer: `${origin}/` };
    const html = await fetchText(playerUrl, { headers });
    const script = html ? scriptContaining(html, SOURCES_RE) : null;
    const list = script ? SOURCES_RE.exec(script)?.[1] : undefined;
    if (!list) return noSources();

    const [best] = [...list.matchAll(SOURCE_RE)]
        .map(([entry = ""]) => ({ file: FILE_RE.exec(entry)?.[1] ?? "", quality: LABEL_RE.exec(entry)?.[1] ?? "" }))
        .filter(({ file }) => file !== "")
        .sort((a, b) => (parseInt(b.quality, 10) || 0) - (parseInt(a.quality, 10) || 0));
    if (!best) return noSources();

    return { sources: [videoSource("mp4", absUrl(best.file, playerUrl), label, best.quality)], headers };
}
