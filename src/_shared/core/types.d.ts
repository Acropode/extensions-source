declare const __SEANIME__: boolean;

declare module "virtual:manifest" {
    export const PROVIDER_ID: string;
    export let WEBSITE: string;
    export function setWebsite(url: string | undefined): void;
}

declare class TextEncoder {
    encode(input: string): Uint8Array
}

declare class URLSearchParams {
    constructor(init?: string | Record<string, string> | string[][] | URLSearchParams)
    append(name: string, value: string): void
    delete(name: string): void
    get(name: string): string | null
    getAll(name: string): string[]
    has(name: string): boolean
    set(name: string, value: string): void
    toString(): string
}
