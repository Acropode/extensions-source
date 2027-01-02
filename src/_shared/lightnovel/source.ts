import { failure, unavailable } from "../core/failure";
import { CatalogSource, recall, sourceExpiry, store } from "../core/source";

const TEXT_MEDIA_TYPE = "text/html";
const CHUNK_BYTES = 1024 * 1024;

async function stageText(text: string): Promise<Handle> {
    const bytes = new TextEncoder().encode(text);
    let id: string | undefined;
    let offset = 0;

    for (;;) {
        const chunk = bytes.subarray(offset, offset + CHUNK_BYTES);
        offset += chunk.length;
        const final = offset >= bytes.length;
        const output = await caye.stage({ id, data: caye.encoding.base64.encode(chunk), ...(final ? { mediaType: TEXT_MEDIA_TYPE, final } : {}) });
        id = output.id;

        if (!final) continue;
        if (!output.handle) throw unavailable();

        return output.handle;
    }
}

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

            const handle = await stageText(text);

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
