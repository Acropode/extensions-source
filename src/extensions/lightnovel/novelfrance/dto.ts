export type SearchResponse = {
    novels?: { title: string; slug: string }[];
};

export type ChapterListResponse = {
    chapters?: { chapterNumber?: number; title?: string | null; slug: string }[];
    hasMore?: boolean;
};

export type ChapterResponse = {
    title?: string | null;
    paragraphs?: { index: number; content?: string | null }[];
};
