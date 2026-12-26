export type CatalogueEntry = [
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

export type CatalogueResponse = {
    base?: string;
    types?: string[];
    s?: CatalogueEntry[];
};

export type SeriesChapter = {
    nom: string;
    ext: string | null;
    slug: string;
    date: number;
};

export type SeriesResponse = {
    s?: { chapitres?: SeriesChapter[] };
};

export type ReaderResponse = {
    pages?: { u: string }[];
};

export type Series = {
    slug: string;
    title: string;
    cover: string | null;
    weekViews: number;
    views: number;
    altNames: string[];
    titleKey: string;
    key: string;
};

export type Catalogue = {
    base: string;
    series: Series[];
};
