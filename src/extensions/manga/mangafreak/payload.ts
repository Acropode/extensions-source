import { WEBSITE } from "virtual:manifest";
import { utcIso } from "../../../_shared/core/dates";
import { getImageUrl, getText, loadHtml } from "../../../_shared/core/html";
import { fetchText } from "../../../_shared/core/http";
import { absUrl, pathOf, relativePath } from "../../../_shared/core/url";
import { sortChapters } from "../../../_shared/manga/provider-helpers";
import { MangaSource } from "../../../_shared/manga/source";

const MANGA_SLUG_RE = /^\/Manga\/([^/]+)/i;
const THUMBNAIL_RE = /\/mini_images\/([^/]+)\/.*$/;
const CHAPTER_NUMBER_RE = /(\d+)(\.\d+|[a-i]+\b)?/;
const CHAPTER_DATE_RE = /(\d{4})\/(\d{1,2})\/(\d{1,2})/;

export class Provider extends MangaSource {
    protected async searchManga(opts: QueryOptions): Promise<SearchResult[]> {
        const query = opts.query.replace(/[\s/]+/g, " ").trim();
        if (!query) return [];

        const html = await fetchText(`${WEBSITE}/Find/${encodeURIComponent(query)}`);
        if (!html) return [];

        const results: SearchResult[] = [];

        loadHtml(html)("div.manga_search_item, div.mangaka_search_item").each((_, item) => {
            const link = item.find("h3 a, h5 a").first();
            const id = MANGA_SLUG_RE.exec(pathOf(link.attr("href") ?? ""))?.[1];
            if (!id) return;

            const src = getImageUrl(item.find("img").first());
            const image = src ? absUrl(src, `${WEBSITE}/`).replace(THUMBNAIL_RE, "/manga_images/$1.jpg") : undefined;

            results.push({ id, title: getText(link), image });
        });

        return results;
    }

    protected async findChapters(id: string): Promise<ChapterDetails[]> {
        const html = await fetchText(`${WEBSITE}/Manga/${id}`);
        if (!html) return [];

        const chapters: Omit<ChapterDetails, "index">[] = [];

        loadHtml(html)("div.manga_series_list tr").each((_, row) => {
            const href = row.find("td a[href]").first().attr("href");
            if (!href) return;

            const cells = row.find("td");
            const title = getText(cells.eq(0));
            const url = absUrl(href, `${WEBSITE}/`);
            const [number = title, whole = "", suffix = ""] = CHAPTER_NUMBER_RE.exec(title) ?? [];
            const date = CHAPTER_DATE_RE.exec(getText(cells.eq(1)));

            chapters.push({
                id: relativePath(url),
                url,
                title,
                chapter:
                    !suffix || suffix.startsWith(".")
                        ? number
                        : String(Number(whole) + Number(`0.${Array.from(suffix, (letter) => letter.charCodeAt(0) - 96).join("")}`)),
                updatedAt: date ? utcIso(Number(date[1]), Number(date[2]) - 1, Number(date[3])) : undefined,
            });
        });

        return sortChapters(chapters);
    }

    protected async findChapterPages(id: string): Promise<ChapterPage[]> {
        const html = await fetchText(`${WEBSITE}/${id}`);
        if (!html) return [];

        const pages: ChapterPage[] = [];

        loadHtml(html)("img#gohere[src]").each((_, img) => {
            const src = img.attr("src")?.trim();
            if (!src) return;

            pages.push({ url: absUrl(src, `${WEBSITE}/`), index: pages.length, headers: { Referer: `${WEBSITE}/` } });
        });

        return pages;
    }
}
