export type ComicListResponse = {
    items: {
        slug: string;
        title: string;
        thumbnail: { variants?: Record<string, string> } | null;
        alt_titles?: string[];
    }[];
};

export type ChapterListResponse = {
    chapters: {
        number: number;
        slug: string;
        published_at: string | null;
    }[];
};

export type PageListResponse = {
    pages: { src: string }[];
};
