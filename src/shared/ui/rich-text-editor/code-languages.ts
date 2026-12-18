import bash from "highlight.js/lib/languages/bash";
import css from "highlight.js/lib/languages/css";
import diff from "highlight.js/lib/languages/diff";
import ini from "highlight.js/lib/languages/ini";
import javascript from "highlight.js/lib/languages/javascript";
import json from "highlight.js/lib/languages/json";
import markdown from "highlight.js/lib/languages/markdown";
import plaintext from "highlight.js/lib/languages/plaintext";
import python from "highlight.js/lib/languages/python";
import shell from "highlight.js/lib/languages/shell";
import sql from "highlight.js/lib/languages/sql";
import typescript from "highlight.js/lib/languages/typescript";
import xml from "highlight.js/lib/languages/xml";
import yaml from "highlight.js/lib/languages/yaml";
import { createLowlight } from "lowlight";

/**
 * Highlighter for code blocks in descriptions and comments. Each grammar
 * brings its aliases (`ts`, `js`, `sh`, `html`, `yml`, `toml`, `console`). A block in any
 * other language, or in none, is coloured by auto-detection among these.
 */
export const codeBlockLowlight = createLowlight({
    bash,
    css,
    diff,
    ini,
    javascript,
    json,
    markdown,
    plaintext,
    python,
    shell,
    sql,
    typescript,
    xml,
    yaml,
});
