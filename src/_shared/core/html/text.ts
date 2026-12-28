const WHITESPACE_RE = /\s+/g;
const DIACRITICS_RE = /[\u0300-\u036f]+/g;
const LEADING_SPACE_RE = /^\s+/;
const TRAILING_SPACE_RE = /\s+$/;
const ENCODED_TAG_RE = /&lt;(\/?)([a-z][a-z\d]*)&gt;/gi;

export function decodeEntities(text: string): string {
    return caye.html.unescape(text);
}

export function encodeEntities(text: string, keptTags: string[] = []): string {
    return caye.html.escape(text).replace(ENCODED_TAG_RE, (match: string, slash: string, tag: string) =>
        keptTags.includes(tag.toLowerCase()) ? `<${slash}${tag}>` : match,
    );
}

export function normalizeText(text: string): string {
    return text.replace(WHITESPACE_RE, " ").trim();
}

export function stripDiacritics(text: string): string {
    return text.normalize("NFD").replace(DIACRITICS_RE, "");
}

export function getText(selection: Selection): string {
    return normalizeText(selection.text());
}

export function isLetter(char: string): boolean {
    return char.toLowerCase() !== char.toUpperCase();
}

export function isLowercase(char: string): boolean {
    return isLetter(char) && char === char.toLowerCase();
}

export function joinPieces(left: string, right: string, markOnLeft: boolean): string {
    const head = left.replace(TRAILING_SPACE_RE, "");
    const tail = right.replace(LEADING_SPACE_RE, "");
    const splitsWord = isLetter(head.slice(-1)) && isLowercase(tail.charAt(0));
    const spaceOnTextSide = markOnLeft ? head === left && tail !== right : head !== left && tail === right;

    return splitsWord && spaceOnTextSide ? head + tail : left + right;
}
