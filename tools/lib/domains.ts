import { existsSync, readdirSync } from "fs";
import { posix } from "path";

export type Domain = {
    root: string;
    sharedRoot: string;
    cayeKind: string;
    seanimeType?: string;
};

export const SHARED_ROOT = "src/_shared";
export const CORE_ROOT = `${SHARED_ROOT}/core`;
export const TEMPLATES_DIR = `${SHARED_ROOT}/templates`;
export const EXTRACTORS_DIR = `${SHARED_ROOT}/onlinestream/extractors`;
export const TEMPLATES_REGISTRY = `${SHARED_ROOT}/registry.json`;
export const EXTRACTORS_REGISTRY = `${SHARED_ROOT}/onlinestream/registry.json`;
export const EXTENSIONS_ROOT = "src/extensions";

function defineDomain(options: { name: string; cayeKind: string; seanimeType?: string }): Domain {
    return {
        root: `${EXTENSIONS_ROOT}/${options.name}`,
        sharedRoot: `${SHARED_ROOT}/${options.name}`,
        cayeKind: options.cayeKind,
        seanimeType: options.seanimeType,
    };
}

export const DOMAINS: Domain[] = [
    defineDomain({ name: "onlinestream", cayeKind: "caye:video", seanimeType: "onlinestream-provider" }),
    defineDomain({ name: "manga", cayeKind: "caye.manga:chapter", seanimeType: "manga-provider" }),
    defineDomain({ name: "lightnovel", cayeKind: "caye.light-novels:chapter" }),
];

export function findExtensionDirs(dir: string): string[] {
    return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
        if (!entry.isDirectory()) return [];

        const full = posix.join(dir, entry.name);
        return existsSync(posix.join(full, "payload.ts")) ? [full] : findExtensionDirs(full);
    });
}

export function domainForDir(dir: string): Domain {
    const normalized = posix.normalize(dir.replace(/\\/g, "/"));
    const domain = DOMAINS.find((d) => normalized.startsWith(`${d.root}/`));
    if (!domain) throw new Error(`No domain configured for ${dir}`);
    return domain;
}
