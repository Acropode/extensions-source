export function binaryStringToUtf8(input: string): string {
    try {
        return decodeURIComponent(escape(input));
    } catch {
        return input;
    }
}
