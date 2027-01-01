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
            const ref = { providerId: "", type: "chapter", nativeId: id };
            const [item] = (await source.delivery.find({}, ref)).items;
            const pages: ChapterPage[] = [];

            for (const [index, page] of (item?.pages ?? []).entries()) {
                const { handle } = await source.delivery.resolve({}, { ref, sourceId: item!.id, pageId: page.id });
                if (handle?.url) pages.push({ url: handle.url, index, headers: handle.headers ?? {} });
            }

            return pages;
        },
    };
}
