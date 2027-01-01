export type MarkdownOptions = {
    resolveImage?: (url: string) => string;
    lists?: boolean;
};

const BLOCK_TAGS = "blockquote|div|h[1-6]|hr|li|ol|p|pre|table|tbody|td|tfoot|th|thead|tr|ul";
const INLINE_TAGS = "a|b|br|code|del|em|i|img|mark|s|small|span|strike|strong|sub|sup|u";
const HTML_TAG_RE = new RegExp(
    `<!--[\\s\\S]*?-->|<\\/?(${BLOCK_TAGS}|${INLINE_TAGS})(?:\\s+[\\w:-]+(?:\\s*=\\s*(?:"[^"]*"|'[^']*'|[^\\s"'=<>\`]+))?)*\\s*\\/?>`,
    "gi",
);
const BLOCK_TAG_RE = new RegExp(`^(?:${BLOCK_TAGS})$`, "i");
const BLOCK_LINE_RE = new RegExp(`^<\\/?(?:${BLOCK_TAGS})\\b`, "i");

const RULE = String.raw`(?:(?:\\+\*\s*)+|(?:\*\s*){3,}|(?:-\s*){3,}|(?:_\s*){3,})`;
const RULE_LINE_RE = new RegExp(`^${RULE}$`);
const RULE_PARAGRAPH_RE = new RegExp(`<p\\b[^>]*>\\s*${RULE}<\\/p>`, "gi");
const HEADING_PARAGRAPH_RE = /<p\b[^>]*>\s*(#{1,6})\s+([\s\S]*?)<\/p>/gi;

const QUOTE_RE = /^>\s*(.*)$/;
const BULLET_RE = /^[-*+]\s+(.*)$/;
const ORDERED_RE = /^\d+[.)]\s+(.*)$/;
const ADJACENT_RE = /<\/(ul|ol|blockquote)><\1>/g;

const ESCAPE_RE = /\\+([\\`*_~#>[\]()+.!-])/g;
const CODE_RE = /`([^`\n]+)`/g;
const IMAGE_RE = /!\[([^\]\n]*)\]\(([^)\s"]+)\)/g;
const LINK_RE = /\[([^\]\n]+)\]\(((?:https?:\/\/|\/)[^)\s"]*)\)/g;
const KEPT_RE = /\uE000(\d+)\uE000/g;

const EMPHASIS: [RegExp, string][] = [
    [/\*\*\*\s*([^*\n]+?)\s*\*\*\*/g, "<strong><em>$1</em></strong>"],
    [/\*\*\s*((?:[^*\n]|\*(?!\*))+?)\s*\*\*/g, "<strong>$1</strong>"],
    [/(^|[^\w*])\*(?!\s)([^*\n]*[^\s*])\*(?!\w)/g, "$1<em>$2</em>"],
    [/(^|[^\w])__(?!\s)([^_\n]*[^\s_])__(?!\w)/g, "$1<strong>$2</strong>"],
    [/(^|[^\w])_(?!\s)([^_\n]*[^\s_])_(?!\w)/g, "$1<em>$2</em>"],
    [/~~(?!\s)([^~\n]*[^\s~])~~/g, "<del>$1</del>"],
];

function toBlock(line: string, lists: boolean): string {
    if (BLOCK_LINE_RE.test(line)) return line;
    if (RULE_LINE_RE.test(line)) return `<p>${line}</p>`;

    const quote = QUOTE_RE.exec(line)?.[1];
    if (quote !== undefined) return `<blockquote><p>${quote}</p></blockquote>`;

    const bullet = lists ? BULLET_RE.exec(line)?.[1] : undefined;
    if (bullet !== undefined) return `<ul><li>${bullet}</li></ul>`;

    const ordered = lists ? ORDERED_RE.exec(line)?.[1] : undefined;
    if (ordered !== undefined) return `<ol><li>${ordered}</li></ol>`;

    return `<p>${line}</p>`;
}

export function formatHtml(html: string, { resolveImage = (url) => url }: MarkdownOptions = {}): string {
    const kept: string[] = [];
    const keep = (value: string) => `\uE000${kept.push(value) - 1}\uE000`;
    const restore = (value: string): string => value.replace(KEPT_RE, (_, index: string) => restore(kept[Number(index)] ?? ""));
    const keepTags = (value: string) =>
        value.replace(HTML_TAG_RE, (tag: string, name?: string) => (BLOCK_TAG_RE.test(name ?? "") ? `\n${keep(tag)}\n` : keep(tag)));
    const attribute = (value: string) => value.replace(/"/g, "&quot;");

    const inline = keepTags(
        keepTags(
            html
                .replace(RULE_PARAGRAPH_RE, "<hr>")
                .replace(HEADING_PARAGRAPH_RE, (_, marks: string, title: string) => `<h${marks.length}>${title}</h${marks.length}>`),
        )
            .replace(ESCAPE_RE, (_, char: string) => keep(char))
            .replace(CODE_RE, (_, code: string) => keep(`<code>${code.replace(/</g, "&lt;")}</code>`))
            .replace(IMAGE_RE, (_, alt: string, url: string) => `<img src="${attribute(resolveImage(url))}" alt="${attribute(alt)}">`)
            .replace(LINK_RE, (_, label: string, url: string) => `<a href="${url}">${label}</a>`),
    ).replace(/</g, "&lt;");

    return restore(EMPHASIS.reduce((text, [pattern, replacement]) => text.replace(pattern, replacement), inline));
}

export function markdownToHtml(markdown: string, options: MarkdownOptions = {}): string {
    const blocks = markdown
        .split(/\n+/)
        .map((line) => line.trim())
        .filter(Boolean)
        .map((line) => toBlock(line, options.lists ?? true))
        .join("")
        .replace(ADJACENT_RE, "");

    return formatHtml(blocks, options);
}
