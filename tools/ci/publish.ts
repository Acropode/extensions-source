import { execFileSync } from "child_process";
import { createHash } from "crypto";
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "fs";
import { posix } from "path";
import { cayeArchive, iconUrl, releaseTag, releaseUrl, seanimeManifest } from "../build/assets";
import { PUBLISHER, RELEASE_REPOSITORY, SDK } from "../lib/config";
import { DOMAINS, findExtensionDirs } from "../lib/domains";
import { Manifest, languages, readManifest, cayeId, seanimeId } from "../lib/manifest";
import { nextVersion, snapshot, snapshotAt } from "../lib/version";

type CayeEntry = { pluginId: string; version: string } & Record<string, unknown>;
type SeanimeEntry = { id: string; manifestURI: string } & Record<string, unknown>;

const MAX_OUTPUT_BYTES = 64 * 1024 * 1024;

function ghBytes(...args: string[]): Buffer {
    return execFileSync("gh", [...args, "--repo", RELEASE_REPOSITORY], { maxBuffer: MAX_OUTPUT_BYTES });
}

function gh(...args: string[]): string {
    return ghBytes(...args).toString("utf-8");
}

function readJson<T>(file: string, fallback: T): T {
    return existsSync(file) ? (JSON.parse(readFileSync(file, "utf-8")) as T) : fallback;
}

function writeJson(file: string, value: unknown): void {
    writeFileSync(file, JSON.stringify(value, null, 4) + "\n");
}

function withDigestPrefix(entry: CayeEntry): CayeEntry {
    const digest = String(entry.digest);

    return digest.startsWith("sha256:") ? entry : { ...entry, digest: `sha256:${digest}` };
}

function lastSource(target: string): string | undefined {
    const message = execFileSync("git", ["-C", target, "log", "-1", "--grep=^Source: ", "--format=%B"], { encoding: "utf-8" });
    return message.match(/^Source: ([0-9a-f]{40})$/m)?.[1];
}

const assetCache = new Map<string, Buffer | undefined>();

function releasedAsset(manifest: Manifest, file: string, tags: Set<string>): Buffer | undefined {
    const tag = releaseTag(manifest);
    if (!tags.has(tag)) return undefined;

    const key = `${tag}/${file}`;
    if (!assetCache.has(key)) assetCache.set(key, downloadAsset(tag, file));

    return assetCache.get(key);
}

function downloadAsset(tag: string, file: string): Buffer | undefined {
    const { assets } = JSON.parse(gh("release", "view", tag, "--json", "assets")) as { assets: { name: string }[] };
    if (!assets.some((asset) => asset.name === file)) return undefined;

    return ghBytes("release", "download", tag, "--pattern", file, "--output", "-");
}

function serialize(released: unknown): string {
    return JSON.stringify(released, null, 4) + "\n";
}

function upload(manifest: Manifest, file: string, content: string | Uint8Array, tags: Set<string>): void {
    const tag = releaseTag(manifest);
    if (releasedAsset(manifest, file, tags)?.equals(Buffer.from(content))) return;

    const output = posix.join("dist", tag);
    const path = posix.join(output, file);

    mkdirSync(output, { recursive: true });
    writeFileSync(path, content);

    if (!tags.has(tag)) {
        gh("release", "create", tag, "--title", String(manifest.name), "--notes", "");
        tags.add(tag);
    }
    gh("release", "upload", tag, path, "--clobber");
}

async function main() {
    const [target] = process.argv.slice(2);
    if (!target) throw new Error("Usage: npm run publish:releases -- <extensions repository>");

    const seanimeIndex = posix.join(target, "seanime.json");
    const cayeIndex = posix.join(target, "caye.json");
    const oldSeanime = readJson<SeanimeEntry[]>(seanimeIndex, []);
    const oldCaye = readJson<{ releases: CayeEntry[] }>(cayeIndex, { releases: [] }).releases;
    const tags = new Set<string>(JSON.parse(gh("release", "list", "--limit", "1000", "--json", "tagName")).map((release: { tagName: string }) => release.tagName));

    const source = lastSource(target);
    let published = false;
    const seanime: SeanimeEntry[] = [];
    const caye: CayeEntry[] = [];

    for (const domain of DOMAINS) {
        for (const dir of findExtensionDirs(domain.root)) {
            const manifest = readManifest(dir);
            const publishedCaye = oldCaye.find((entry) => entry.pluginId === cayeId(manifest));
            const cayeVersion = nextVersion(publishedCaye?.version, source ? snapshotAt(source, dir, "caye") : undefined, snapshot(manifest, "caye"));

            if (domain.seanimeType) {
                const publishedSeanime = oldSeanime.find((entry) => entry.id === seanimeId(manifest));
                const remote = releasedAsset(manifest, `${manifest.id}.json`, tags)?.toString("utf-8");
                if (publishedSeanime && !remote) throw new Error(`Release asset "${manifest.id}.json" is missing`);
                const currentSeanime: string | undefined = remote ? JSON.parse(remote).version : undefined;
                let seanimeVersion = nextVersion(currentSeanime, source ? snapshotAt(source, dir, "seanime") : undefined, snapshot(manifest, "seanime"));
                const resumed =
                    currentSeanime !== undefined &&
                    currentSeanime !== seanimeVersion &&
                    remote === serialize(await seanimeManifest(dir, manifest, currentSeanime));
                if (resumed) seanimeVersion = currentSeanime;

                if (publishedSeanime && !resumed && currentSeanime === seanimeVersion) {
                    seanime.push(publishedSeanime);
                } else {
                    const released = await seanimeManifest(dir, manifest, seanimeVersion);
                    upload(manifest, `${manifest.id}.json`, serialize(released), tags);
                    const { id, name, description, manifestURI, author, type, language, lang, icon, website } = released;
                    seanime.push({ id, name, description, manifestURI, author, type, language, lang, icon, website });
                    published = true;
                    console.log(`✓ published ${manifest.id} ${seanimeVersion} (Seanime)`);
                }
            }

            if (publishedCaye && publishedCaye.version === cayeVersion) {
                caye.push(withDigestPrefix(publishedCaye));
            } else {
                const file = `${cayeId(manifest)}-${cayeVersion}.zip`;
                const archive = await cayeArchive(dir, manifest, cayeVersion);
                upload(manifest, file, archive, tags);
                caye.push({
                    pluginId: cayeId(manifest),
                    name: manifest.name,
                    version: cayeVersion,
                    url: releaseUrl(manifest, file),
                    digest: `sha256:${createHash("sha256").update(archive).digest("hex")}`,
                    publisher: PUBLISHER,
                    sdk: SDK,
                    notes: manifest.description,
                    description: manifest.description,
                    languages: languages(manifest),
                    tags: manifest.tags,
                    capabilities: ["source"],
                    icon: iconUrl(dir),
                });
                published = true;
                console.log(`✓ published ${manifest.id} ${cayeVersion} (Caye)`);
            }
        }
    }

    writeJson(seanimeIndex, seanime.sort((a, b) => a.id.localeCompare(b.id)));
    writeJson(cayeIndex, { publisher: PUBLISHER, releases: caye.sort((a, b) => a.pluginId.localeCompare(b.pluginId)) });
    if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `published=${published}\n`);
}

main().catch((error) => {
    console.error(error);
    process.exit(1);
});
