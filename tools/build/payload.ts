import * as esbuild from "esbuild";
import { posix } from "path";
import { domainForDir } from "../lib/domains";
import { MIRROR_SETTING, Manifest, cayeId, declaredIds, websites } from "../lib/manifest";
import { extractorsMapModule } from "./extractors-map";
import { postProcess, sanitizeSourceMap, stripCommentsKeepingLines } from "./post-process";
import { VirtualModule, virtualModulesPlugin } from "./virtual-modules";

export type CayeBundle = { code: Uint8Array; map: Uint8Array };

function manifestModule(manifest: Manifest, seanime: boolean): VirtualModule {
    const list = websites(manifest);
    const website = JSON.stringify(list[0]);
    const preference = `$getUserPreference(${JSON.stringify(MIRROR_SETTING)})`;
    const initial = seanime && list.length > 1 ? `${JSON.stringify(list)}.find((url) => url === ${preference}) || ${website}` : website;

    return {
        contents: [
            `export const PROVIDER_ID = ${JSON.stringify(`${cayeId(manifest)}:source`)};`,
            `export let WEBSITE = ${initial};`,
            `export function setWebsite(url) { WEBSITE = url?.replace(/\\/+$/, "") || ${website}; }`,
        ].join("\n"),
    };
}

function options(manifest: Manifest, seanime: boolean): esbuild.BuildOptions {
    const modules: Record<string, VirtualModule> = { "virtual:manifest": manifestModule(manifest, seanime) };
    const servers = declaredIds(manifest, "servers");
    modules["virtual:extractors-map"] = extractorsMapModule(servers);

    return {
        bundle: true,
        write: false,
        platform: "neutral",
        charset: "utf8",
        define: { __SEANIME__: String(seanime) },
        plugins: [virtualModulesPlugin(modules)],
        tsconfigRaw: {},
    };
}

export async function buildSeanimePayload(dir: string, manifest: Manifest): Promise<string> {
    const manga = domainForDir(dir).root.endsWith("/manga");
    const create = manga
        ? `import { createMangaProvider } from "./src/_shared/seanime/manga";
           export const create = () => createMangaProvider(new Provider());`
        : `import { createAnimeProvider } from "./src/_shared/seanime/onlinestream";
           export const create = () => createAnimeProvider(new Provider(), ${JSON.stringify(declaredIds(manifest, "servers"))});`;

    const result = await esbuild.build({
        ...options(manifest, true),
        stdin: { contents: `import { Provider } from "./${posix.join(dir, "payload")}";\n${create}`, resolveDir: ".", loader: "ts" },
        inject: ["src/_shared/seanime/host.ts"],
        format: "iife",
        globalName: "extension",
        target: "es2020",
    });

    const bundle = postProcess(result.outputFiles![0]!.text);

    return `${bundle}class Provider {\n  constructor() {\n    Object.assign(this, extension.create());\n  }\n}\n`;
}

export async function buildCayeBundle(dir: string, manifest: Manifest): Promise<CayeBundle> {
    const result = await esbuild.build({
        ...options(manifest, false),
        stdin: {
            contents: `import { Provider } from "./${posix.join(dir, "payload")}";
                       import { register } from "./src/_shared/caye/register";
                       register(new Provider());`,
            resolveDir: ".",
            loader: "ts",
        },
        outfile: "backend.js",
        format: "iife",
        target: "es2015",
        sourcemap: "linked",
    });
    const file = (name: string) => result.outputFiles!.find((output) => output.path.endsWith(name))!.contents;

    const code = stripCommentsKeepingLines(new TextDecoder().decode(file("backend.js")));

    const map = sanitizeSourceMap(new TextDecoder().decode(file("backend.js.map")));

    return { code: new TextEncoder().encode(code), map: new TextEncoder().encode(map) };
}
