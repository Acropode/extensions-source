export type SearchResponse = {
    success: boolean;
    data: SearchResultItem[] | Record<string, never>;
};

export type SearchResultItem = {
    title: string;
    url: string;
    thumb?: string;
};
