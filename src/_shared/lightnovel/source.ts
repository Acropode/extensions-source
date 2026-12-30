import { readRecord, recall, rememberNames, sourceExpiry, store, toRecords, toRef } from "../core/source";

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
        if (!output.handle) throw { code: "unavailable", message: "Source is unavailable." };

        return output.handle;
    }
}

export abstract class LightNovelSource implements ProviderSource {
    readonly capability = "text";

    protected abstract searchNovels(query: string): Promise<NovelResult[] | null>;

    protected abstract findChapters(context: Context, id: string): Promise<NovelChapter[] | null>;

    protected abstract findChapterText(id: string): Promise<string>;

    async search(_context: Context, query: Query): Promise<SourceRecords> {
        const term = query.q?.trim();
        if (!term) return toRecords("novel", []);

        const results = await this.searchNovels(term);
        if (!results) throw { code: "unavailable", message: "Source is unavailable." };

        return rememberNames(toRecords("novel", results));
    }

    read(_context: Context, ref: Ref): Promise<SourceRecord> {
        return readRecord(ref);
    }

    async list(context: Context, ref: Ref): Promise<SourceListResult> {
        const chapters = await this.findChapters(context, ref.nativeId);
        if (!chapters) throw { code: "unavailable", message: "Novel not found." };

        return {
            installments: chapters.map(({ id, url, title, number }) => ({ ref: toRef("chapter", id), number, name: title, extra: { url } })),
            choices: {},
        };
    }

    async find(_context: Context, ref: Ref): Promise<SourcePage> {
        const text = await this.loadText(ref.nativeId);

        return {
            items: text ? [{ id: "text", origin: "text", capabilities: ["text"], expiresAt: sourceExpiry(), tracks: [], ranges: [] }] : [],
            state: "complete",
        };
    }

    async resolve(_context: Context, input: SourceResolveInput): Promise<Source> {
        const text = (await recall<string>(`text:${input.ref.nativeId}`)) ?? (await this.loadText(input.ref.nativeId));
        if (!text) throw { code: "unavailable", message: "Chapter not found." };

        const handle = await stageText(text);

        return { id: input.sourceId, origin: "text", capabilities: ["text"], expiresAt: handle.expiresAt, tracks: [], ranges: [], handle };
    }

    private loadText(id: string): Promise<string> {
        return store(`text:${id}`, () => this.findChapterText(id), (text) => !text);
    }
}
