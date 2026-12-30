import { WEBSITE } from "virtual:manifest";
import { fetchJson } from "../../../_shared/core/http";
import { absUrl, withQuery } from "../../../_shared/core/url";
import { sortChapters } from "../../../_shared/manga/provider-helpers";
import { MangaSource } from "../../../_shared/manga/source";
import type { ChapterListResponse, ComicListResponse, PageListResponse } from "./dto";

const CHAPTER_SLUG_RE = /^chapter-0*(\d+)(?:[.-](\d+))?$/;

export class Provider extends MangaSource {
    private get apiUrl(): string {
        return `${WEBSITE}/api`;
    }

    protected async searchManga(opts: QueryOptions): Promise<SearchResult[]> {
        if (!opts.query) return [];

        const url = withQuery(`${this.apiUrl}/search`, { q: opts.query, page: "1" });
        const json = await fetchJson<ComicListResponse>(url);

        return (json?.items ?? []).map((comic) => {
            const thumbnail = Object.values(comic.thumbnail?.variants ?? {})[0];

            return {
                id: comic.slug,
                title: comic.title,
                synonyms: comic.alt_titles,
                image: thumbnail ? absUrl(thumbnail, WEBSITE) : undefined,
            };
        });
    }

    protected async findChapters(id: string): Promise<ChapterDetails[]> {
        const json = await fetchJson<ChapterListResponse>(`${this.apiUrl}/comics/${id}/chapters`);

        return sortChapters(
            (json?.chapters ?? []).map((chapter) => {
                const name = chapter.slug.replace(/^chapter-/, "");
                const [, whole, decimal] = CHAPTER_SLUG_RE.exec(chapter.slug) ?? [];
                const number = whole ? (decimal ? `${whole}.${decimal}` : whole) : name;

                const published = Date.parse(chapter.published_at ?? "");

                return {
                    id: `${id}/${number}`,
                    url: `${WEBSITE}/${id}-chapter-${number}`,
                    title: `Chapter ${name}`,
                    chapter: String(chapter.number),
                    updatedAt: Number.isNaN(published) ? undefined : new Date(published).toISOString(),
                };
            }),
        );
    }

    protected async findChapterPages(id: string): Promise<ChapterPage[]> {
        const [comic, number] = id.split("/");
        const json = await fetchJson<PageListResponse>(`${this.apiUrl}/comics/${comic}/chapters/${number}/pages`);

        return (json?.pages ?? []).map((page, index) => ({
            url: absUrl(page.src, WEBSITE),
            index,
            headers: { Referer: `${WEBSITE}/` },
        }));
    }
}
