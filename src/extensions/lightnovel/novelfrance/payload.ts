import { WEBSITE } from "virtual:manifest";
import { encodeEntities } from "../../../_shared/core/html/text";
import { requireJson } from "../../../_shared/core/http";
import { withQuery } from "../../../_shared/core/url";
import { LightNovelSource } from "../../../_shared/lightnovel/source";
import type { ChapterListResponse, ChapterResponse, SearchResponse } from "./dto";

const SEARCH_LIMIT = 24;
const CHAPTERS_PER_PAGE = 100;
const MAX_CHAPTER_PAGES = 100;
const INLINE_TAGS = ["i", "em", "b", "strong", "u"];

export class Provider extends LightNovelSource {
    protected async searchNovels(query: string): Promise<NovelResult[]> {
        const url = withQuery(`${WEBSITE}/api/search`, {
            ...(query ? { q: query } : {}),
            skip: "0",
            take: String(SEARCH_LIMIT),
        });
        const json = await requireJson<SearchResponse>(url);

        return (json.novels ?? []).map(({ slug, title }) => ({ id: slug, title }));
    }

    protected async findChapters(_context: Context, id: string): Promise<NovelChapter[]> {
        const chapters: NovelChapter[] = [];

        for (let page = 0; page < MAX_CHAPTER_PAGES; page++) {
            const url = withQuery(`${WEBSITE}/api/chapters/${id}`, {
                skip: String(page * CHAPTERS_PER_PAGE),
                take: String(CHAPTERS_PER_PAGE),
                order: "asc",
            });
            const json = await requireJson<ChapterListResponse>(url);
            const entries = json.chapters ?? [];

            for (const entry of entries) {
                const number = entry.chapterNumber ?? 0;
                const title = entry.title?.trim();
                const chapterId = `${id}/${entry.slug}`;
                const label = `Chapitre ${number}`;

                chapters.push({
                    id: chapterId,
                    url: `${WEBSITE}/novel/${chapterId}`,
                    title: title && title.toLowerCase() !== label.toLowerCase() ? `${label} - ${title}` : label,
                    number,
                });
            }

            if (json.hasMore === false || entries.length < CHAPTERS_PER_PAGE) break;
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
