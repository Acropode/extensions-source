import { execFileSync } from "child_process";

export function showAt(ref: string, file: string): string | undefined {
    try {
        return execFileSync("git", ["show", `${ref}:${file}`], { encoding: "utf-8", stdio: ["ignore", "pipe", "ignore"] });
    } catch {
        return undefined;
    }
}

export function changedFiles(base: string): string[] {
    try {
        return execFileSync("git", ["diff", "--name-only", base, "HEAD"], { encoding: "utf-8" }).split("\n").filter(Boolean);
    } catch (error) {
        console.error(`::warning::git diff ${base} HEAD failed, rebuilding everything: ${error instanceof Error ? error.message : error}`);
        return [];
    }
}
