import { WEBSITE } from "virtual:manifest";
import { parseJson } from "./json";

type Persist = { name: string; ttl: number };

async function persisted<T>(persist: Persist | undefined, key: string, load: () => Promise<T | null>): Promise<T | null> {
    if (__SEANIME__ || !persist) return load();

    const cacheKey = `memo:${persist.name}:${WEBSITE}:${key}`;
    const entry = await caye.cache.get({ key: cacheKey }).catch(() => undefined);
    const hit = entry?.kind === "text" ? parseJson<T>(entry.text) : null;
    if (hit !== null) return hit;

    const value = await load();
    if (value !== null) {
        const ttlSeconds = Math.floor(persist.ttl / 1000);
        await caye.cache.set({ key: cacheKey, value: { kind: "text", text: JSON.stringify(value) }, ttlSeconds }).catch(() => {});
    }

    return value;
}

export function memoizeAsync<A extends unknown[], T>(
    load: (...args: A) => Promise<T | null>,
    persist?: Persist,
): (...args: A) => Promise<T | null> {
    const pending = new Map<string, Promise<T | null>>();

    return (...args) => {
        const key = JSON.stringify(args);
        let hit = pending.get(key);

        if (!hit) {
            hit = persisted(persist, key, () => load(...args)).then(
                (value) => {
                    if (value === null) pending.delete(key);
                    return value;
                },
                (error) => {
                    pending.delete(key);
                    throw error;
                },
            );
            pending.set(key, hit);
        }

        return hit;
    };
}

type TtlEntry<T> = {
    expires: number;
    value: Promise<T | null>;
};

export function createTtlCache<T>(ttl: number, name?: string): (key: string, load: () => Promise<T | null>) => Promise<T | null> {
    const entries = new Map<string, TtlEntry<T>>();
    const persist = name ? { name, ttl } : undefined;

    return (key, load) => {
        const now = Date.now();

        for (const [cachedKey, cached] of entries) {
            if (cached.expires > now) break;
            entries.delete(cachedKey);
        }

        const hit = entries.get(key);
        if (hit) return hit.value;

        const entry: TtlEntry<T> = {
            expires: now + ttl,
            value: persisted(persist, key, load).then(
                (value) => {
                    if (value === null && entries.get(key) === entry) entries.delete(key);
                    return value;
                },
                (error) => {
                    if (entries.get(key) === entry) entries.delete(key);
                    throw error;
                },
            ),
        };

        entries.set(key, entry);
        return entry.value;
    };
}
