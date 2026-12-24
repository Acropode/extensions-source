import { execFileSync } from "child_process";
import { createHash } from "crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "fs";
import { posix } from "path";
import { cayeArchive, iconUrl, releaseTag, releaseUrl, seanimeManifest } from "../build/assets";
import { PUBLISHER, RELEASE_REPOSITORY, SDK } from "../lib/config";
import { DOMAINS, findExtensionDirs } from "../lib/domains";
import { Manifest, languages, readManifest, cayeId, seanimeId } from "../lib/manifest";

type CayeEntry = { pluginId: string; version: string } & Record<string, unknown>;
type SeanimeEntry = { id: string; manifestURI: string } & Record<string, unknown>;

function gh(...args: string[]): string {
    return execFileSync("gh", [...args, "--repo", RELEASE_REPOSITORY], { encoding: "utf-8" });
}

function readJson<T>(file: string, fallback: T): T {
    return existsSync(file) ? (JSON.parse(readFileSync(file, "utf-8")) as T) : fallback;
}

function writeJson(file: string, value: unknown): void {
    writeFileSync(file, JSON.stringify(value, null, 4) + "\n");
}

function compareVersions(a: string, b: string): number {
    return a.localeCompare(b, "en", { numeric: true });
}

async function releaseAssets(dir: string, manifest: Manifest, tags: string[]) {
    const tag = releaseTag(manifest);
    const output = posix.join("dist", tag);
    const seanimeFile = posix.join(output, `${manifest.id}.json`);
    const cayeFile = posix.join(output, `${cayeId(manifest)}-${manifest.version}.zip`);

    mkdirSync(output, { recursive: true });

    if (tags.includes(tag)) {
        gh("release", "download", tag, "--dir", output, "--clobber");
    } else {
        writeJson(seanimeFile, await seanimeManifest(dir, manifest));
        writeFileSync(cayeFile, await cayeArchive(dir, manifest));
        gh("release", "create", tag, seanimeFile, cayeFile, "--title", `${manifest.name} ${manifest.version}`, "--notes", "");
    }

    return { seanimeFile, cayeFile };
}

async function main() {
    const [target] = process.argv.slice(2);
    if (!target) throw new Error("Usage: npm run publish:releases -- <extensions repository>");

    const seanimeIndex = posix.join(target, "seanime.json");
    const cayeIndex = posix.join(target, "caye.json");
    const oldSeanime = readJson<SeanimeEntry[]>(seanimeIndex, []);
    const oldCaye = readJson<{ releases: CayeEntry[] }>(cayeIndex, { releases: [] }).releases;
    const tags: string[] = JSON.parse(gh("release", "list", "--limit", "1000", "--json", "tagName")).map((release: { tagName: string }) => release.tagName);

    const seanime: SeanimeEntry[] = [];
    const caye: CayeEntry[] = [];

    for (const domain of DOMAINS) {
        for (const dir of findExtensionDirs(domain.root)) {
            const manifest = readManifest(dir);
            const version = String(manifest.version);
            const previous = oldCaye.find((entry) => entry.pluginId === cayeId(manifest));
            const previousSeanime = oldSeanime.find((entry) => entry.id === seanimeId(manifest));

            if (previous && compareVersions(version, previous.version) < 0) {
                throw new Error(`${cayeId(manifest)}: version ${version} is older than the published ${previous.version}`);
            }
            if (previous && previousSeanime && previous.version === version) {
                seanime.push(previousSeanime);
                caye.push(previous);
                continue;
            }

            const { seanimeFile, cayeFile } = await releaseAssets(dir, manifest, tags);
            const older = new RegExp(`^${manifest.id}-\\d+\\.\\d+\\.\\d+$`);

            for (const tag of tags.filter((tag) => older.test(tag) && tag !== releaseTag(manifest))) {
                gh("release", "upload", tag, seanimeFile, "--clobber");
            }

            const released = JSON.parse(readFileSync(seanimeFile, "utf-8"));
            const { id, name, description, manifestURI, author, type, language, lang, icon, website } = released;
            seanime.push({ id, name, description, manifestURI, author, type, language, lang, icon, website });

            caye.push({
                pluginId: cayeId(manifest),
                name: manifest.name,
                version,
                url: releaseUrl(manifest, `${cayeId(manifest)}-${version}.zip`),
                digest: createHash("sha256").update(readFileSync(cayeFile)).digest("hex"),
                publisher: PUBLISHER,
                sdk: SDK,
                notes: manifest.description,
                description: manifest.description,
                languages: languages(manifest),
                tags: manifest.tags,
                capabilities: ["source"],
                icon: iconUrl(dir),
            });

            console.log(`✓ published ${releaseTag(manifest)}`);
        }
    }

    writeJson(seanimeIndex, seanime.sort((a, b) => a.id.localeCompare(b.id)));
    writeJson(cayeIndex, { publisher: PUBLISHER, releases: caye.sort((a, b) => a.pluginId.localeCompare(b.pluginId)) });
}

main().catch((error) => {
    console.error(error);
    process.exit(1);
});
