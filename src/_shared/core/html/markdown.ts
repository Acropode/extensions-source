const HTML_TAG_RE =
  /<!--[\s\S]*?-->|<\/?(?:a|b|blockquote|br|code|del|div|em|h[1-6]|hr|i|img|li|mark|ol|p|pre|s|small|span|strike|strong|sub|sup|table|tbody|td|tfoot|th|thead|tr|u|ul)(?:\s+[\w:-]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'=<>`]+))?)*\s*\/?>/gi;

export function formatMarkdown(html: string, getImage: (id: string) => string): string {
  const kept: string[] = [];
  const keep = (value: string) => `\uE000${kept.push(value) - 1}\uE000`;
  return html
    .replace(/<p\b[^>]*>\s*(?:(?:\\+\*\s*)+|(?:\*\s*){3,})<\/p>/gi, '<hr>')
    .replace(
      /<p\b[^>]*>\s*(#{1,6})\s+([\s\S]*?)<\/p>/gi,
      (_, marks: string, title: string) => `<h${marks.length}>${title}</h${marks.length}>`,
    )
    .replace(/!\[([^\]]*)\]\(([^)\s"]+)\)/g, (_, alt: string, url: string) => {
      const id = url.match(/^\/v1\/media\/a\/([^/]+)\/?$/)?.[1];
      const src = id ? getImage(id) : url;
      return `<img src="${src}" alt="${alt.replace(/"/g, '&quot;')}">`;
    })
    .replace(HTML_TAG_RE, keep)
    .replace(/</g, '&lt;')
    .replace(/\\+([*#[\]])/g, (_, char: string) => keep(char))
    .replace(/\*\*\*\s*([^*\n]+?)\s*\*\*\*/g, '<strong><em>$1</em></strong>')
    .replace(/\*\*\s*((?:[^*\n]|\*(?!\*))+?)\s*\*\*/g, '<strong>$1</strong>')
    .replace(/(^|[^\w*])\*(?!\s)([^*\n]*[^\s*])\*(?!\w)/g, '$1<em>$2</em>')
    .replace(/\uE000(\d+)\uE000/g, (_, index: string) => kept[Number(index)] ?? "");
}
