export type EpisodeId = {
    base: string;
    lang: string;
    index: number;
};

export type LecteursInfos = Record<string, { nom?: string }>;

export type SeasonLinks = {
    lists: string[][];
    meta: Record<string, string[]>;
    token: string;
};

export type LinkEntry = {
    id: string;
    lang: string;
};

export type SeasonPath = {
    base: string;
    lang: string;
    start: number;
};
