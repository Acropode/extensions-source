import { API_VERSION, REPOSITORY_VERSION } from "./config";
import { domainForDir } from "./domains";
import { showAt } from "./git";
import { Manifest, Target, declaredIds, manifestFile, readManifest, targetVersion } from "./manifest";
import { Registry, readRegistry } from "./registry";

export type Snapshot = { key: string; total: number };

const PREFIX = `${REPOSITORY_VERSION}.${API_VERSION}.`;

function toSnapshot(dir: string, manifest: Manifest, registry: Registry, target: Target): Snapshot {
    const source = targetVersion(manifest, target) as number;
    const items = declaredIds(manifest, domainForDir(dir).manifestField)
        .sort()
        .map((id) => [id, registry[id]!.version] as const);

    return {
        key: JSON.stringify([source, items]),
        total: items.reduce((total, [, version]) => total + version, source),
    };
}

export function snapshot(dir: string, manifest: Manifest, target: Target): Snapshot {
    return toSnapshot(dir, manifest, readRegistry(domainForDir(dir)), target);
}

export function snapshotAt(ref: string, dir: string, target: Target): Snapshot | undefined {
    const manifest = showAt(ref, manifestFile(dir));
    const registry = showAt(ref, domainForDir(dir).registryPath);
    if (!manifest || !registry) return undefined;
    return toSnapshot(dir, JSON.parse(manifest), JSON.parse(registry), target);
}

export function nextVersion(published: string | undefined, previous: Snapshot | undefined, current: Snapshot): string {
    if (!published?.startsWith(PREFIX)) return `${PREFIX}${current.total}`;
    if (previous?.key === current.key) return published;
    return `${PREFIX}${Number(published.slice(PREFIX.length)) + 1}`;
}

export function localVersion(dir: string, target: Target): string {
    return nextVersion(undefined, undefined, snapshot(dir, readManifest(dir), target));
}
