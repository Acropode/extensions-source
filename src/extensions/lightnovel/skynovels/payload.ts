import { WEBSITE } from "virtual:manifest";
import { required } from "../../../_shared/core/failure";
import { formatHtml, markdownToHtml } from "../../../_shared/core/html/markdown";
import { fetchAccepted } from "../../../_shared/core/http";
import type { RequestOptions } from "../../../_shared/core/http/fetch";
import { parseJson } from "../../../_shared/core/json";
import { recall, store } from "../../../_shared/core/source";
import { withQuery } from "../../../_shared/core/url";
import { LightNovelSource } from "../../../_shared/lightnovel/source";
import type { ChapterListResponse, ChapterResponse, KeyResponse, NovelListResponse, NovelResponse, Session, SessionResponse } from "./dto";

type ApiResult<T> = { status: number; data: T | null };

const USER_AGENT = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36";
const SEARCH_LIMIT = 20;
const SESSION_KEY = "session";
const API_HOST_RE = /\/\/(?:www\.)?/;
const VOLUME_RE = /volumen\s*(\d+)/i;
const IMAGE_EXTENSION_RE = /\.\w+$/;
const MEDIA_PATH_RE = /^\/v1\/media\/a\/([^/]+)\/?$/;
const NO_CACHE = { "Cache-Control": "no-cache" };
const HANDLED_STATUSES = [401, 404, 409];

function apiUrl(path: string): string {
    return `${WEBSITE.replace(API_HOST_RE, "//api.")}/v1/${path}`;
}

function resolveImage(url: string): string {
    const id = MEDIA_PATH_RE.exec(url)?.[1];

    return id ? apiUrl(`media/a/${id.replace(IMAGE_EXTENSION_RE, "")}/w900.webp`) : url;
}

function isExpired({ status, data }: ApiResult<unknown>): boolean {
    return status === 401 || status === 409 || (status >= 200 && status < 300 && !data);
}

async function requestApi<T>(path: string, options?: RequestOptions): Promise<ApiResult<T>> {
    const url = apiUrl(path);
    const res = await fetchAccepted(url, {
        ...options,
        headers: { Origin: WEBSITE, Referer: `${WEBSITE}/`, "User-Agent": USER_AGENT, ...options?.headers },
    }, HANDLED_STATUSES);

    return { status: res.status, data: res.ok ? parseJson<T>(res.text()) : null };
}

async function startSession(): Promise<Session | null> {
    const { data } = await requestApi<SessionResponse>("chapters/key/session", { method: "POST" });

    return data && { id: data.session_id, keys: { [data.secret_id]: data.key } };
}

function saveSession(load: () => Promise<Session | null>): Promise<Session | null> {
    return store(SESSION_KEY, load, (session) => !session);
}

async function getSession(): Promise<Session | null> {
    return (await recall<Session>(SESSION_KEY)) ?? (await saveSession(startSession));
}

async function getKey(session: Session, secretId: string, headers: Record<string, string>): Promise<string | null> {
    const known = session.keys[secretId];
    if (known) return known;

    const { data } = await requestApi<KeyResponse>(withQuery("chapters/key", { secret_id: secretId }), {
        headers: { ...headers, "X-Sky-Read-Session": session.id },
    });
    if (!data) return null;

    await saveSession(async () => ({ ...session, keys: { ...session.keys, [data.secret_id]: data.key } }));

    return data.key;
}

async function openChapter(chapterId: string, session: Session | null, headers: Record<string, string> = {}): Promise<ChapterResponse | null> {
    if (!session) return null;

    const result = await requestApi<ChapterResponse>(`chapters/${chapterId}`, {
        headers: { ...headers, "X-Sky-Content": "a256gcm.1", "X-Sky-Read-Session": session.id },
    });
    if (isExpired(result)) return null;

    const chapter = result.data ?? {};
    const { sealed } = chapter;
    if (!sealed) return chapter;

    const key = await getKey(session, sealed.secret_id, headers);
    if (!key) return null;

    const aad = `sky:rd:v1:s${session.id}:${chapterId}:${sealed.key_version}`;
    try {
        const decrypted = caye.crypto.decrypt({
            algorithm: "aes-gcm",
            key: caye.encoding.base64.decode(key),
            nonce: caye.encoding.base64.decode(sealed.nonce),
            aad,
            data: caye.encoding.base64.decode(sealed.ct),
        });
        const { content } = JSON.parse(caye.encoding.utf8.decode(decrypted)) as Pick<ChapterResponse, "content">;

        return { ...chapter, content };
    } catch {
        return null;
    }
}

export class Provider extends LightNovelSource {
    protected async searchTitles(query: string): Promise<SearchResult[] | null> {
        const path = withQuery("novels", {
            page: "1",
            limit: String(SEARCH_LIMIT),
            q: query,
        });
        const { status, data } = await requestApi<NovelListResponse>(path);
        if (status === 404) return [];

        return data?.items?.map(({ id, slug, title }) => ({ id: `${id}/${slug}`, title })) ?? null;
    }

    protected async findInstallments(id: string): Promise<NovelChapter[] | null> {
        const novelId = id.split("/")[0];
        const [novel, chapters] = await Promise.all([
            requestApi<NovelResponse>(withQuery(`novels/${novelId}`, { include: "stats,volumes" })),
            requestApi<ChapterListResponse>(`novels/${novelId}/chapters`),
        ]);
        if (novel.status === 404 || chapters.status === 404) return null;
        const list = required(Array.isArray(chapters.data) ? chapters.data : null);

        const volumeNumbers = new Map(
            (required(novel.data).volumes ?? []).map((volume, index) => [volume.id, volume.title?.match(VOLUME_RE)?.[1] ?? String(index + 1)]),
        );

        return [...list].sort((a, b) => a.number - b.number).map((chapter) => {
            const volumeNumber = volumeNumbers.get(chapter.volume_id);
            const title = chapter.title || chapter.index_title || chapter.slug;
            const name = volumeNumber ? `Volumen ${volumeNumber}: ${title}` : title;

            return {
                id: String(chapter.id),
                url: `${WEBSITE}/novelas/${id}/${chapter.id}/${chapter.slug}`,
                title: chapter.is_vip ? `🔒 ${name}` : name,
                number: chapter.number,
            };
        });
    }

    protected async findChapterText(id: string): Promise<string | null> {
        let chapter = await openChapter(id, await getSession());
        if (!chapter || chapter.withheld === "key_required") {
            chapter = await openChapter(id, await saveSession(startSession), NO_CACHE);
        }

        const { content, locked, title: heading, author_note: authorNote } = required(chapter);

        if (!content?.paragraphs.length) {
            if (locked) return null;

            return "";
        }

        const { format, paragraphs } = content;
        const options = { resolveImage, lists: false };
        const title = heading ? formatHtml(`<h1>${heading}</h1>`, options) : "";
        const body = format === "html" ? formatHtml(paragraphs.join("\n"), options) : markdownToHtml(paragraphs.join("\n"), options);
        const note = authorNote ? `<hr>${markdownToHtml(authorNote, options)}` : "";

        return title + body + note;
    }
}
