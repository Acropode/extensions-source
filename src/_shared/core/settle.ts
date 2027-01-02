export type ErrorCollector = {
    attempt<T>(task: Promise<T>): Promise<T | null>;
    rethrow(): void;
};

export function errorCollector(): ErrorCollector {
    const errors: unknown[] = [];

    return {
        attempt: (task) =>
            task.catch((error: unknown) => {
                errors.push(error);
                return null;
            }),
        rethrow: () => {
            if (errors.length > 0) throw errors[0];
        },
    };
}

export async function settleSome<T>(tasks: Promise<T>[]): Promise<T[]> {
    const errors = errorCollector();
    const results = await Promise.all(tasks.map((task) => errors.attempt(task.then((value) => ({ value })))));
    const values: T[] = [];

    for (const result of results) {
        if (result) values.push(result.value);
    }
    if (values.length === 0) errors.rethrow();

    return values;
}

export function retryOnce<T>(task: () => Promise<T>, delayMs = 1000): Promise<T> {
    return task().catch(async () => {
        await caye.sleep(delayMs);
        return task();
    });
}
