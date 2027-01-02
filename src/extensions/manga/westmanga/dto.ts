export type ContentsResponse = {
    data?: { title: string; slug: string; cover?: string | null }[];
};

export type ComicResponse = {
    data?: {
        chapters: { slug: string; number: string; updated_at?: { time?: number | null } | null }[];
    };
};

export type PagesResponse = {
    data?: { images: string[] };
};

export type VisitTokenResponse = {
    status?: boolean;
    token?: string | null;
    expires_at: number;
};
