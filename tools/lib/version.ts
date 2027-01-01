import { API_VERSION, REPOSITORY_VERSION } from "./config";
import { EXTRACTORS_REGISTRY, TEMPLATES_REGISTRY } from "./domains";
import { showAt } from "./git";
import { Manifest, Target, declaredIds, manifestFile, readManifest, targetVersion } from "./manifest";
import { Registry, readRegistry } from "./registry";

export type Snapshot = { key: string; total: number };

const PREFIX = `${REPOSITORY_VERSION}.${API_VERSION}.`;

const REGISTRY_FIELDS = [
    ["template", TEMPLATES_REGISTRY],
    ["servers", EXTRACTORS_REGISTRY],
] as const;

function toSnapshot(manifest: Manifest, registryAt: (path: string) => Registry | undefined, target: Target): Snapshot | undefined {
    const source = targetVersion(manifest, target) as number;
    const items: [string, number][] = [];

    for (const [field, path] of REGISTRY_FIELDS) {
        for (const id of declaredIds(manifest, field)) {
            const version = registryAt(path)?.[id]?.version;
            if (version === undefined) return undefined;
            items.push([id, version]);
        }
    }

    items.sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));

    return {
        key: JSON.stringify([source, items]),
        total: items.reduce((total, [, version]) => total + version, source),
    };
}

export function snapshot(manifest: Manifest, target: Target): Snapshot {
    const current = toSnapshot(manifest, readRegistry, target);
    if (!current) throw new Error(`Unknown template or server in "${manifest.id}"`);
    return current;
}

export function snapshotAt(ref: string, dir: string, target: Target): Snapshot | undefined {
    const manifest = showAt(ref, manifestFile(dir));
    if (!manifest) return undefined;

    return toSnapshot(
        JSON.parse(manifest),
        (path) => {
            const registry = showAt(ref, path);
            return registry ? JSON.parse(registry) : undefined;
        },
        target,
    );
}

export function nextVersion(published: string | undefined, previous: Snapshot | undefined, current: Snapshot): string {
    if (!published?.startsWith(PREFIX)) return `${PREFIX}${current.total}`;
    if (previous?.key === current.key) return published;
    return `${PREFIX}${Number(published.slice(PREFIX.length)) + 1}`;
}

export function localVersion(dir: string, target: Target): string {
    return nextVersion(undefined, undefined, snapshot(readManifest(dir), target));
}
