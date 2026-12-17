import dart from "highlight.js/lib/languages/dart";
import dockerfile from "highlight.js/lib/languages/dockerfile";
import elixir from "highlight.js/lib/languages/elixir";
import gradle from "highlight.js/lib/languages/gradle";
import groovy from "highlight.js/lib/languages/groovy";
import powershell from "highlight.js/lib/languages/powershell";
import protobuf from "highlight.js/lib/languages/protobuf";
import scala from "highlight.js/lib/languages/scala";
import { common } from "lowlight";

/**
 * Stands in for `lowlight` inside `@git-diff-view/lowlight`
 * (`config/vite-diff-languages.ts`), which asks it for `all` and
 * `createLowlight`. Rule: a language `langFromFilename` maps to is registered
 * here; a file in any other language gets its colours by auto-detection.
 * The dev server caches this file with the viewer's dependencies: restart it
 * with `npm run dev -- --force` after an edit.
 */
export const all = {
    ...common,
    dart,
    dockerfile,
    elixir,
    gradle,
    groovy,
    powershell,
    protobuf,
    scala,
};

export { createLowlight } from "lowlight";
