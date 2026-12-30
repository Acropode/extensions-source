import { readRecord, recall, rememberNames, sourceExpiry, store, toHandle, toRecords, toRef } from "../core/source";

export abstract class MangaSource implements ProviderSource {
    readonly capability = "pages";
    readonly supportsMultiScanlator: boolean = false;

    protected abstract searchManga(opts: QueryOptions): Promise<SearchResult[]>;

    protected abstract findChapters(id: string): Promise<ChapterDetails[]>;

    protected abstract findChapterPages(id: string): Promise<ChapterPage[]>;

    async search(_context: Context, query: Query): Promise<SourceRecords> {
        if (!query.q?.trim()) return toRecords("manga", []);

        return rememberNames(toRecords("manga", await this.searchManga({ query: query.q ?? "" })));
    }

    read(_context: Context, ref: Ref): Promise<SourceRecord> {
        return readRecord(ref);
    }

    async list(_context: Context, ref: Ref): Promise<SourceListResult> {
        const chapters = await this.findChapters(ref.nativeId);

        return {
            installments: chapters.map(({ id, title, chapter, index, scanlator, language, url, updatedAt }, position) => {
                const number = parseFloat(chapter);

                return {
                    ref: toRef("chapter", id),
                    number: Number.isFinite(number) ? number : position + 1,
                    name: title,
                    scanlator,
                    language,
                    extra: { url, chapter, index, updatedAt },
                };
            }),
            choices: {},
        };
    }

    async find(_context: Context, ref: Ref): Promise<SourcePage> {
        const pages = await this.loadPages(ref.nativeId);

        return {
            items: pages.length === 0 ? [] : [{
                id: "pages",
                origin: "pages",
                capabilities: ["pages"],
                expiresAt: sourceExpiry(),
                tracks: [],
                ranges: [],
                pages: pages.map((_, index) => ({ id: String(index), name: String(index + 1) })),
            }],
            state: "complete",
        };
    }

    async resolve(_context: Context, input: SourceResolveInput): Promise<Source> {
        const pages = (await recall<ChapterPage[]>(`pages:${input.ref.nativeId}`)) ?? (await this.loadPages(input.ref.nativeId));
        const page = pages[Number(input.pageId ?? 0)];
        if (!page) throw { code: "unavailable", message: "Page not found." };

        const handle = await toHandle(page.url, page.headers);

        return { id: input.sourceId, origin: "pages", capabilities: ["pages"], expiresAt: handle.expiresAt, tracks: [], ranges: [], handle };
    }

    private loadPages(id: string): Promise<ChapterPage[]> {
        return store(`pages:${id}`, () => this.findChapterPages(id), (pages) => pages.length === 0);
    }
}
