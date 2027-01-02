import { mkdirSync, rmSync, writeFileSync } from "fs";
import { posix } from "path";
import { DOMAINS, domainForDir, findExtensionDirs } from "../lib/domains";
import { cayeId, readManifest } from "../lib/manifest";
import { localVersion } from "../lib/version";
import { cayeArchive, seanimeManifest } from "./assets";

async function buildExtension(dir: string) {
    const manifest = readManifest(dir);
    const output = posix.join("dist", String(manifest.id));
    const cayeVersion = localVersion(dir, "caye");

    rmSync(output, { recursive: true, force: true });
    mkdirSync(output, { recursive: true });
    if (domainForDir(dir).seanimeType) {
        const released = await seanimeManifest(dir, manifest, localVersion(dir, "seanime"));
        writeFileSync(posix.join(output, `${manifest.id}.json`), JSON.stringify(released, null, 4) + "\n");
    }
    writeFileSync(posix.join(output, `${cayeId(manifest)}-${cayeVersion}.zip`), await cayeArchive(dir, manifest, cayeVersion));

    console.log(`✓ built ${dir}`);
}

async function main() {
    const requested = process.argv.slice(2).filter(Boolean);
    const dirs = requested.length > 0 ? requested : DOMAINS.flatMap((domain) => findExtensionDirs(domain.root));

    const results = await Promise.allSettled(dirs.map(buildExtension));
    const failures = results.flatMap((result, index) => (result.status === "rejected" ? [{ dir: dirs[index], reason: result.reason }] : []));

    for (const { dir, reason } of failures) console.error(`✗ failed ${dir}`, reason);
    if (failures.length > 0) process.exit(1);
}

main().catch((err) => {
    console.error(err);
    process.exit(1);
});
