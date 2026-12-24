const PATH_COMMENT_RE = /^[ \t]*\/\/ (?:.+\.tsx?|virtual:.+|<stdin>)\n/gm;

function stripPathComments(code: string): string {
    return code.replace(PATH_COMMENT_RE, "");
}

function stripPureAnnotations(code: string): string {
    return code.replace(/\/\* @__PURE__ \*\/ ?/g, "");
}

function stripExports(code: string): string {
    return code
        .replace(/export\s*\{[^}]*\}\s*;?\s*/g, "")
        .replace(/^export (?=(class|function|const|let|var)\s)/gm, "");
}

export function postProcess(code: string): string {
    return stripPureAnnotations(stripExports(stripPathComments(code)));
}

export function stripCommentsKeepingLines(code: string): string {
    return stripPureAnnotations(code.replace(PATH_COMMENT_RE, "\n"));
}

export function sanitizeSourceMap(json: string): string {
    const map = JSON.parse(json) as { sources: string[] };
    map.sources = map.sources.map((source) => {
        if (source === "<stdin>") return "entry.ts";
        return source.replace(/^virtual:(?:virtual:)?(.+)$/, "virtual/$1.ts");
    });

    return JSON.stringify(map);
}
