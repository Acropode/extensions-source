export type NovelListResponse = {
    items?: { id: number; title: string; slug: string }[];
};

export type NovelResponse = {
    volumes?: { id: number; title?: string | null }[];
};

export type ChapterListResponse = {
    id: number;
    index_title?: string | null;
    title?: string | null;
    slug: string;
    number: number;
    volume_id: number;
    is_vip: boolean;
}[];

export type KeyResponse = {
    secret_id: string;
    key: string;
};

export type SessionResponse = KeyResponse & {
    session_id: string;
};

export type Session = {
    id: string;
    keys: Record<string, string>;
};

export type ChapterResponse = {
    title?: string | null;
    locked?: boolean;
    withheld?: string | null;
    author_note?: string | null;
    content?: { format: "html" | "text"; paragraphs: string[] } | null;
    sealed?: { key_version: number; secret_id: string; nonce: string; ct: string } | null;
};
