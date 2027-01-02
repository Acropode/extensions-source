import { unavailable } from "../core/failure";
import { CatalogSource, recall, sourceExpiry, store, toHandle } from "../core/source";

export function pagesDelivery(findPages: (id: string) => Promise<ChapterPage[]>): Delivery {
    const loadPages = (id: string) => store(`pages:${id}`, () => findPages(id), (pages) => pages.length === 0);

    return {
        capability: "pages",
        type: "manga",
        installmentType: "chapter",
        chapterPages: loadPages,

        async find(_context, ref) {
            const pages = await loadPages(ref.nativeId);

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
        },

        async resolve(_context, input) {
            const pages = (await recall<ChapterPage[]>(`pages:${input.ref.nativeId}`)) ?? (await loadPages(input.ref.nativeId));
            const page = pages[Number(input.pageId ?? 0)];
            if (!page) throw unavailable("Page not found.");

            const handle = await toHandle(page.url, page.headers);

            return { id: input.sourceId, origin: "pages", capabilities: ["pages"], expiresAt: handle.expiresAt, tracks: [], ranges: [], handle };
        },
    };
}

export abstract class MangaSource extends CatalogSource {
    readonly delivery = pagesDelivery((id) => this.findChapterPages(id));

    protected abstract findChapterPages(id: string): Promise<ChapterPage[]>;
}
