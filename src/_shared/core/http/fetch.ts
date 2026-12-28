import { parseJson } from "../json";

export type RequestOptions = {
    method?: string;
    headers?: Record<string, string>;
    body?: string;
    noCloudflareBypass?: boolean;
};

export type HttpResponse = {
    ok: boolean;
    status: number;
    headers: Record<string, string>;
    cookies: Record<string, string>;
    text(): string;
};

const MAX_CONCURRENT_REQUESTS = 6;

const waiting: (() => void)[] = [];
let active = 0;

async function queued<T>(run: () => Promise<T>): Promise<T> {
    if (active >= MAX_CONCURRENT_REQUESTS) await new Promise<void>((release) => waiting.push(release));
    else active++;

    try {
        return await run();
    } finally {
        const next = waiting.shift();
        if (next) next();
        else active--;
    }
}

const COOKIE_RE = /(?:^|\n|,\s*)([^=;,\s]+)=([^;,\n]*)/g;
const COOKIE_ATTRIBUTES = new Set(["path", "domain", "expires", "max-age", "samesite", "secure", "httponly"]);

function parseCookies(header: string): Record<string, string> {
    const cookies: Record<string, string> = {};

    for (const [, name = "", value = ""] of header.matchAll(COOKIE_RE)) {
        if (!COOKIE_ATTRIBUTES.has(name.toLowerCase())) cookies[name] = value;
    }

    return cookies;
}

export async function request(url: string, options: RequestOptions = {}): Promise<HttpResponse> {
    const { noCloudflareBypass, ...input } = options;
    const output = __SEANIME__
        ? await caye.http({ url, ...input, ...(noCloudflareBypass ? { noCloudflareBypass } : {}) })
        : await queued(() => caye.http({ url, ...input }));
    const headers: Record<string, string> = {};
    for (const [name, value] of Object.entries(output.headers ?? {})) headers[name.toLowerCase()] = value;

    return {
        ok: output.status >= 200 && output.status < 300,
        status: output.status,
        headers,
        cookies: output.cookies ?? parseCookies(headers["set-cookie"] ?? ""),
        text: () => output.body ?? "",
    };
}

export async function fetchResponse(url: string, options?: RequestOptions): Promise<HttpResponse | null> {
    try {
        const res = await request(url, options);
        return res.ok ? res : null;
    } catch {
        return null;
    }
}

export async function fetchText(url: string, options?: RequestOptions): Promise<string | null> {
    return (await fetchResponse(url, options))?.text() ?? null;
}

export async function fetchJson<T>(url: string, options?: RequestOptions): Promise<T | null> {
    const text = await fetchText(url, options);
    return text === null ? null : parseJson<T>(text);
}

export async function requireJson<T>(url: string, options?: RequestOptions): Promise<T> {
    const json = await fetchJson<T>(url, options);
    if (!json) throw { code: "unavailable", message: `Could not load JSON from ${url}` };

    return json;
}

export function fetchForm(url: string, fields: Record<string, string>, headers: Record<string, string> = {}): Promise<string | null> {
    return fetchText(url, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded", ...headers },
        body: new URLSearchParams(fields).toString(),
    });
}
