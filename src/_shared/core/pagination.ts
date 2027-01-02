import { failure } from "./failure";

export type Batch<T> = { items: T[]; done: boolean };

export async function paginate<T>(load: (page: number, offset: number) => Promise<Batch<T>>, maxPages: number, concurrency = 1): Promise<T[]> {
    const items: T[] = [];
    let page = 0;

    while (page < maxPages) {
        const size = page === 0 ? 1 : Math.min(concurrency, maxPages - page);
        const batches = await Promise.all(Array.from({ length: size }, (_, index) => load(page + index, items.length)));

        for (const batch of batches) {
            items.push(...batch.items);
            if (batch.done) return items;
        }
        page += size;
    }

    throw failure("unsupported", "The chapter list is too long.");
}
