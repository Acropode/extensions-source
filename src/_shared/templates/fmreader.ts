import { errorCollector } from "../core/settle";
import { WEBSITE } from "virtual:manifest";
import { relativeDateIso, utcIso } from "../core/dates";
import { getImageSource, getText, loadHtml, toArray } from "../core/html";
import { cookieHeader, fetchResponse } from "../core/http";
import { absUrl, relativePath } from "../core/url";
import { MangaSource } from "../manga/source";
import { ANY_NUMBER_RE, matchChapterNumber, sortChapters } from "../core/chapters";

type Page = {
    html: string;
    cookies: Record<string, string>;
};

const IMG_ATTRS = ["data-original", "data-src", "data-lazy-src", "data-bg", "data-srcset", "data-lazy-srcset", "style", "src", "srcset"];

const ABSOLUTE_DATE_RE = /(\d{1,2})\/(\d{1,2})\/(\d{4})/;
const EXTENSION_RE = /\.[a-z]+$/i;
const TRAILING_NUMBER_RE = /(\d+(?:\.\d+)?)(?=\D*$)/;

const CHAPTER_NUMBER_RES = [/(?:\bch(?:ap(?:ter)?)?\.?|第|#)\s*(\d+(?:\.\d+)?)/i, /(\d+(?:\.\d+)?)\s*[話话章]/, ANY_NUMBER_RE];

export abstract class FMReader extends MangaSource {
    protected abstract readonly cookies: Record<string, string>;

    protected abstract readonly mangaListClass: string;
    protected abstract readonly mangaCardClass: string;
    protected abstract readonly mangaTitleClass: string;
    protected abstract readonly mangaCoverClass: string;

    protected abstract readonly chapterListClass: string;
    protected abstract readonly chapterNameClass: string;
    protected abstract readonly chapterTimeClass: string;

    protected abstract readonly pageImageSelector: string;
    protected abstract readonly pageImageAttrs: string[];

    protected abstract chapterListUrl(id: string): string;

    protected async searchTitles(query: string): Promise<SearchResult[]> {
        const url = `${WEBSITE}/manga-list.html?name=${encodeURIComponent(query)}&page=1&author=&group=&m_status=&sort=views&genre=&ungenre=`;
        const html = await this.fetchHtml(url);

        return html ? this.parseSearch(html, url) : [];
    }

    protected async findInstallments(id: string): Promise<ChapterDetails[]> {
        const pageUrl = this.absolute(id);
        const errors = errorCollector();

        const page = await errors.attempt(this.fetchPage(pageUrl));
        const list = await errors.attempt(this.fetchPage(this.chapterListUrl(id), { Referer: pageUrl }, page?.cookies));
        const fromList = list ? this.parseChapters(this.fragmentAnchors(list.html)) : [];
        if (fromList.length > 0) return fromList;

        const fromPage = page ? this.parseChapters(this.pageAnchors(page.html)) : [];
        if (fromPage.length === 0) errors.rethrow();

        return fromPage;
    }

    protected async findChapterPages(id: string): Promise<ChapterPage[]> {
        const url = this.absolute(id);
        const html = await this.fetchHtml(url);

        return html ? this.parsePages(html, url) : [];
    }

    private absolute(path: string): string {
        return absUrl(path, `${WEBSITE}/`);
    }

    private buildHeaders(extra: Record<string, string> = {}, sessionCookies: Record<string, string> = {}): Record<string, string> {
        const cookie = cookieHeader({ ...this.cookies, ...sessionCookies });

        return cookie ? { Cookie: cookie, ...extra } : { ...extra };
    }

    private async fetchPage(url: string, extra: Record<string, string> = {}, sessionCookies: Record<string, string> = {}): Promise<Page | null> {
        const res = await fetchResponse(url, { headers: this.buildHeaders(extra, sessionCookies) });
        if (!res) return null;

        return { html: res.text(), cookies: { ...sessionCookies, ...res.cookies } };
    }

    private async fetchHtml(url: string): Promise<string | null> {
        return (await this.fetchPage(url))?.html ?? null;
    }

    private resolveLink(url: string, pageUrl: string): string {
        return absUrl(url.trim(), pageUrl);
    }

    private parseSearch(html: string, pageUrl: string): SearchResult[] {
        const results: SearchResult[] = [];

        loadHtml(html)(`.${this.mangaListClass} .${this.mangaCardClass}`).each((_, card) => {
            const link = card.find(`.${this.mangaTitleClass} a[href], a.${this.mangaTitleClass}[href]`).first();
            const title = getText(link);
            const href = link.attr("href");
            if (!title || href === undefined) return;

            results.push({
                id: relativePath(this.resolveLink(href, pageUrl)),
                title,
                image: this.coverUrl(card, pageUrl),
            });
        });

        return results;
    }

    private coverUrl(card: Selection, pageUrl: string): string | undefined {
        const block = card.find(`.${this.mangaCoverClass}`).first();
        const cover = toArray(block)[0] ?? toArray(card.find("img"))[0];

        return cover ? this.imgAttr(cover, IMG_ATTRS, pageUrl) : undefined;
    }

    private pageAnchors(html: string): Selection[] {
        return toArray(loadHtml(html)(`.${this.chapterListClass} a[href]`));
    }

    private fragmentAnchors(html: string): Selection[] {
        const anchors = this.pageAnchors(html);
        if (anchors.length > 0) return anchors;

        return toArray(loadHtml(html)("a[href]")).filter((anchor) => getText(anchor.find(`.${this.chapterNameClass}`).first()) !== "");
    }

    private parseChapters(anchors: Selection[]): ChapterDetails[] {
        const chapters: Omit<ChapterDetails, "index">[] = [];
        const seen = new Set<string>();

        for (const anchor of anchors) {
            const id = relativePath(this.absolute((anchor.attr("href") ?? "").trim()));
            if (!id || seen.has(id)) continue;
            seen.add(id);

            const name = getText(anchor.find(`.${this.chapterNameClass}`).first());
            const chapter = this.chapterNumber(name, id);
            const time = getText(anchor.find(`.${this.chapterTimeClass}`).first());

            chapters.push({
                id,
                url: this.absolute(id),
                title: name || `Chapter ${chapter}`,
                chapter,
                updatedAt: time ? (this.parseRelativeDate(time) ?? this.parseAbsoluteDate(time)) : undefined,
            });
        }

        return sortChapters(chapters);
    }

    private parseRelativeDate(text: string): string | undefined {
        const [amount, word] = text.trim().split(/\s+/);
        const value = Number(amount);

        return word && Number.isInteger(value) ? relativeDateIso(value, word) : undefined;
    }

    private parseAbsoluteDate(text: string): string | undefined {
        const match = ABSOLUTE_DATE_RE.exec(text);
        if (!match) return undefined;

        const [, day = "", month = "", year = ""] = match;
        return utcIso(parseInt(year, 10), parseInt(month, 10) - 1, parseInt(day, 10));
    }

    private parsePages(html: string, pageUrl: string): ChapterPage[] {
        const headers = this.buildHeaders({ Referer: pageUrl });
        const pages: ChapterPage[] = [];

        loadHtml(html)(this.pageImageSelector).each((_, img) => {
            const url = this.imgAttr(img, this.pageImageAttrs, pageUrl);
            if (url) pages.push({ url, index: pages.length, headers });
        });

        return pages;
    }

    private imgAttr(element: Selection, attrs: string[], pageUrl: string): string | undefined {
        const url = getImageSource(element, attrs);

        return url ? this.resolveLink(url, pageUrl) : undefined;
    }

    private chapterNumber(name: string, id: string): string {
        const patterns = name ? CHAPTER_NUMBER_RES : [TRAILING_NUMBER_RE];
        const source = name || (id.split(/[?#]/)[0] ?? "").replace(EXTENSION_RE, "");

        return matchChapterNumber(source, patterns) ?? (name || id);
    }
}
