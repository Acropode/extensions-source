import { loadHtml } from "../core/html";

export function parseDownloadForm(html: string, fallbackId: string | undefined): Record<string, string> | null {
    const $ = loadHtml(html);
    const inputValue = (name: string): string | undefined => $(`input[name="${name}"][value]`).first().attr("value");

    const hash = inputValue("hash");
    const id = inputValue("id") || fallbackId;
    if (!hash || !id) return null;

    return {
        op: inputValue("op") || "download_orig",
        id,
        mode: inputValue("mode") || "n",
        hash,
    };
}
