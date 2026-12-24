import { WEBSITE } from "virtual:manifest";
import { createTtlCache } from "../../../_shared/core/cache";
import { fetchJson } from "../../../_shared/core/http";
import { stripDiacritics } from "../../../_shared/core/html/text";
import { absUrl } from "../../../_shared/core/url";
import { matchChapterNumber, sortChapters } from "../../../_shared/manga/provider-helpers";
import { MangaSource } from "../../../_shared/manga/source";

type CatalogueEntry = [
    id: unknown,
    title: string,
    slug: string,
    cover: string | null,
    unused: unknown,
    type: number,
    genres: number[],
    weekViews: number,
    views: number,
    rating: number,
    completed: number,
    chapterCount: number,
    updatedAt: number,
    altNames: string | null,
];

type CatalogueResponse = {
    base?: string;
    types?: string[];
    s?: CatalogueEntry[];
};

type SeriesChapter = {
    nom: string;
    ext: string | null;
    slug: string;
    date: number;
};

type SeriesResponse = {
    s?: { chapitres?: SeriesChapter[] };
};

type ReaderResponse = {
    pages?: { u: string }[];
};

type Series = {
    slug: string;
    title: string;
    cover: string | null;
    weekViews: number;
    views: number;
    altNames: string[];
    titleKey: string;
    key: string;
};

type Catalogue = {
    base: string;
    series: Series[];
};

const WEBNOVEL = "webnovel";
const SEARCH_LIMIT = 30;
const CACHE_TTL_MS = 10 * 60 * 1000;
const SPACES_RE = /\s+/;
const APOSTROPHES_RE = /[’']/g;
const ALT_NAMES_SEPARATOR_RE = /[|;]/;

function searchKey(text: string): string {
    return stripDiacritics(text.toLowerCase()).replace(APOSTROPHES_RE, " ");
}

function requestHeaders(referer: string): Record<string, string> {
    return {
        Accept: "application/json",
        "X-Requested-With": "XMLHttpRequest",
        Referer: referer,
    };
}

function toSeries(entry: CatalogueEntry): Series {
    const [, title, slug, cover, , , , weekViews, views, , , , , altNames] = entry;

    return {
        slug,
        title,
        cover,
        weekViews,
        views,
        altNames: (altNames ?? "")
            .split(ALT_NAMES_SEPARATOR_RE)
            .map((name) => name.trim())
            .filter(Boolean),
        titleKey: searchKey(title),
        key: searchKey(`${title} ${altNames ?? ""}`),
    };
}

function toCatalogue(json: CatalogueResponse): Catalogue {
    const types = json.types ?? [];
    const series = (json.s ?? [])
        .filter((entry) => types[entry[5]] !== WEBNOVEL)
        .map(toSeries)
        .sort((a, b) => b.weekViews - a.weekViews || b.views - a.views);

    return { base: json.base || WEBSITE, series };
}

async function loadCatalogue(): Promise<Catalogue | null> {
    const json = await fetchJson<CatalogueResponse>(`${WEBSITE}/wp/oeuvres`, { headers: requestHeaders(`${WEBSITE}/`) });

    return json ? toCatalogue(json) : null;
}

function matchRank(series: Series, query: string): number {
    if (series.titleKey === query) return 0;

    return series.titleKey.startsWith(query) ? 1 : 2;
}

export class Provider extends MangaSource {
    private readonly cache = createTtlCache<Catalogue>(CACHE_TTL_MS);

    protected async searchManga(opts: QueryOptions): Promise<SearchResult[]> {
        const catalogue = await this.cache("catalogue", loadCatalogue);
        if (!catalogue) return [];

        const words = searchKey(opts.query).split(SPACES_RE).filter(Boolean);
        const query = words.join(" ");

        return catalogue.series
            .filter((series) => words.every((word) => series.key.includes(word)))
            .sort((a, b) => matchRank(a, query) - matchRank(b, query) || b.weekViews - a.weekViews || b.views - a.views)
            .slice(0, SEARCH_LIMIT)
            .map((series) => ({
                id: series.slug,
                title: series.title,
                synonyms: series.altNames,
                image: series.cover ? absUrl(series.cover, catalogue.base) : undefined,
            }));
    }

    protected async findChapters(id: string): Promise<ChapterDetails[]> {
        const slug = id.split("/")[0] ?? id;
        const json = await fetchJson<SeriesResponse>(`${WEBSITE}/wp/fiche/${slug}`, { headers: requestHeaders(`${WEBSITE}/manga/${slug}/`) });

        const chapters = (json?.s?.chapitres ?? []).map((entry) => {
            const chapterId = `${slug}/${entry.slug}`;
            const extra = entry.ext?.trim();

            return {
                id: chapterId,
                url: `${WEBSITE}/manga/${chapterId}/`,
                title: extra ? `${entry.nom} - ${extra}` : entry.nom,
                chapter: matchChapterNumber(entry.nom) ?? entry.nom,
                updatedAt: entry.date > 0 ? new Date(entry.date * 1000).toISOString() : undefined,
            };
        });

        return sortChapters(chapters);
    }

    protected async findChapterPages(id: string): Promise<ChapterPage[]> {
        const json = await fetchJson<ReaderResponse>(`${WEBSITE}/wp/chapitre/${id}`, { headers: requestHeaders(`${WEBSITE}/manga/${id}/`) });

        return (json?.pages ?? []).map((page, index) => ({
            url: absUrl(page.u, WEBSITE),
            index,
            headers: { Referer: `${WEBSITE}/` },
        }));
    }
}
