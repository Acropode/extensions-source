import { WEBSITE } from "virtual:manifest";
import { utcIso } from "../../../_shared/core/dates";
import { decodeEntities, getImageUrl, getTextByClassPrefix, loadHtml } from "../../../_shared/core/html";
import { fetchForm, fetchText } from "../../../_shared/core/http";
import { parseJson } from "../../../_shared/core/json";
import { stripDiacritics } from "../../../_shared/core/html/text";
import { absUrl, pathOf } from "../../../_shared/core/url";
import { matchChapterNumber, sortChapters } from "../../../_shared/manga/provider-helpers";
import { MangaSource } from "../../../_shared/manga/source";

type SearchResponse = {
    success: boolean;
    data: SearchResultItem[] | Record<string, never>;
};

type SearchResultItem = {
    title: string;
    url: string;
    thumb?: string;
};

const MANGA_PATH = "manga";

const CHAPTER_DATE_RE = /(\d{1,2})\s+([a-zA-ZÀ-ÿ]+)\.?(?:\s+(\d{4}))?/;

const MONTHS = ["jan", "fev", "mar", "avr", "mai", "juin", "juil", "ao", "sep", "oct", "nov", "dec"];

function monthIndex(month: string): number | undefined {
    const name = stripDiacritics(month.toLowerCase());
    const index = MONTHS.findIndex((prefix) => name.startsWith(prefix));

    return index === -1 ? undefined : index;
}

function toMangaSlug(path: string): string {
    return (
        pathOf(path)
            .split("/")
            .filter(Boolean)
            .find((segment) => segment !== MANGA_PATH) ?? path
    );
}

function parseChapterDate(date: string | undefined): string | undefined {
    if (!date) return undefined;

    const match = date.match(CHAPTER_DATE_RE);
    if (!match) return undefined;

    const [, day = "", monthLabel = "", year = ""] = match;
    const month = monthIndex(monthLabel);
    if (month === undefined) return undefined;

    const dayNumber = parseInt(day, 10);
    const now = new Date();
    let resolvedYear = year ? parseInt(year, 10) : now.getUTCFullYear();

    if (!year && Date.UTC(resolvedYear, month, dayNumber) > now.getTime()) resolvedYear -= 1;

    return utcIso(resolvedYear, month, dayNumber);
}

function parseChapters(html: string, mangaId: string): ChapterDetails[] {
    const chapters: Omit<ChapterDetails, "index">[] = [];

    loadHtml(html)("div.ori-chl-row").each((_, block) => {
        const href = block.find("a.ori-chl-corps[href]").first().attr("href");
        if (!href) return;

        const chapterSlug = pathOf(href).split("/").filter(Boolean).pop();
        if (!chapterSlug) return;

        const id = `${mangaId}/${chapterSlug}`;
        const name = getTextByClassPrefix(block, "ori-chl-nom") ?? id;
        const dateTitle = block.find("span.ori-chl-date[title]").first().attr("title");

        chapters.push({
            id,
            url: absUrl(`${MANGA_PATH}/${id}/`, WEBSITE),
            title: name,
            chapter: matchChapterNumber(name) ?? name,
            updatedAt: parseChapterDate(dateTitle),
        });
    });

    return sortChapters(chapters);
}

function parsePages(chapterHtml: string): ChapterPage[] {
    const pages: ChapterPage[] = [];

    loadHtml(chapterHtml)("img.wp-manga-chapter-img").each((_, img) => {
        const url = getImageUrl(img)?.trim();
        if (!url) return;

        pages.push({ url: absUrl(url, WEBSITE), index: pages.length, headers: { Referer: `${WEBSITE}/` } });
    });

    return pages;
}

export class Provider extends MangaSource {
    protected async searchManga(opts: QueryOptions): Promise<SearchResult[]> {
        const text = await fetchForm(`${WEBSITE}/wp-admin/admin-ajax.php`, { action: "madara_child_search", term: opts.query });
        const data = text ? parseJson<SearchResponse>(text)?.data : undefined;
        const items = Array.isArray(data) ? data : [];

        return items
            .filter((item) => item.title && item.url)
            .map((item) => ({
                id: toMangaSlug(item.url),
                title: decodeEntities(item.title),
                image: item.thumb ? absUrl(item.thumb, WEBSITE) : undefined,
            }));
    }

    protected async findChapters(id: string): Promise<ChapterDetails[]> {
        const html = await fetchText(`${WEBSITE}/${MANGA_PATH}/${id}/`);

        return html ? parseChapters(html, id) : [];
    }

    protected async findChapterPages(id: string): Promise<ChapterPage[]> {
        const html = await fetchText(`${WEBSITE}/${MANGA_PATH}/${id}/?style=list`);

        return html ? parsePages(html) : [];
    }
}
