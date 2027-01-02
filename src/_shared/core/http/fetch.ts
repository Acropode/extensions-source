import { required, unavailable, upstreamError } from "../failure";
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
    const send = __SEANIME__
        ? caye.http({ url, ...input, ...(noCloudflareBypass ? { noCloudflareBypass } : {}) })
        : queued(() => caye.http({ url, ...input }));
    const output = await send.catch(() => {
        throw unavailable("Source is unreachable.");
    });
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

export async function fetchAccepted(url: string, options: RequestOptions | undefined, statuses: number[]): Promise<HttpResponse> {
    const res = await request(url, options);
    if (res.ok || statuses.includes(res.status)) return res;

    throw upstreamError(url, res);
}

export async function fetchResponse(url: string, options?: RequestOptions): Promise<HttpResponse | null> {
    const res = await fetchAccepted(url, options, [404]);

    return res.ok ? res : null;
}

export function toJson<T>(text: string): T {
    const json = parseJson<T>(text);
    if (json === null) throw unavailable("Source returned invalid data.");

    return json;
}

export async function fetchText(url: string, options?: RequestOptions): Promise<string | null> {
    return (await fetchResponse(url, options))?.text() ?? null;
}

export async function requireText(url: string, options?: RequestOptions): Promise<string> {
    return required(await fetchText(url, options));
}

export async function fetchJson<T>(url: string, options?: RequestOptions): Promise<T | null> {
    const text = await fetchText(url, options);

    return text === null ? null : toJson<T>(text);
}

export async function requireJson<T>(url: string, options?: RequestOptions): Promise<T> {
    const json = await fetchJson<T>(url, options);
    if (!json) throw unavailable(`Could not load JSON from ${url.split("?")[0]}`);

    return json;
}

export function fetchForm(url: string, fields: Record<string, string>, headers: Record<string, string> = {}): Promise<string | null> {
    return fetchText(url, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded", ...headers },
        body: new URLSearchParams(fields).toString(),
    });
}
