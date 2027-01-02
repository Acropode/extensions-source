import { WEBSITE } from "virtual:manifest";
import { fetchJson } from "../../core/http";
import { CatalogSource } from "../../core/source";
import { withQuery } from "../../core/url";
import { sortChapters } from "../../core/chapters";

type MangaShort = {
    name: string;
    rus_name?: string | null;
    slug_url: string;
    cover?: { default?: string | null } | null;
};

type MangasPage = {
    data?: MangaShort[];
};

type ChapterBranch = {
    branch_id: number | null;
    created_at: string;
    teams?: { name: string }[] | null;
    user?: { username?: string | null } | null;
    restricted_view?: { is_open: boolean } | null;
};

type Chapter = {
    branches?: ChapterBranch[] | null;
    name: string | null;
    number: string;
    volume: string;
};

type ChaptersResponse = {
    data?: Chapter[];
};

export abstract class LibGroup extends CatalogSource {
    protected abstract readonly siteId: number;
    protected abstract readonly apiUrl: string;

    override readonly supportsMultiScanlator = true;

    protected async searchTitles(query: string): Promise<SearchResult[]> {
        const url = withQuery(`${this.apiUrl}/api/manga`, {
            page: "1",
            "site_id[]": String(this.siteId),
            q: query,
        });

        const json = await this.fetchApi<MangasPage>(url);

        return (json?.data ?? []).map((manga) => ({
            id: manga.slug_url,
            title: manga.rus_name || manga.name,
            synonyms: manga.rus_name && manga.name !== manga.rus_name ? [manga.name] : undefined,
            image: manga.cover?.default ?? undefined,
        }));
    }

    protected async findInstallments(id: string): Promise<ChapterDetails[]> {
        const json = await this.fetchApi<ChaptersResponse>(`${this.apiUrl}/api/manga/${id}/chapters`);
        const data = json?.data;
        if (!data?.length) return [];

        const chapters = data.flatMap((chapter) =>
            (chapter.branches?.length ? chapter.branches : [null]).flatMap((branch) => {
                const details = this.toChapterDetails(id, chapter, branch);

                return details ? [details] : [];
            }),
        );

        return sortChapters(chapters);
    }

    private toChapterDetails(slug: string, chapter: Chapter, branch: ChapterBranch | null): Omit<ChapterDetails, "index"> | null {
        if (branch?.restricted_view && !branch.restricted_view.is_open) return null;

        const params = new URLSearchParams({ volume: chapter.volume, number: chapter.number });
        if (branch?.branch_id != null) params.set("branch_id", String(branch.branch_id));

        const id = `${slug}/chapter?${params.toString()}`;
        const baseName = `Том ${chapter.volume}. Глава ${chapter.number}`;
        const title = chapter.name ? `${baseName} - ${chapter.name}` : baseName;

        return {
            id,
            url: `${WEBSITE}/ru/${slug}/read/v${chapter.volume}/c${chapter.number}`,
            title,
            chapter: chapter.number,
            scanlator: branch?.teams?.[0]?.name ?? branch?.user?.username ?? undefined,
            updatedAt: branch?.created_at,
        };
    }

    protected fetchApi<T>(url: string): Promise<T | null> {
        return fetchJson<T>(url, {
            headers: {
                Accept: "application/json",
                Referer: `${WEBSITE}/`,
                "Site-Id": String(this.siteId),
            },
        });
    }
}
