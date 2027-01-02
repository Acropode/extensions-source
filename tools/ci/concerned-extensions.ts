import { posix } from "path";
import { CORE_ROOT, DOMAINS, Domain, EXTRACTORS_DIR, EXTRACTORS_REGISTRY, TEMPLATES_DIR, TEMPLATES_REGISTRY, findExtensionDirs } from "../lib/domains";
import { changedFiles as gitChangedFiles } from "../lib/git";
import { declaredItems, readManifest } from "../lib/manifest";
import { readRegistry } from "../lib/registry";

const REBUILD_ALL_FILES = ["tsconfig.json", "src/tsconfig.json", "package.json", "package-lock.json", TEMPLATES_REGISTRY];
const REBUILD_ALL_PREFIXES = ["tools/build/", "tools/ci/", "tools/lib/", `${CORE_ROOT}/`, "src/_shared/caye/", "src/_shared/seanime/"];

const base = process.argv[2];
const changedFiles = base ? gitChangedFiles(base) : [];

function isSharedChange(file: string, domain: Domain): boolean {
    if (!file.startsWith(`${domain.sharedRoot}/`)) return false;

    return !file.startsWith(`${EXTRACTORS_DIR}/`) || posix.basename(file) === "index.ts";
}

function concernedForDomain(domain: Domain): string[] {
    const dirs = findExtensionDirs(domain.root);

    if (changedFiles.some((file) => isSharedChange(file, domain))) return dirs;

    const changedTemplates = Object.keys(readRegistry(TEMPLATES_REGISTRY)).filter((id) =>
        changedFiles.some((file) => file === `${TEMPLATES_DIR}/${id}.ts` || file.startsWith(`${TEMPLATES_DIR}/${id}/`)),
    );
    const changedExtractors = Object.entries(readRegistry(EXTRACTORS_REGISTRY))
        .filter(([, entry]) => changedFiles.includes(`${EXTRACTORS_DIR}/${entry.file}.ts`))
        .map(([id]) => id);
    const changedItems = [...changedTemplates, ...changedExtractors];

    return dirs.filter(
        (dir) => changedFiles.some((file) => file.startsWith(`${dir}/`)) || declaredItems(readManifest(dir)).some((id) => changedItems.includes(id)),
    );
}

function concernedDirs(): string[] {
    const rebuildAll = changedFiles.length === 0 || changedFiles.some((file) => REBUILD_ALL_FILES.includes(file) || REBUILD_ALL_PREFIXES.some((prefix) => file.startsWith(prefix)));

    return rebuildAll ? DOMAINS.flatMap((domain) => findExtensionDirs(domain.root)) : DOMAINS.flatMap(concernedForDomain);
}

console.log(Array.from(new Set(concernedDirs())).sort().join("\n"));
