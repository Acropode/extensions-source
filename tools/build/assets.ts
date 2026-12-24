import { strToU8, zipSync } from "fflate";
import { readFileSync } from "fs";
import { posix } from "path";
import { LICENSE, PUBLISHER, RELEASE_REPOSITORY, SDK, SOURCE_REPOSITORY } from "../lib/config";
import { domainForDir } from "../lib/domains";
import { Manifest, languages, seanimeId, cayeId, seanimeLang } from "../lib/manifest";
import { buildCayeBundle, buildSeanimePayload } from "./payload";

type CayeSettings = { permissions: string[]; siteUrlSetting?: boolean };

export function releaseTag(manifest: Manifest): string {
    return `${manifest.id}-${manifest.version}`;
}

export function releaseUrl(manifest: Manifest, file: string): string {
    return `https://github.com/${RELEASE_REPOSITORY}/releases/download/${releaseTag(manifest)}/${file}`;
}

export function iconUrl(dir: string): string {
    return `https://raw.githubusercontent.com/${SOURCE_REPOSITORY}/main/${dir}/icon.png`;
}

function isManga(dir: string): boolean {
    return domainForDir(dir).root.endsWith("/manga");
}

export async function seanimeManifest(dir: string, manifest: Manifest) {
    return {
        id: seanimeId(manifest),
        name: manifest.name,
        description: manifest.description,
        manifestURI: releaseUrl(manifest, `${manifest.id}.json`),
        author: manifest.author,
        version: manifest.version,
        type: isManga(dir) ? "manga-provider" : "onlinestream-provider",
        language: "javascript",
        lang: seanimeLang(manifest),
        icon: iconUrl(dir),
        website: manifest.website,
        ...(manifest.notes ? { notes: manifest.notes } : {}),
        ...(manifest.readme ? { readme: manifest.readme } : {}),
        payload: await buildSeanimePayload(dir, manifest),
    };
}

export async function cayeArchive(dir: string, manifest: Manifest): Promise<Uint8Array> {
    const caye = manifest.caye as CayeSettings;
    const { code, map } = await buildCayeBundle(dir, manifest);
    const cayeManifest = {
        id: cayeId(manifest),
        name: manifest.name,
        description: manifest.description,
        publisher: PUBLISHER,
        version: manifest.version,
        license: LICENSE,
        sdk: SDK,
        icon: "assets/icon.png",
        languages: languages(manifest),
        tags: manifest.tags,
        backend: "backend.js",
        sourceMap: "backend.js.map",
        resourceClass: "ordinary",
        dataVersion: 1,
        permissions: caye.permissions,
        ...(caye.siteUrlSetting ? { connectionFields: [{ id: "url", label: "Site URL", kind: "url", required: false }] } : {}),
        providers: [
            {
                id: `${cayeId(manifest)}:source`,
                name: manifest.name,
                methods: ["source.search", "source.read", "source.list", "source.find", "source.resolve"],
                kinds: [isManga(dir) ? "caye.manga:chapter" : "caye:video"],
                connectionScopes: ["personal", "server"],
            },
        ],
        kinds: [],
    };

    return zipSync({
        "manifest.json": strToU8(JSON.stringify(cayeManifest, null, 4) + "\n"),
        "backend.js": code,
        "backend.js.map": map,
        LICENSE: readFileSync("LICENSE"),
        "assets/icon.png": readFileSync(posix.join(dir, "icon.png")),
    });
}
