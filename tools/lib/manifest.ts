import { readFileSync } from "fs";
import { posix } from "path";
import { ID_PREFIX } from "./config";

export type Manifest = Record<string, unknown>;
export type Target = "caye" | "seanime";

export function manifestFile(dir: string): string {
    return posix.join(dir, "manifest.json");
}

export function readManifest(dir: string): Manifest {
    const file = manifestFile(dir);
    const text = readFileSync(file, "utf-8");

    try {
        return JSON.parse(text);
    } catch (error) {
        throw new Error(`Invalid JSON in ${file}: ${error instanceof Error ? error.message : error}`);
    }
}

export function declaredIds(manifest: Manifest, field: string): string[] {
    const value = manifest[field];
    if (Array.isArray(value)) return value.map(String);
    return value ? [String(value)] : [];
}

export function declaredItems(manifest: Manifest): string[] {
    return [...declaredIds(manifest, "template"), ...declaredIds(manifest, "servers")];
}

export function isValidWebsite(value: unknown): value is string {
    return typeof value === "string" && /^https?:\/\/[^\s/]+$/.test(value);
}

export const MIRROR_SETTING = "mirror";

export function websites(manifest: Manifest): string[] {
    return declaredIds(manifest, "website");
}

export function mirrorOptions(manifest: Manifest): { value: string; label: string }[] {
    const list = websites(manifest);
    if (list.length < 2) return [];

    return list.map((url) => ({ value: url, label: url.replace(/^https?:\/\//, "") }));
}

export function cayeId(manifest: Manifest): string {
    return `${ID_PREFIX}${manifest.id}`;
}

export function seanimeId(manifest: Manifest): string {
    const override = (manifest.seanime as { id?: string } | undefined)?.id;
    return override ?? String(manifest.id);
}

export function targetVersion(manifest: Manifest, target: Target): unknown {
    return (manifest[target] as { version?: unknown } | undefined)?.version;
}

export function isValidVersion(value: unknown): value is number {
    return Number.isInteger(value) && (value as number) >= 0;
}

export function languages(manifest: Manifest): string[] {
    return declaredIds(manifest, "lang");
}

export function seanimeLang(manifest: Manifest): string {
    const list = languages(manifest);
    return list.length > 1 ? "ALL" : list[0]!;
}
