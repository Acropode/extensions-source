import { WEBSITE } from "virtual:manifest";
import { retryOnRefusal } from "../../../_shared/core/failure";
import { fetchJson } from "../../../_shared/core/http";
import { absUrl, withQuery } from "../../../_shared/core/url";
import { sortChapters } from "../../../_shared/core/chapters";
import { MangaSource } from "../../../_shared/manga/source";
import type { ComicResponse, ContentsResponse, PagesResponse, VisitTokenResponse } from "./dto";

const USER_AGENT = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36";

export class Provider extends MangaSource {
    private visitToken: { value: string; expiresAt: number } | null = null;

    protected async searchTitles(query: string): Promise<SearchResult[]> {
        const url = withQuery(`${WEBSITE}/api/contents`, {
            page: "1",
            per_page: "20",
            type: "Comic",
            q: query,
        });

        const json = await this.fetchApi<ContentsResponse>(url);

        return (json?.data ?? []).map((manga) => ({
            id: manga.slug,
            title: manga.title,
            image: manga.cover ? absUrl(manga.cover, WEBSITE) : undefined,
        }));
    }

    protected async findInstallments(id: string): Promise<ChapterDetails[]> {
        const json = await this.fetchApi<ComicResponse>(`${WEBSITE}/api/comic/${id}`);

        return sortChapters(
            (json?.data?.chapters ?? []).map((chapter) => ({
                id: chapter.slug,
                url: `${WEBSITE}/view/${chapter.slug}`,
                title: `Chapter ${chapter.number}`,
                chapter: chapter.number,
                updatedAt: chapter.updated_at?.time ? new Date(chapter.updated_at.time * 1000).toISOString() : undefined,
            })),
        );
    }

    protected async findChapterPages(id: string): Promise<ChapterPage[]> {
        const json = await this.fetchApi<PagesResponse>(`${WEBSITE}/api/v/${id}`);

        return (json?.data?.images ?? []).map((image, index) => ({
            url: absUrl(image, WEBSITE),
            index,
            headers: { Referer: `${WEBSITE}/` },
        }));
    }

    private async fetchApi<T>(url: string): Promise<T | null> {
        return retryOnRefusal((renew) => this.requestApi<T>(url, renew));
    }

    private async requestApi<T>(url: string, refreshToken: boolean): Promise<T | null> {
        const token = await this.getVisitToken(refreshToken);

        return fetchJson<T>(url, {
            headers: {
                "User-Agent": USER_AGENT,
                "Sec-Fetch-Site": "same-origin",
                ...(token ? { "X-WM-Visit": token } : {}),
            },
        });
    }

    private async getVisitToken(refresh: boolean): Promise<string | null> {
        if (!refresh && this.visitToken && Date.now() < this.visitToken.expiresAt) return this.visitToken.value;

        const json = await fetchJson<VisitTokenResponse>(`${WEBSITE}/api/visit-token`, { headers: { "User-Agent": USER_AGENT } }).catch(() => null);

        this.visitToken = json?.status && json.token ? { value: json.token, expiresAt: json.expires_at * 1000 } : null;

        return this.visitToken?.value ?? null;
    }
}
