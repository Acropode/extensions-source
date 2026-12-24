export function loadHtml(html: string): (selector: string) => Selection {
    const root = caye.html.parse(html);

    return (selector) => root.find(selector);
}

export function toArray(selection: Selection): Selection[] {
    const items: Selection[] = [];

    selection.each((_, item) => {
        items.push(item);
    });

    return items;
}

export function scriptContaining(html: string, needle: string | RegExp): string | null {
    const script = toArray(loadHtml(html)("script"))
        .find((element) => (typeof needle === "string" ? element.text().includes(needle) : needle.test(element.text())));

    return script ? script.text() : null;
}

export function firstText(html: string, selector: string): string | null {
    return toArray(loadHtml(html)(selector))[0]?.text() ?? null;
}
