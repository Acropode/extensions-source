import { readFileSync } from "fs";

export type Registry = Record<string, { version: number; file?: string; export?: string; aliases?: string[] }>;

export function readRegistry(path: string): Registry {
    const text = readFileSync(path, "utf-8");

    try {
        return JSON.parse(text);
    } catch (error) {
        throw new Error(`Invalid JSON in ${path}: ${error instanceof Error ? error.message : error}`);
    }
}
