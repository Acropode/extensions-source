import type { HttpResponse } from "./http/fetch";
import { originOf } from "./url";

export type FailureCode = "challenge" | "rate-limited" | "unavailable" | "unsupported";

export type Failure = Error & { code: FailureCode; status?: number; retry_after?: number; url?: string };

const DEFAULT_RETRY_SECONDS = 60;
const CHALLENGE_PAGE_RE = /<title>\s*(?:Just a moment|DDoS-Guard)|cf_chl_opt|cf-browser-verification/i;

export function failure(code: FailureCode, message: string, details: Partial<Pick<Failure, "status" | "retry_after" | "url">> = {}): Failure {
    return Object.assign(new Error(message), { code, ...details });
}

export function unavailable(message = "Source is unavailable."): Failure {
    return failure("unavailable", message);
}

export function required<T>(value: T | null | undefined, message?: string): T {
    if (value === null || value === undefined || value === "") throw unavailable(message);

    return value;
}

export function retryOnRefusal<T>(load: (renew: boolean) => Promise<T>): Promise<T> {
    return load(false).catch((error: Failure) => {
        const refused = error.code !== "challenge" && (error.status === 401 || error.status === 403);
        if (!refused) throw error;

        return load(true);
    });
}

function retryAfter(value: string | undefined): number {
    const seconds = Number(value);
    if (value && Number.isFinite(seconds)) return Math.max(0, Math.ceil(seconds));

    const date = Date.parse(value ?? "");
    return Number.isNaN(date) ? DEFAULT_RETRY_SECONDS : Math.max(0, Math.ceil((date - Date.now()) / 1000));
}

function isChallenge({ status, headers, text }: HttpResponse): boolean {
    if (headers["cf-mitigated"] === "challenge") return true;

    return (status === 403 || status === 503) && CHALLENGE_PAGE_RE.test(text());
}

export function upstreamError(url: string, res: HttpResponse): Failure {
    const { status } = res;
    const origin = originOf(url);

    if (isChallenge(res) && origin?.startsWith("https://")) {
        return failure("challenge", "Source asks to confirm you are a person.", { status, url: `${origin}/` });
    }
    if (status === 429) {
        return failure("rate-limited", "Source rate limit reached.", { status, retry_after: retryAfter(res.headers["retry-after"]) });
    }

    return failure("unavailable", `Source returned HTTP ${status}.`, { status });
}
