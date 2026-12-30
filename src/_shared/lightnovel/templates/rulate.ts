import { WEBSITE } from "virtual:manifest";
import { requireJson } from "../../core/http";
import { withQuery } from "../../core/url";
import { LightNovelSource } from "../source";

type SearchResponse = {
    status?: string;
    response?: { id: number; s_title: string; t_title?: string | null }[];
};

type ChaptersResponse = {
    response?: {
        id: number;
        title: string;
        ord: number;
        subscription: number;
        can_read: boolean;
        illustrated?: boolean;
    }[];
};

type ChapterTextResponse = {
    response?: { text?: string | null };
};

const API_KEY = "fpoiKLUues81werht039";
const SEARCH_LIMIT = 40;
const RATING_SORT = "6";
const HEADERS = { "User-Agent": "RuLateApp Android" };

function fetchApi<T>(endpoint: string, params: Record<string, string>): Promise<T> {
    return requireJson<T>(withQuery(`${WEBSITE}/api3/${endpoint}`, { ...params, key: API_KEY }), { headers: HEADERS });
}

export abstract class Rulate extends LightNovelSource {
    protected async searchNovels(query: string): Promise<NovelResult[]> {
        const json = await fetchApi<SearchResponse>("searchBooks", {
            ...(query ? { t: query } : { sort: RATING_SORT }),
            limit: String(SEARCH_LIMIT),
            page: "1",
        });
        if (json.status !== "success" || !Array.isArray(json.response)) return [];

        return json.response.map(({ id, t_title, s_title }) => ({ id: String(id), title: t_title || s_title }));
    }

    protected async findChapters(_context: Context, id: string): Promise<NovelChapter[] | null> {
        const json = await fetchApi<ChaptersResponse>("bookChapters", { book_id: id });
        if (!Array.isArray(json.response)) return null;

        return json.response
            .filter((chapter) => chapter.can_read && chapter.subscription === 0)
            .sort((a, b) => a.ord - b.ord)
            .map((chapter) => ({
                id: `${id}/${chapter.id}`,
                url: `${WEBSITE}/book/${id}/${chapter.id}/ready_new`,
                title: chapter.illustrated ? `${chapter.title} 🖼️` : chapter.title,
                number: chapter.ord,
            }));
    }

    protected async findChapterText(id: string): Promise<string> {
        const [bookId = "", chapterId = ""] = id.split("/");
        const json = await fetchApi<ChapterTextResponse>("chapter", { book_id: bookId, chapter_id: chapterId });

        return json.response?.text ?? "";
    }
}
