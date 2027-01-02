import { WEBSITE } from "virtual:manifest";
import { Batch, paginate } from "../../../_shared/core/pagination";
import { encodeEntities } from "../../../_shared/core/html/text";
import { requireJson } from "../../../_shared/core/http";
import { withQuery } from "../../../_shared/core/url";
import { LightNovelSource } from "../../../_shared/lightnovel/source";
import type { ChapterListResponse, ChapterResponse, SearchResponse } from "./dto";

const SEARCH_LIMIT = 24;
const CHAPTERS_PER_PAGE = 100;
const MAX_CHAPTER_PAGES = 100;
const PAGE_BATCH = 5;
const INLINE_TAGS = ["i", "em", "b", "strong", "u"];
const SLUG_NUMBER_RE = /^(?:chapitre|chapter)-(\d+)/i;

type ChapterEntry = NonNullable<ChapterListResponse["chapters"]>[number];

async function loadChapterPage(id: string, page: number): Promise<Batch<ChapterEntry>> {
    const url = withQuery(`${WEBSITE}/api/chapters/${id}`, {
        skip: String(page * CHAPTERS_PER_PAGE),
        take: String(CHAPTERS_PER_PAGE),
        order: "asc",
    });
    const { chapters = [], hasMore } = await requireJson<ChapterListResponse>(url);

    return { items: chapters, done: hasMore === false || chapters.length < CHAPTERS_PER_PAGE };
}

export class Provider extends LightNovelSource {
    protected async searchTitles(query: string): Promise<SearchResult[]> {
        const url = withQuery(`${WEBSITE}/api/search`, {
            q: query,
            skip: "0",
            take: String(SEARCH_LIMIT),
        });
        const json = await requireJson<SearchResponse>(url);

        return (json.novels ?? []).map(({ slug, title }) => ({ id: slug, title }));
    }

    protected async findInstallments(id: string): Promise<NovelChapter[]> {
        const chapters: NovelChapter[] = [];
        let previous = 0;

        for (const entry of await paginate((page) => loadChapterPage(id, page), MAX_CHAPTER_PAGES, PAGE_BATCH)) {
            const slugNumber = SLUG_NUMBER_RE.exec(entry.slug)?.[1];
            const number = entry.chapterNumber ?? (slugNumber ? Number(slugNumber) : previous + 1);
            const title = entry.title?.trim();
            const chapterId = `${id}/${entry.slug}`;
            const label = `Chapitre ${number}`;
            previous = number;

            chapters.push({
                id: chapterId,
                url: `${WEBSITE}/novel/${chapterId}`,
                title: title && title.toLowerCase() !== label.toLowerCase() ? `${label} - ${title}` : label,
                number,
            });
        }

        return chapters.sort((a, b) => a.number - b.number);
    }

    protected async findChapterText(id: string): Promise<string> {
        const json = await requireJson<ChapterResponse>(`${WEBSITE}/api/chapters/${id}`);
        const title = json.title?.trim() ?? "";
        const paragraphs: string[] = [];

        for (const { index, content } of json.paragraphs ?? []) {
            const text = content?.trim();
            if (!text || (index === 0 && text.toLowerCase() === title.toLowerCase())) continue;

            paragraphs.push(`<p>${encodeEntities(text, INLINE_TAGS)}</p>`);
        }

        if (paragraphs.length === 0) return "";

        return `${title ? `<h1>${encodeEntities(title, INLINE_TAGS)}</h1>` : ""}${paragraphs.join("")}`;
    }
}
