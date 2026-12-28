import { existsSync } from "fs";
import { basename, join } from "path";
import { Script } from "vm";
import { buildCayeBundle, buildSeanimePayload } from "../build/payload";
import { DOMAINS, findExtensionDirs } from "../lib/domains";
import { declaredIds, isValidVersion, isValidWebsite, languages, manifestFile, readManifest, seanimeId, targetVersion } from "../lib/manifest";
import { readRegistry } from "../lib/registry";

const SEANIME_ID_RE = /^[a-zA-Z][a-zA-Z0-9-]{0,39}$/;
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

async function main() {
    for (const domain of DOMAINS) {
        const registry = readRegistry(domain);
        const aliasOwners = new Map<string, string>();

        for (const [id, entry] of Object.entries(registry)) {
            if (!isValidVersion(entry.version)) fail(domain.registryPath, `has entry "${id}" whose version is not a non-negative integer`);

            for (const alias of entry.aliases ?? []) {
                if (typeof alias !== "string" || alias === "" || alias !== alias.toLowerCase()) {
                    fail(domain.registryPath, `has entry "${id}" with invalid alias ${JSON.stringify(alias)}`);
                } else if (registry[alias] || aliasOwners.has(alias)) {
                    fail(domain.registryPath, `has entry "${id}" with alias "${alias}" already used by "${registry[alias] ? alias : aliasOwners.get(alias)}"`);
                } else {
                    aliasOwners.set(alias, id);
                }
            }
        }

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
            if (!isValidWebsite(manifest.website)) {
                fail(manifestPath, `has website "${asString(manifest.website)}" which is not a valid origin without trailing slash`);
            }
            if (!existsSync(join(dir, "icon.png"))) fail(manifestPath, `has no "icon.png" in ${dir}`);

            for (const item of declaredIds(manifest, domain.manifestField)) {
                if (!registry[item]) fail(manifestPath, `declares unknown ${domain.manifestField} "${item}"`);
            }

            if (concerned && !concerned.has(dir)) continue;

            try {
                if (seanime) new Script(await buildSeanimePayload(dir, manifest), { filename: manifestPath });
                await buildCayeBundle(dir, manifest);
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
