const HANDLE_TTL_MS = 60 * 60 * 1000;
const CACHE_TTL_SECONDS = 60 * 60;

const entries = new Map<string, { value: { kind: string; text: string }; expiresAt: number }>();

function unwrapMatcher(matcher: SelectionMatcher) {
    return typeof matcher === "string" ? matcher : (index: number, element: DocSelection) => matcher(index, wrap(element));
}

function toArray(selection: DocSelection): Selection[] {
    const items: Selection[] = [];

    selection.each((_, element) => {
        items.push(wrap(element));
    });

    return items;
}

function wrap(selection: DocSelection): Selection {
    const wrapped: Selection = {
        find: (selector) => wrap(selection.find(selector)),
        filter: (matcher) => wrap(selection.filter(unwrapMatcher(matcher))),
        not: (matcher) => wrap(selection.not(unwrapMatcher(matcher))),
        is: (matcher) => selection.is(unwrapMatcher(matcher)),
        has: (selector) => wrap(selection.has(selector)),
        first: () => wrap(selection.first()),
        last: () => wrap(selection.last()),
        end: () => wrap(selection.end()),
        eq: (index) => wrap(selection.eq(index)),
        slice: (start, end) => {
            const length = selection.length();
            const from = start < 0 ? length + start : start;
            const to = end === undefined ? length : end < 0 ? length + end : end;

            return wrap(selection.filter((index) => index >= from && index < to));
        },
        length: () => selection.length(),
        each: (callback) => {
            selection.each((index, element) => callback(index, wrap(element)));
            return wrapped;
        },
        map: (callback) => selection.map((index, element) => callback(index, wrap(element))),
        toArray: () => toArray(selection),
        text: () => selection.text(),
        html: () => selection.html(),
        attr: (name) => selection.attr(name),
        attrs: () => selection.attrs(),
        data: (name) => selection.data(name),
        contents: () => wrap(selection.contents()),
        children: (selector) => wrap(selection.children(selector)),
        closest: (selector) => wrap(selection.closest(selector)),
        next: (selector) => wrap(selection.next(selector)),
        nextAll: (selector) => wrap(selection.nextAll(selector)),
        nextUntil: (selector) => wrap(selection.nextUntil(selector)),
        parent: (selector) => wrap(selection.parent(selector)),
        parents: (selector) => wrap(selection.parents(selector)),
        parentsUntil: (selector) => wrap(selection.parentsUntil(selector)),
        prev: (selector) => wrap(selection.prev(selector)),
        prevAll: (selector) => wrap(selection.prevAll(selector)),
        prevUntil: (selector) => wrap(selection.prevUntil(selector)),
        siblings: (selector) => wrap(selection.siblings(selector)),
    };

    return wrapped;
}

const ESCAPES: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&#34;", "'": "&#39;" };

export const caye = {
    async http(input: HTTPInput): Promise<HTTPOutput> {
        const headers = input.headers ?? {};

        if (input.mode === "handle") {
            const expiresAt = new Date(Date.now() + HANDLE_TTL_MS).toISOString();
            return { status: 200, handle: { url: input.url, headers, expiresAt } };
        }

        const res = await fetch(input.url, {
            method: input.method,
            headers,
            body: input.body,
            ...(input.noCloudflareBypass ? { noCloudflareBypass: true } : {}),
        });

        const lowered: Record<string, string> = {};
        for (const [name, value] of Object.entries(res.headers ?? {})) lowered[name.toLowerCase()] = String(value);

        return { status: res.status, headers: lowered, cookies: res.cookies, url: res.url, body: res.text() };
    },
    html: {
        parse(html: string): Selection {
            const $ = LoadDoc(html);
            return Object.assign(wrap($("html")), { find: (selector: string) => wrap($(selector)) });
        },
        escape(text: string): string {
            return text.replace(/[&<>"']/g, (char) => ESCAPES[char]!);
        },
        unescape(text: string): string {
            return LoadDoc(`<div>${text.replace(/</g, "&lt;")}</div>`)("div").text();
        },
    },
    cache: {
        async get({ key }: { key: string }) {
            const entry = entries.get(key);
            return entry && entry.expiresAt > Date.now() ? entry.value : undefined;
        },
        async set({ key, value, ttlSeconds = CACHE_TTL_SECONDS }: { key: string; value: { kind: string; text: string }; ttlSeconds?: number }) {
            entries.set(key, { value, expiresAt: Date.now() + (ttlSeconds > 0 ? ttlSeconds : CACHE_TTL_SECONDS) * 1000 });
        },
    },
    async sleep(milliseconds: number): Promise<void> {
        $sleep(milliseconds);
    },
};
