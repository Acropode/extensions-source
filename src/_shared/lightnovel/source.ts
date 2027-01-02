import { failure, unavailable } from "../core/failure";
import { CatalogSource, recall, sourceExpiry, stageText, store } from "../core/source";

const TEXT_MEDIA_TYPE = "text/html";

export function textDelivery(findText: (id: string) => Promise<string>): Delivery {
    const loadText = (id: string) => store(`text:${id}`, () => findText(id), (text) => !text);

    return {
        capability: "text",
        type: "novel",
        installmentType: "chapter",

        async find(_context, ref) {
            const text = await loadText(ref.nativeId);

            return {
                items: text ? [{ id: "text", origin: "text", capabilities: ["text"], expiresAt: sourceExpiry(), tracks: [], ranges: [] }] : [],
                state: "complete",
            };
        },

        async resolve(_context, input) {
            const text = (await recall<string>(`text:${input.ref.nativeId}`)) ?? (await loadText(input.ref.nativeId));
            if (!text) throw unavailable("Chapter not found.");

            const handle = await stageText(text, TEXT_MEDIA_TYPE);

            return { id: input.sourceId, origin: "text", capabilities: ["text"], expiresAt: handle.expiresAt, tracks: [], ranges: [], handle };
        },
    };
}

export abstract class LightNovelSource extends CatalogSource {
    readonly delivery = textDelivery(async (id) => {
        const text = await this.findChapterText(id);
        if (text === null) throw failure("unsupported", "This chapter is locked.");

        return text;
    });

    protected abstract findChapterText(id: string): Promise<string | null>;
}
