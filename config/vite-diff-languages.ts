import type { Plugin } from "vite";

import path from "node:path";

/** What `@git-diff-view/lowlight` gets when it imports `lowlight`. */
const DIFF_LOWLIGHT = path
    .resolve(
        import.meta.dirname,
        "../src/features/git-integration/lib/diff-lowlight.ts"
    )
    .replaceAll("\\", "/");

const DIFF_HIGHLIGHTER = "@git-diff-view/lowlight";

/**
 * `@git-diff-view/lowlight` registers lowlight's `all` (190 grammars, ~700 KB)
 * as it loads, and `@git-diff-view/core` imports it statically, so no option
 * of the diff viewer leaves it out. This hands that one importer our own
 * `lowlight` with the grammars a PR diff needs; everyone else still gets the
 * package.
 */
export function diffLanguages(): Plugin {
    const name = "plotops:diff-languages";
    return {
        config: () => ({
            // The dev server pre-bundles the viewer, and that step runs only
            // the plugins named here.
            optimizeDeps: {
                rolldownOptions: {
                    plugins: [{ name, resolveId: resolveDiffLowlight }],
                },
            },
        }),
        enforce: "pre",
        name,
        resolveId: resolveDiffLowlight,
    };
}

export function resolveDiffLowlight(source: string, importer?: string) {
    if (source !== "lowlight") return;
    const from = importer?.replaceAll("\\", "/");
    if (!from?.includes(`/node_modules/${DIFF_HIGHLIGHTER}/`)) return;
    return DIFF_LOWLIGHT;
}
