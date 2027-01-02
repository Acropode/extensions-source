import { strToU8, zipSync } from "fflate";
import { readFileSync } from "fs";
import { posix } from "path";
import { LICENSE, PUBLISHER, RELEASE_REPOSITORY, SDK, SOURCE_REPOSITORY } from "../lib/config";
import { domainForDir } from "../lib/domains";
import { MIRROR_SETTING, Manifest, languages, mirrorOptions, seanimeId, cayeId, seanimeLang, websites } from "../lib/manifest";
import { buildCayeBundle, buildSeanimePayload } from "./payload";

const ARCHIVE_DATE = new Date(1980, 0, 1);

type CayeSettings = { permissions: string[]; siteUrlSetting?: boolean; connectionFields?: object[] };

export function releaseTag(manifest: Manifest): string {
    return String(manifest.id);
}

export function releaseUrl(manifest: Manifest, file: string): string {
    return `https://github.com/${RELEASE_REPOSITORY}/releases/download/${releaseTag(manifest)}/${file}`;
}

export function iconUrl(dir: string): string {
    return `https://raw.githubusercontent.com/${SOURCE_REPOSITORY}/main/${dir}/icon.png`;
}

function seanimeUserConfig(manifest: Manifest) {
    const options = mirrorOptions(manifest);
    if (options.length === 0) return {};

    const field = { type: "select", name: MIRROR_SETTING, label: "Mirror", options, default: "" };

    return { userConfig: { version: 1, requiresConfig: false, fields: [field] } };
}

export async function seanimeManifest(dir: string, manifest: Manifest, version: string) {
    return {
        id: seanimeId(manifest),
        name: manifest.name,
        description: manifest.description,
        manifestURI: releaseUrl(manifest, `${manifest.id}.json`),
        author: manifest.author,
        version,
        type: domainForDir(dir).seanimeType,
        language: "javascript",
        lang: seanimeLang(manifest),
        icon: iconUrl(dir),
        website: websites(manifest)[0],
        ...(manifest.notes ? { notes: manifest.notes } : {}),
        ...(manifest.readme ? { readme: manifest.readme } : {}),
        ...seanimeUserConfig(manifest),
        payload: await buildSeanimePayload(dir, manifest),
    };
}

export async function cayeArchive(dir: string, manifest: Manifest, version: string): Promise<Uint8Array> {
    const caye = manifest.caye as CayeSettings;
    const { code, map } = await buildCayeBundle(dir, manifest);
    const options = mirrorOptions(manifest);
    const connectionFields = [
        ...(caye.siteUrlSetting ? [{ id: "url", label: "Site URL", kind: "url", required: false }] : []),
        ...(options.length > 0 ? [{ id: MIRROR_SETTING, label: "Mirror", kind: "choice", required: false, options }] : []),
        ...(caye.connectionFields ?? []),
    ];
    const cayeManifest = {
        id: cayeId(manifest),
        name: manifest.name,
        description: manifest.description,
        publisher: PUBLISHER,
        version,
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
        ...(connectionFields.length > 0 ? { connectionFields } : {}),
        providers: [
            {
                id: `${cayeId(manifest)}:source`,
                name: manifest.name,
                methods: ["source.search", "source.read", "source.list", "source.find", "source.resolve"],
                kinds: [domainForDir(dir).cayeKind],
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
    }, { mtime: ARCHIVE_DATE });
}
