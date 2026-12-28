import { WEBSITE } from "virtual:manifest";
import { createTtlCache } from "../../../_shared/core/cache";
import { fetchJson, fetchText } from "../../../_shared/core/http";
import { parseJson } from "../../../_shared/core/json";
import { LightNovelSource } from "../../../_shared/lightnovel/source";
import type { ChapterContent, ChapterEntry, ListNovel, NovelDetail, SearchEntry } from "./dto";

const API_BASE = "https://boxnovela.b-cdn.net";
const USER_AGENT = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36";
const SEARCH_LIMIT = 50;
const INDEX_TTL_MS = 60 * 60 * 1000;
const ENTRY_RE = /\{[^{}"]*(?:"[^"\\]*(?:\\.[^"\\]*)*"[^{}"]*)*\}/g;

function fetchFile<T>(file: string): Promise<T | null> {
    return fetchJson<T>(`${API_BASE}/${file}`, { headers: { Origin: WEBSITE, "User-Agent": USER_AGENT } });
}

async function fetchList<T>(name: string): Promise<T | null> {
    return (await fetchFile<T>(`lists/web_${name}.json`)) ?? fetchFile<T>(`lists/${name}.json`);
}

async function loadIndex(): Promise<string | null> {
    const headers = { Origin: WEBSITE, "User-Agent": USER_AGENT };

    return (
        (await fetchText(`${API_BASE}/lists/web_search.json`, { headers })) ??
        fetchText(`${API_BASE}/lists/search.json`, { headers })
    );
}

export class Provider extends LightNovelSource {
    private readonly index = createTtlCache<string>(INDEX_TTL_MS);

    protected async searchNovels(query: string): Promise<NovelResult[] | null> {
        if (!query) return (await fetchList<ListNovel[]>("popular"))?.map(({ slug, title }) => ({ id: slug, title })) ?? null;

        const index = await this.index("search", loadIndex);
        if (!index) return null;

        const term = query.toLowerCase();
        const results: NovelResult[] = [];

        for (const [json] of index.matchAll(ENTRY_RE)) {
            const entry = parseJson<SearchEntry>(json);
            if (!entry || !`${entry.title}\0${entry.alternative_titles ?? ""}`.toLowerCase().includes(term)) continue;
            if (results.push({ id: entry.slug, title: entry.title }) === SEARCH_LIMIT) break;
        }

        return results;
    }

    protected async findChapters(_context: Context, id: string): Promise<NovelChapter[] | null> {
        const novel = await fetchFile<NovelDetail>(`novel/${id}.json`);
        if (!novel) return null;

        const chapters = await fetchFile<ChapterEntry[]>(`chapters/${novel.id}.json`);
        if (!chapters) return null;

        return chapters
            .sort((a, b) => a.index - b.index)
            .map(({ title, index }) => ({
                id: `${novel.id}/${index}`,
                url: `${WEBSITE}/read/${id}/chapter-${index + 1}`,
                title,
                number: index + 1,
            }));
    }

    protected async findChapterText(id: string): Promise<string> {
        const chapter = await fetchFile<ChapterContent>(`read/${id}.json`);

        return chapter?.content ?? "";
    }
}
