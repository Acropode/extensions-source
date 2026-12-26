export type MovieEpisodeId = {
    id: string;
    type: "movie";
};

export type TvEpisodeId = {
    id: string;
    type: "tv";
    num: string;
};

export type EpisodeId = MovieEpisodeId | TvEpisodeId;

export type EpisodesData = Record<string, Record<string, Record<string, string | null>>>;

export type FilmData = {
    players?: Record<string, Record<string, string>>;
};
