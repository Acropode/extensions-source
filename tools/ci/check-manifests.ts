import { unzipSync } from "fflate";
import { existsSync, readFileSync, statSync } from "fs";
import { basename, join } from "path";
import { Script } from "vm";
import { cayeArchive } from "../build/assets";
import { buildSeanimePayload } from "../build/payload";
import { DOMAINS, EXTRACTORS_REGISTRY, TEMPLATES_REGISTRY, findExtensionDirs } from "../lib/domains";
import { Manifest, declaredIds, isValidVersion, isValidWebsite, languages, manifestFile, readManifest, seanimeId, targetVersion } from "../lib/manifest";
import { Registry, readRegistry } from "../lib/registry";

const TEMPLATE_IMPORT_RE = /_shared\/templates\/([\w-]+)/g;
const SEANIME_ID_RE = /^[a-zA-Z][a-zA-Z0-9-]{0,39}$/;
const TAG_RE = /^[a-z0-9-]{1,32}$/;
const MAX_TAGS = 12;
const MAX_LANGUAGES = 16;
const MAX_WEBSITES = 100;
const KIB = 1024;
const MAX_ICON_BYTES = 256 * KIB;
const MAX_ARCHIVE_BYTES = 32 * 1024 * KIB;
const MAX_ENTRY_BYTES: Record<string, number> = { "backend.js": 2 * 1024 * KIB, "backend.js.map": 1024 * KIB };
const seanimeIds = new Set<string>();
const ids = new Set<string>();

const only = process.argv.indexOf("--only");
const concerned = only === -1 ? null : new Set(process.argv.slice(only + 1).filter(Boolean));

let failed = false;

function fail(file: string, message: string) {
    console.error(`::error file=${file}::${message}`);
    failed = true;
}

function asString(value: unknown): string {
    return typeof value === "string" ? value : "";
}

function checkRegistry(path: string): Registry {
    const registry = readRegistry(path);
    const aliasOwners = new Map<string, string>();

    for (const [id, entry] of Object.entries(registry)) {
        if (!isValidVersion(entry.version)) fail(path, `has entry "${id}" whose version is not a non-negative integer`);

        for (const alias of entry.aliases ?? []) {
            if (typeof alias !== "string" || alias === "" || alias !== alias.toLowerCase()) {
                fail(path, `has entry "${id}" with invalid alias ${JSON.stringify(alias)}`);
            } else if (registry[alias] || aliasOwners.has(alias)) {
                fail(path, `has entry "${id}" with alias "${alias}" already used by "${registry[alias] ? alias : aliasOwners.get(alias)}"`);
            } else {
                aliasOwners.set(alias, id);
            }
        }
    }

    return registry;
}

function isCanonicalLanguage(lang: string): boolean {
    try {
        return Intl.getCanonicalLocales(lang)[0] === lang;
    } catch {
        return false;
    }
}

function checkTags(file: string, tags: unknown): void {
    if (tags === undefined) return;
    if (!Array.isArray(tags) || tags.length > MAX_TAGS || new Set(tags).size !== tags.length || !tags.every((tag) => TAG_RE.test(asString(tag)))) {
        fail(file, `has invalid "tags" (up to ${MAX_TAGS} unique lowercase words of 1 to 32 characters)`);
    }
}

function checkWebsite(file: string, website: unknown): void {
    const list = Array.isArray(website) ? website : [website];
    const valid = list.length > 0 && list.length <= MAX_WEBSITES && new Set(list).size === list.length && list.every(isValidWebsite);
    if (!valid) fail(file, `has invalid "website" (an origin without trailing slash, or up to ${MAX_WEBSITES} unique ones)`);
}

async function checkArchive(file: string, dir: string, manifest: Manifest): Promise<void> {
    const archive = await cayeArchive(dir, manifest, "0.0.0");
    if (archive.length > MAX_ARCHIVE_BYTES) fail(file, `builds an archive of ${archive.length} bytes, above ${MAX_ARCHIVE_BYTES}`);

    for (const [name, content] of Object.entries(unzipSync(archive))) {
        const limit = MAX_ENTRY_BYTES[name];
        if (limit !== undefined && content.length > limit) fail(file, `builds "${name}" of ${content.length} bytes, above ${limit}`);
    }
}

async function main() {
    const templates = checkRegistry(TEMPLATES_REGISTRY);
    const extractors = checkRegistry(EXTRACTORS_REGISTRY);

    for (const domain of DOMAINS) {
        for (const dir of findExtensionDirs(domain.root)) {
            const manifestPath = manifestFile(dir);
            const manifest = readManifest(dir);

            if (manifest.id !== basename(dir)) {
                fail(manifestPath, `has id "${asString(manifest.id)}" instead of "${basename(dir)}"`);
            }

            if (ids.has(String(manifest.id))) fail(manifestPath, `reuses id "${asString(manifest.id)}"`);
            ids.add(String(manifest.id));

            const seanime = domain.seanimeType !== undefined;

            if (seanime) {
                const id = seanimeId(manifest);
                if (!SEANIME_ID_RE.test(id)) fail(manifestPath, `has invalid Seanime id "${id}"`);
                if (seanimeIds.has(id)) fail(manifestPath, `reuses Seanime id "${id}"`);
                seanimeIds.add(id);
            }

            for (const field of ["name", "author", "description"]) {
                if (!asString(manifest[field])) fail(manifestPath, `is missing "${field}"`);
            }
            if (languages(manifest).length === 0 || languages(manifest).some((lang) => !asString(lang))) {
                fail(manifestPath, `is missing "lang"`);
            }
            for (const target of seanime ? (["caye", "seanime"] as const) : (["caye"] as const)) {
                if (!isValidVersion(targetVersion(manifest, target))) {
                    fail(manifestPath, `has "${target}.version" which is not a non-negative integer`);
                }
            }
            checkWebsite(manifestPath, manifest.website);
            const icon = join(dir, "icon.png");
            if (!existsSync(icon)) fail(manifestPath, `has no "icon.png" in ${dir}`);
            else if (statSync(icon).size > MAX_ICON_BYTES) fail(manifestPath, `has "icon.png" above ${MAX_ICON_BYTES} bytes`);

            const langs = languages(manifest);
            if (langs.length > MAX_LANGUAGES || new Set(langs).size !== langs.length || !langs.every(isCanonicalLanguage)) {
                fail(manifestPath, `has invalid "lang" (up to ${MAX_LANGUAGES} unique canonical codes)`);
            }
            checkTags(manifestPath, manifest.tags);

            for (const id of declaredIds(manifest, "template")) {
                if (!templates[id]) fail(manifestPath, `declares unknown template "${id}"`);
            }
            for (const id of declaredIds(manifest, "servers")) {
                if (!extractors[id]) fail(manifestPath, `declares unknown server "${id}"`);
            }
            for (const [, id = ""] of readFileSync(join(dir, "payload.ts"), "utf-8").matchAll(TEMPLATE_IMPORT_RE)) {
                if (!declaredIds(manifest, "template").includes(id)) fail(manifestPath, `imports template "${id}" without declaring it`);
            }

            if (concerned && !concerned.has(dir)) continue;

            try {
                if (seanime) new Script(await buildSeanimePayload(dir, manifest), { filename: manifestPath });
                await checkArchive(manifestPath, dir, manifest);
            } catch (error) {
                fail(manifestPath, `cannot be built: ${error instanceof Error ? error.message : error}`);
            }
        }
    }

    if (failed) {
        process.exit(1);
    }
}

main().catch((error) => {
    console.error(error);
    process.exit(1);
});
