import type { CatalogSource } from "../core/source";

export function createMangaProvider(source: CatalogSource) {
    return {
        getSettings(): MangaSettings {
            return source.supportsMultiScanlator ? { supportsMultiScanlator: true } : {};
        },

        async search(opts: QueryOptions): Promise<SearchResult[]> {
            const { items } = await source.search({}, { q: opts.query, limit: 0 });

            return items.map(({ ref, name, extra }) => ({ id: ref.nativeId, title: name, image: extra?.image, synonyms: extra?.synonyms }));
        },

        async findChapters(id: string): Promise<ChapterDetails[]> {
            const { installments } = await source.list({}, { providerId: "", type: "manga", nativeId: id });

            return installments.map(({ ref, name, scanlator, language, extra }, position) => ({
                id: ref.nativeId,
                url: extra?.url ?? "",
                title: name ?? "",
                chapter: extra?.chapter ?? "",
                index: extra?.index ?? position,
                scanlator,
                language,
                updatedAt: extra?.updatedAt,
            }));
        },

        async findChapterPages(id: string): Promise<ChapterPage[]> {
            const pages = (await source.delivery.chapterPages?.(id)) ?? [];

            return pages.map(({ url, headers }, index) => ({ url, index, headers }));
        },
    };
}
