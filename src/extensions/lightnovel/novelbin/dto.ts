export type ListNovel = {
    title: string;
    slug: string;
};

export type SearchEntry = ListNovel & {
    alternative_titles?: string;
};

export type NovelDetail = {
    id: number;
};

export type ChapterEntry = {
    title: string;
    index: number;
};

export type ChapterContent = {
    content?: string;
};
