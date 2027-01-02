import { PROVIDER_ID, setWebsite } from "virtual:manifest";
import { readRecord } from "../core/source";

function use(context: Context): Context {
    setWebsite(context.config?.url || context.config?.mirror);

    return context;
}

function withoutExtra<T extends { extra?: unknown }>({ extra, ...item }: T): Omit<T, "extra"> {
    return item;
}

const EMPTY_INPUT_ID = "check";

function emptyInputRecord(source: ProviderSource): SourceRecord {
    return { ref: { providerId: PROVIDER_ID, type: source.delivery.type, nativeId: EMPTY_INPUT_ID }, name: EMPTY_INPUT_ID };
}

async function emptyInputSource(source: ProviderSource, sourceId: string): Promise<Source> {
    const handle = await caye.asset("assets/icon.png");

    return { id: sourceId, origin: "artifact", capabilities: [source.delivery.capability], expiresAt: handle.expiresAt, tracks: [], ranges: [], handle };
}

export function register(source: ProviderSource): void {
    caye.register(PROVIDER_ID, {
        source: {
            async search(context, query) {
                const result = await source.search(use(context), query);
                const items = query.limit > 0 ? result.items.slice(0, query.limit) : result.items;

                return { ...result, items: items.map(withoutExtra) };
            },
            async read(_context, ref) {
                return ref.nativeId ? readRecord(ref) : emptyInputRecord(source);
            },
            async list(context, ref) {
                if (!ref.nativeId) return { installments: [], choices: {} };
                const result = await source.list(use(context), ref);

                return { ...result, installments: result.installments.map(withoutExtra) };
            },
            async find(context, ref) {
                return ref.nativeId ? source.delivery.find(use(context), ref) : { items: [], state: "complete" };
            },
            async resolve(context, input) {
                return input.ref?.nativeId ? source.delivery.resolve(use(context), input) : emptyInputSource(source, input.sourceId || EMPTY_INPUT_ID);
            },
        },
    });
}
