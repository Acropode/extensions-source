import { WEBSITE } from "virtual:manifest";
import { required } from "../../../_shared/core/failure";
import { getText, loadHtml, toArray } from "../../../_shared/core/html";
import { encodeEntities } from "../../../_shared/core/html/text";
import { fetchText, requireText } from "../../../_shared/core/http";
import { retryOnce } from "../../../_shared/core/settle";
import { relativePath, withQuery } from "../../../_shared/core/url";
import { LightNovelSource } from "../../../_shared/lightnovel/source";

const CHAPTERS_PER_PAGE = 50;
const NOVEL_PREFIX_RE = /^novel\//;
const NON_DIGITS_RE = /\D/g;
const PAGE_BATCH = 5;

export class Provider extends LightNovelSource {
    protected async searchTitles(query: string): Promise<SearchResult[] | null> {
        const html = await fetchText(withQuery(`${WEBSITE}/search`, { page: "1", title: query }));
        if (html === null) return null;

        return toArray(loadHtml(html)(".list-item a")).flatMap((link) => {
            const id = relativePath(link.attr("href")?.trim() ?? "").replace(NOVEL_PREFIX_RE, "");
            const title = getText(link.find("h4"));

            return id && title ? [{ id, title }] : [];
        });
    }

    protected async findInstallments(id: string): Promise<NovelChapter[] | null> {
        const novelUrl = `${WEBSITE}/novel/${id}`;
        const html = await fetchText(novelUrl);
        if (html === null) return null;

        const total = loadHtml(html)("div.header-stats span").first().text().replace(NON_DIGITS_RE, "");
        const digits = required(total, "The chapter count could not be read.");

        const count = Math.ceil(Number(digits) / CHAPTERS_PER_PAGE);
        const pages: string[] = [];

        for (let start = 0; start < count; start += PAGE_BATCH) {
            const batch = Array.from({ length: Math.min(PAGE_BATCH, count - start) }, (_, offset) => {
                const url = withQuery(novelUrl, { activeTab: "chapters", page: String(start + offset) });

                return retryOnce(() => requireText(url));
            });
            pages.push(...(await Promise.all(batch)));
        }

        const chapters: NovelChapter[] = [];

        for (const page of pages) {
            for (const link of toArray(loadHtml(page)("ul.chaptersList a"))) {
                const path = relativePath(link.attr("href")?.trim() ?? "");
                const number = Number(path.split("/").pop());
                if (!path || !Number.isFinite(number)) continue;

                chapters.push({
                    id: path.replace(NOVEL_PREFIX_RE, ""),
                    url: `${WEBSITE}/${path}`,
                    title: link.attr("title")?.trim() || String(number),
                    number,
                });
            }
        }

        return chapters.sort((a, b) => a.number - b.number);
    }

    protected async findChapterText(id: string): Promise<string> {
        const html = await fetchText(`${WEBSITE}/novel/${id}`);
        if (html === null) return "";

        return toArray(loadHtml(html)("div.chapter-content p").not(".d-none"))
            .map(getText)
            .filter(Boolean)
            .map((text) => `<p>${encodeEntities(text)}</p>`)
            .join("");
    }
}
