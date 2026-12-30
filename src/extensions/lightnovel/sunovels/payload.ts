import { WEBSITE } from "virtual:manifest";
import { getText, loadHtml, toArray } from "../../../_shared/core/html";
import { encodeEntities } from "../../../_shared/core/html/text";
import { fetchText } from "../../../_shared/core/http";
import { relativePath, withQuery } from "../../../_shared/core/url";
import { LightNovelSource } from "../../../_shared/lightnovel/source";

const CHAPTERS_PER_PAGE = 50;
const NOVEL_PREFIX_RE = /^novel\//;
const NON_DIGITS_RE = /\D/g;

export class Provider extends LightNovelSource {
    protected async searchNovels(query: string): Promise<NovelResult[] | null> {
        const html = await fetchText(withQuery(`${WEBSITE}/search`, { page: "1", title: query }));
        if (html === null) return null;

        return toArray(loadHtml(html)(".list-item a")).flatMap((link) => {
            const id = relativePath(link.attr("href")?.trim() ?? "").replace(NOVEL_PREFIX_RE, "");
            const title = getText(link.find("h4"));

            return id && title ? [{ id, title }] : [];
        });
    }

    protected async findChapters(_context: Context, id: string): Promise<NovelChapter[] | null> {
        const novelUrl = `${WEBSITE}/novel/${id}`;
        const html = await fetchText(novelUrl);
        if (html === null) return null;

        const total = Number(loadHtml(html)("div.header-stats span").first().text().replace(NON_DIGITS_RE, ""));
        const pages = await Promise.all(
            Array.from({ length: Math.ceil(total / CHAPTERS_PER_PAGE) }, (_, page) =>
                fetchText(withQuery(novelUrl, { activeTab: "chapters", page: String(page) })),
            ),
        );
        const chapters: NovelChapter[] = [];

        for (const page of pages) {
            if (page === null) return null;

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
