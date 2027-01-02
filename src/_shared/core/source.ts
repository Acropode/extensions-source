import { unavailable } from "./failure";
import { PROVIDER_ID } from "virtual:manifest";
import { parseJson } from "./json";

const CACHE_TTL_SECONDS = 15 * 60;
const NAME_TTL_SECONDS = 24 * 60 * 60;
const SOURCE_TTL_MS = 60 * 60 * 1000;
const CHUNK_BYTES = 1024 * 1024;

export function toRef(type: string, nativeId: string): Ref {
    return { providerId: PROVIDER_ID, type, nativeId };
}

export function toRecords(type: string, items: SourceRecord["extra"] extends infer Extra ? (Extra & { id: string; title: string })[] : never): SourceRecords {
    return {
        items: items.map(({ id, title, ...extra }) => ({ ref: toRef(type, id), name: title, extra })),
        nextCursor: "",
        state: "complete",
    };
}

export async function recall<T>(key: string): Promise<T | null> {
    const entry = await caye.cache.get({ key }).catch(() => undefined);

    return entry?.kind === "text" ? parseJson<T>(entry.text) : null;
}

export async function store<T>(
    key: string,
    load: () => Promise<T>,
    isEmpty: (value: T) => boolean,
    maxTtl: (value: T) => number = () => CACHE_TTL_SECONDS,
): Promise<T> {
    const value = await load();
    const ttlSeconds = Math.floor(Math.min(CACHE_TTL_SECONDS, maxTtl(value)));
    if (!isEmpty(value) && ttlSeconds > 0) {
        await caye.cache.set({ key, value: { kind: "text", text: JSON.stringify(value) }, ttlSeconds }).catch(() => {});
    }

    return value;
}

export async function toHandle(url: string, headers: Record<string, string>): Promise<Handle> {
    const { handle } = await caye.http({ url, headers, mode: "handle" });
    if (!handle) throw unavailable();

    return handle;
}

export async function stageText(text: string, mediaType: string): Promise<Handle> {
    const bytes = new TextEncoder().encode(text);
    let id: string | undefined;
    let offset = 0;

    for (;;) {
        const chunk = bytes.subarray(offset, offset + CHUNK_BYTES);
        offset += chunk.length;
        const final = offset >= bytes.length;
        const output = await caye.stage({ id, data: caye.encoding.base64.encode(chunk), ...(final ? { mediaType, final } : {}) });
        id = output.id;

        if (!final) continue;
        if (!output.handle) throw unavailable();

        return output.handle;
    }
}

export async function rememberNames(records: SourceRecords): Promise<SourceRecords> {
    if (!__SEANIME__) {
        for (const { ref, name } of records.items) {
            await caye.cache
                .set({ key: `name:${ref.nativeId}`, value: { kind: "text", text: JSON.stringify(name) }, ttlSeconds: NAME_TTL_SECONDS })
                .catch(() => {});
        }
    }

    return records;
}

export async function readRecord(ref: Ref): Promise<SourceRecord> {
    return { ref, name: (await recall<string>(`name:${ref.nativeId}`)) ?? ref.nativeId };
}

export function sourceExpiry(): string {
    return new Date(Date.now() + SOURCE_TTL_MS).toISOString();
}

export abstract class CatalogSource implements ProviderSource {
    abstract readonly delivery: Delivery;
    readonly supportsMultiScanlator: boolean = false;

    protected abstract searchTitles(query: string): Promise<SearchResult[] | null>;

    protected abstract findInstallments(id: string): Promise<Installment[] | null>;

    async search(_context: Context, query: Query): Promise<SourceRecords> {
        const term = query.q?.trim();
        if (!term) return toRecords(this.delivery.type, []);

        const results = await this.searchTitles(term);
        if (!results) throw unavailable();

        return rememberNames(toRecords(this.delivery.type, results));
    }

    async list(_context: Context, ref: Ref): Promise<SourceListResult> {
        const installments = await this.findInstallments(ref.nativeId);
        if (!installments) throw unavailable("Title not found.");

        return {
            installments: installments.map(({ id, title, number, chapter, index, scanlator, language, url, updatedAt }, position) => {
                const value = number ?? parseFloat(chapter ?? "");

                return {
                    ref: toRef(this.delivery.installmentType, id),
                    number: Number.isFinite(value) ? value : position + 1,
                    name: title,
                    scanlator,
                    language,
                    extra: { url, chapter, index, updatedAt },
                };
            }),
            choices: this.delivery.choices?.(installments) ?? {},
        };
    }
}
