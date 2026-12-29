import eslint from "@eslint/js";
import eslintConfigPrettier from "eslint-config-prettier";
import { flatConfigs as importXFlatConfigs } from "eslint-plugin-import-x";
import { configs as perfectionistConfigs } from "eslint-plugin-perfectionist";
import reactHooks from "eslint-plugin-react-hooks";
import unicorn from "eslint-plugin-unicorn";
import globals from "globals";
import { readdirSync, readFileSync } from "node:fs";
import { config, configs as tseslintConfigs } from "typescript-eslint";

import {
    MAX_CODE_LINES,
    maxCodeLines,
} from "./config/eslint-max-code-lines.ts";
import fileSizeCeilings from "./config/file-size-ceilings.json" with { type: "json" };
import sourceReadingTests from "./config/source-reading-tests.json" with { type: "json" };

/**
 * A ban covers every way to write the same thing, each tried on a sample file
 * before the commit: for an import, the alias, a relative path, a re-export and
 * `import()` (the import rules see only static ones: add a syntax selector).
 */

/**
 * ADR 0009: features form a DAG. A feature imports only features on a LOWER
 * layer — never one on its own layer or above. To add a dependency, move the
 * feature up (or the dependency down); to add a feature, give it a layer.
 */
const FEATURE_LAYERS = [
    ["guest-mode", "legal", "mcp-showcase", "whats-new"],
    ["auth", "boards", "flow-reports"],
    ["teams"],
    ["git-integration"],
    ["projects"],
    ["ci-cd", "custom-fields", "labels", "notifications"],
    ["tasks"],
    ["list", "sprints"],
    ["app-shell", "command-palette"],
];

const FEATURES = readdirSync(new URL("src/features", import.meta.url), {
    withFileTypes: true,
})
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name);
const UNLAYERED = FEATURES.filter(
    (feature) => !FEATURE_LAYERS.flat().includes(feature)
);
if (UNLAYERED.length > 0) {
    throw new Error(
        `eslint.config.js: give ${UNLAYERED.join(", ")} a layer in FEATURE_LAYERS (ADR 0009)`
    );
}

const TEST_FILES = ["src/**/*.test.{ts,tsx}", "src/**/*.spec.{ts,tsx}"];

/**
 * TASK-272: a test that reads a source file and matches it with a regex passes
 * with broken logic and fails on a harmless refactor. New tests run the code;
 * config/source-reading-tests.json lists the old ones and only shrinks: an
 * entry goes once its file stops reading files.
 */
const FS_IMPORT = /["'](?:node:)?fs(?:\/promises)?["']/;
const convertedTests = sourceReadingTests.filter((file) => {
    try {
        return !FS_IMPORT.test(
            readFileSync(new URL(file, import.meta.url), "utf8")
        );
    } catch {
        return true;
    }
});
if (convertedTests.length > 0) {
    throw new Error(
        `eslint.config.js: remove ${convertedTests.join(", ")} from config/source-reading-tests.json: no longer reads files`
    );
}
const SOURCE_READING_BAN_FILES = [
    ...TEST_FILES,
    "src/**/*.test-helper.{ts,tsx}",
];
const sourceReadingMessage =
    "Test what the code does, not its text: import the module and call it, or render it (*.hook.test.ts). A rule about imports or syntax goes in eslint.config.js. Don't add to config/source-reading-tests.json; a test of a file that is not code (_redirects, a migration) disables this line and says why.";

const featureLayerZones = FEATURE_LAYERS.flatMap((layer, rank) =>
    layer.map((feature) => ({
        from: FEATURE_LAYERS.slice(rank)
            .flat()
            .filter((other) => other !== feature)
            .map((other) => `./src/features/${other}`),
        message: `ADR 0009: features/${feature} imports only features on a lower layer (FEATURE_LAYERS in eslint.config.js).`,
        target: `./src/features/${feature}`,
    }))
);

const sliceLayerZones = [
    {
        from: ["./src/entities", "./src/features", "./src/widgets"],
        message: "shared is the bottom layer: it imports no slice.",
        target: "./src/shared",
    },
    {
        from: ["./src/app", "./src/routes"],
        message: "shared does not import app or routes.",
        target: "./src/shared",
    },
    {
        from: ["./src/features", "./src/widgets", "./src/app", "./src/routes"],
        message: "entities import only shared.",
        target: "./src/entities",
    },
    {
        from: ["./src/widgets", "./src/routes", "./src/app"],
        message:
            "features do not import widgets, routes or app: take app state through a parameter or i18next (see notification-search-copy.ts).",
        target: "./src/features",
    },
];

const publicApiMessage =
    "Import another slice through its public API — `@/features/x` (model, api, lib), `@/features/x/ui` (components) or `@/entities/x` — not its internals.";

/**
 * A confirm is `ConfirmDialog` (TASK-276): it ignores a click during the exit
 * animation and holds its buttons while an async action runs, so the action
 * can't run twice. Only `src/shared` builds on the primitives, by any path.
 */
const alertDialogMessage =
    "Ask with ConfirmDialog from @/shared/ui/confirm-dialog: content, an icon or a confirm that waits on a choice go in its props (children, confirmIcon, confirmDisabled).";
const ALERT_DIALOG_OUTSIDE_SHARED = {
    paths: [
        { message: alertDialogMessage, name: "@base-ui/react/alert-dialog" },
    ],
    patterns: [
        // The alias and any relative path to the shadcn file.
        { group: ["**/shadcn/ui/alert-dialog"], message: alertDialogMessage },
        // The shadcn barrel re-exports it.
        {
            importNamePattern: "^AlertDialog",
            message: alertDialogMessage,
            regex: "^@/shared/shadcn$",
        },
    ],
};

/** Loaded on demand (`import()`), so a visitor who never opens the demo skips it. */
const DEMO_SEED_ON_DEMAND = {
    group: ["**/guest-demo-seed"],
    message:
        "The demo seed is its own chunk: load it with loadGuestDemoSeed, never import it directly.",
};

/**
 * Other slices only via their public API; a slice's own files stay free.
 * A feature has two entry points: `index.ts` (model, api, lib — no React UI) and
 * `ui/index.ts` (components), so pure code never loads another slice's UI.
 * `sharedOnly` holds the imports only `src/shared` may use.
 */
function publicApiOnly(
    own,
    extraPatterns = [],
    sharedOnly = ALERT_DIALOG_OUTSIDE_SHARED
) {
    const group = ["@/features/*/**", "@/entities/*/**", "!@/features/*/ui"];
    if (own) group.push(`!@/${own}/**`);
    const paths = own
        ? [
              {
                  message:
                      "Inside a slice, import its files directly: its own index.ts is for other slices (and invites cycles).",
                  name: `@/${own}`,
              },
              {
                  message:
                      "Inside a slice, import its files directly: its own ui/index.ts is for other slices.",
                  name: `@/${own}/ui`,
              },
          ]
        : [];
    return {
        "no-restricted-imports": [
            "error",
            {
                paths: [...paths, ...sharedOnly.paths],
                patterns: [
                    { group, message: publicApiMessage },
                    DEMO_SEED_ON_DEMAND,
                    ...extraPatterns,
                    ...sharedOnly.patterns,
                ],
            },
        ],
    };
}

/** A `.rpc(...)` call on the typed Supabase client. */
const RPC_CALL = "CallExpression[callee.property.name='rpc']";
/**
 * `x as T`, `<T>x` or `x!`; `as const` only narrows a literal, so it stays
 * allowed.
 */
const CAST =
    ":matches(TSAsExpression:not([typeAnnotation.typeName.name='const']), TSTypeAssertion, TSNonNullExpression)";

/**
 * `no-restricted-syntax` for casts in `.rpc(...)` names and args. Its message
 * names each fix: the right one depends on why the generated type is wrong.
 */
const noRpcCasts = (nullableFix) => ({
    "no-restricted-syntax": [
        "error",
        ...[
            // The RPC name or the whole args object cast
            `${RPC_CALL} > ${CAST}.arguments`,
            // A cast anywhere inside the args; in `x as unknown as T` only
            // the outer cast, so a chain reports once
            `${RPC_CALL} > .arguments ${CAST}:not(${CAST} > .expression)`,
        ].map((selector) => ({
            message: `Don't cast RPC names or args. RPC missing or stale in the types: npm run db:types. Arg has a SQL default: omit it. SQL-nullable arg/column typed non-null: ${nullableFix}.`,
            selector,
        })),
    ],
});

/**
 * DESIGN.md (Accessibility): every focus ring is 3px of the ring colour at
 * half strength, with no offset, as on the Button and Input primitives.
 */
const focusRingRules = [
    // `focus-visible]` too: a ring drawn by a parent, `has-[…:focus-visible]:`
    String.raw`Literal[value=/focus-visible\]?:(ring-(2|offset)|outline-2)/]`,
    String.raw`TemplateElement[value.raw=/focus-visible\]?:(ring-(2|offset)|outline-2)/]`,
].map((selector) => ({
    message:
        "Focus rings follow DESIGN.md: `focus-visible:ring-3 focus-visible:ring-ring/50` (add `ring-inset` where the ring would be clipped), no ring-2, ring-offset or outline-2.",
    selector,
}));

/**
 * DESIGN.md (Accessibility): a control revealed on hover has no hover on a
 * touch screen, so it also shows under `pointer-coarse:`.
 */
const hoverRevealRules = [
    "Literal[value=/^(?!.*pointer-coarse:opacity-100)(?=.*(^| )opacity-0( |$))(?=.*group-hover[^ ]*:opacity-100)/]",
    "TemplateElement[value.raw=/^(?!.*pointer-coarse:opacity-100)(?=.*(^| )opacity-0( |$))(?=.*group-hover[^ ]*:opacity-100)/]",
].map((selector) => ({
    message:
        "A control shown only on `group-hover:` is invisible on touch screens: add `pointer-coarse:opacity-100` (and `pointer-coarse:pointer-events-auto` if it is click-through until hover).",
    selector,
}));

const guestAdapterMessage =
    "A guest adapter works on the browser's own data: it never reaches Supabase.";

/** What `no-restricted-syntax` bans in all of `src` and the MCP worker. */
const sourceSyntaxRules = [
    // Both type the client with src/shared/api/database.ts
    ...noRpcCasts("add it to NullableRpcFields (src/shared/api/database.ts)")[
        "no-restricted-syntax"
    ].slice(1),
    ...focusRingRules,
    ...hoverRevealRules,
    {
        message: DEMO_SEED_ON_DEMAND.message,
        // Not `load-guest-demo-seed`, its loader.
        selector:
            "ImportExpression > Literal.source[value=/[^-]guest-demo-seed$/]",
    },
];

/** The ways to read a source file that the import rule does not see. */
const sourceReadingSyntaxRules = [
    "ImportExpression > Literal.source[value=/^(node:)?fs(.promises)?$/]",
    "CallExpression[callee.property.name='getBuiltinModule']",
    // `import()` and the `query` of `import.meta.glob`
    String.raw`Literal[value=/^[^ ]*\?raw/]`,
].map((selector) => ({ message: sourceReadingMessage, selector }));

const sliceDirectories = (layer) =>
    readdirSync(new URL(`src/${layer}`, import.meta.url), {
        withFileTypes: true,
    })
        .filter((entry) => entry.isDirectory())
        .map((entry) => `${layer}/${entry.name}`);

/**
 * unicorn's recommended set, minus what this repo decided against (TASK-278).
 * A new major adds rules: turn on the ones that catch a mistake, list the rest
 * here under the reason.
 */
const off = (...rules) =>
    Object.fromEntries(rules.map((rule) => [`unicorn/${rule}`, "off"]));
const unicornChoices = {
    // Layout, naming and wording: a style this repo does not use, or leaves to
    // the author. Prettier owns the rest. `prefer-ternary` since 81 also folds
    // a guard clause and the return after it.
    ...off(
        "consistent-boolean-name",
        "consistent-class-member-order",
        "consistent-compound-words",
        "consistent-conditional-object-spread",
        "max-nested-calls",
        "no-asterisk-prefix-in-documentation-comments",
        "no-break-in-nested-loop",
        "no-declarations-before-early-exit",
        "no-duplicate-loops",
        "no-magic-escape-sequences",
        "no-negated-array-predicate",
        "no-return-array-push",
        "no-unnecessary-array-flat-map",
        "no-unnecessary-global-this",
        "no-unnecessary-parameters",
        "no-unreadable-for-of-expression",
        "prefer-add-event-listener-options",
        "prefer-combined-guards",
        "prefer-continue",
        "prefer-early-return",
        "prefer-else-if",
        "prefer-global-number-constants",
        "prefer-hoisting-branch-code",
        "prefer-includes-over-repeated-comparisons",
        "prefer-logical-operator-over-ternary",
        "prefer-minimal-ternary",
        "prefer-options-parameter",
        "prefer-scoped-selector",
        "prefer-simple-condition-first",
        "prefer-smaller-scope",
        "prefer-split-limit",
        "prefer-string-repeat",
        "prefer-ternary",
        "single-line-block-comment-style"
    ),
    // The rewrite changes behaviour: a default parameter does not catch null,
    // `.then(a).catch(b)` also catches what `a` throws, `Number("12px")` is NaN.
    ...off(
        "prefer-default-parameters",
        "prefer-number-coercion",
        "prefer-then-catch"
    ),
    // React effects, module stores and library callbacks that bind `this`
    // (i18next, Tiptap) are written this way on purpose.
    ...off(
        "no-this-outside-of-class",
        "no-top-level-assignment-in-function",
        "prefer-await",
        "prefer-observer-apis"
    ),
    // False alarms here: lookups by id in our own records, stubbed globals in
    // tests and the head script, `process.env` in e2e, a test's http origin.
    ...off(
        "no-computed-property-existence-check",
        "no-global-object-property-assignment",
        "no-optional-chaining-on-undeclared-variable",
        "prefer-https"
    ),
    // perfectionist sorts union members, and the two undo each other's fix.
    ...off("prefer-type-literal-last"),
    // Sorting strings by code unit is what the callers want.
    ...off("require-array-sort-compare"),
    // Newer than the ES2023 target, and Vite adds no polyfills.
    ...off(
        "prefer-iterator-helpers",
        "prefer-iterator-to-array",
        "prefer-promise-with-resolvers",
        "prefer-set-methods"
    ),
    // GitHub's own word, and the usual name for injected dependencies.
    "unicorn/name-replacements": [
        "error",
        { replacements: { deps: false, repo: false } },
    ],
};

/**
 * TASK-275: rules that need types. App code only: each further tsconfig is one
 * more program in memory (tests and e2e double the run's ~2.4 GB), and Edge
 * Functions have no tsconfig.
 */
const typeAwareRules = {
    files: ["src/**/*.{ts,tsx}"],
    ignores: [...TEST_FILES, "src/**/*.test-helper.{ts,tsx}"],
};

export default config(
    {
        ignores: [
            "dist",
            "dist-ssr",
            "node_modules",
            "coverage",
            // wrangler dev / dry-run output
            "**/.wrangler",
            "src/app/routeTree.gen.ts",
            // `npm run db:types` output: kept byte-for-byte as generated so a
            // drift check can diff it against `supabase gen types`
            "src/shared/api/database.types.ts",
            "supabase/functions/_shared/database.types.ts",
            // Upstream shadcn primitives — keep stock formatting
            "src/shared/shadcn/ui/**",
            // Bklit chart primitives, vendored and partly edited here. Not
            // linted, like the shadcn primitives: renaming their props and
            // types to the rules would rewrite the upstream code (TASK-251).
            "src/shared/vendor/**",
        ],
    },
    eslint.configs.recommended,
    ...tseslintConfigs.recommended,
    {
        languageOptions: {
            globals: {
                ...globals.browser,
            },
        },
    },
    perfectionistConfigs["recommended-natural"],
    importXFlatConfigs.recommended,
    importXFlatConfigs.typescript,
    unicorn.configs.recommended,
    {
        rules: {
            // TypeScript already checks member access on a default import
            // (typescript-eslint's advice for import-x); i18next's default
            // instance is meant to be used this way.
            "import-x/no-named-as-default-member": "off",
            // Supabase rows, React state and the DB read null for "no value";
            // undefined would drop a field from a write instead of clearing it.
            "unicorn/no-null": "off",
            ...unicornChoices,
        },
        settings: {
            "import-x/resolver": {
                typescript: {
                    noWarnOnMultipleProjects: true,
                    project: [
                        "./tsconfig.app.json",
                        "./tsconfig.app.test.json",
                        "./tsconfig.node.json",
                        "./tsconfig.mcp.json",
                    ],
                },
            },
        },
    },
    {
        // The plugin's other rules prepare code for the React Compiler, which
        // this app does not use.
        files: ["src/**/*.{ts,tsx}"],
        plugins: { "react-hooks": reactHooks },
        rules: {
            "react-hooks/exhaustive-deps": "error",
            "react-hooks/rules-of-hooks": "error",
        },
    },
    ...tseslintConfigs.recommendedTypeCheckedOnly.map((typeChecked) => ({
        ...typeChecked,
        ...typeAwareRules,
    })),
    {
        ...typeAwareRules,
        languageOptions: {
            parserOptions: {
                projectService: true,
                tsconfigRootDir: import.meta.dirname,
            },
        },
        rules: {
            // `any` comes from libraries (a Supabase function's error, Tiptap
            // attributes, history.state): the other no-unsafe rules catch its use.
            "@typescript-eslint/no-unsafe-assignment": "off",
            // dnd-kit's KeyboardCode is a string enum compared with event.code.
            "@typescript-eslint/no-unsafe-enum-comparison": "off",
            "@typescript-eslint/only-throw-error": [
                "error",
                {
                    // `throw redirect(...)` is TanStack Router's API.
                    allow: [
                        {
                            from: "package",
                            name: "Redirect",
                            package: "@tanstack/router-core",
                        },
                    ],
                    // A rethrow keeps what was caught.
                    allowThrowingUnknown: true,
                },
            ],
            // A guest adapter is async to match its Supabase twin.
            "@typescript-eslint/require-await": "off",
            "@typescript-eslint/switch-exhaustiveness-check": [
                "error",
                { considerDefaultExhaustiveForUnions: true },
            ],
            // unicorn rules that wake up with types. They trust a type where
            // saved or fetched data may not match it; the last is about names.
            ...off(
                "no-unnecessary-boolean-comparison",
                "no-useless-coercion",
                "no-non-function-verb-prefix"
            ),
        },
    },
    {
        files: ["src/**/*.{ts,tsx}"],
        rules: {
            "import-x/no-cycle": "error",
        },
    },
    {
        files: ["src/**/*.{ts,tsx}"],
        ignores: TEST_FILES,
        rules: {
            "import-x/no-restricted-paths": [
                "error",
                { zones: [...featureLayerZones, ...sliceLayerZones] },
            ],
            ...publicApiOnly(),
        },
    },
    {
        files: ["src/shared/**/*.{ts,tsx}"],
        ignores: TEST_FILES,
        rules: publicApiOnly(undefined, [], { paths: [], patterns: [] }),
    },
    ...["features", "entities"].flatMap((layer) =>
        sliceDirectories(layer).map((slice) => ({
            files: [`src/${slice}/**/*.{ts,tsx}`],
            ignores: TEST_FILES,
            rules: publicApiOnly(slice),
        }))
    ),
    ...sliceDirectories("features").map((slice) => ({
        files: [`src/${slice}/index.ts`],
        rules: publicApiOnly(slice, [
            {
                group: ["./ui", "./ui/**"],
                message:
                    "A feature's index.ts carries no React UI: export components from its ui/index.ts.",
            },
            {
                group: ["@/features/*"],
                message:
                    "A feature's index.ts exports its own code: import another feature from its own index.ts.",
            },
        ]),
    })),
    ...sliceDirectories("features").map((slice) => ({
        files: [`src/${slice}/api/guest-*.ts`],
        ignores: TEST_FILES,
        rules: publicApiOnly(slice, [
            {
                group: [
                    "**/shared/api/supabase",
                    "@supabase/*",
                    "**/supabase-*",
                ],
                message: guestAdapterMessage,
            },
        ]),
    })),
    {
        files: SOURCE_READING_BAN_FILES,
        ignores: sourceReadingTests,
        rules: {
            // typescript-eslint's twin of the rule, so it does not replace
            // `publicApiOnly` on the helpers.
            "@typescript-eslint/no-restricted-imports": [
                "error",
                {
                    paths: [
                        "node:fs",
                        "node:fs/promises",
                        "fs",
                        "fs/promises",
                    ].map((name) => ({ message: sourceReadingMessage, name })),
                    patterns: [
                        {
                            message: sourceReadingMessage,
                            regex: String.raw`\?raw$`,
                        },
                    ],
                },
            ],
        },
    },
    {
        files: ["src/routes/**/$*.tsx"],
        rules: {
            // TanStack Router uses $paramName for typed route params
            "unicorn/filename-case": "off",
        },
    },
    {
        files: ["src/shared/lib/utils.ts"],
        rules: {
            // shadcn CLI resolves `cn` from this path (components.json aliases.utils)
            "unicorn/name-replacements": "off",
        },
    },
    {
        files: ["scripts/**/*.mjs"],
        languageOptions: {
            globals: {
                ...globals.node,
            },
        },
        rules: {
            // These are CLI entry points run by npm scripts: exit codes are the API
            "unicorn/no-process-exit": "off",
        },
    },
    {
        files: ["workers/**/*.ts"],
        rules: {
            // Cloudflare Workers call the bindings bag `env`
            "unicorn/name-replacements": "off",
        },
    },
    {
        // TASK-347: a new file has at most MAX_CODE_LINES lines of code; a bigger one
        // has a ceiling that only goes down (config/eslint-max-code-lines.ts)
        files: [
            "src/**/*.{ts,tsx}",
            "workers/**/*.ts",
            "supabase/functions/**/*.ts",
            "scripts/**/*.ts",
        ],
        ignores: ["**/*.{test,spec}.{ts,tsx}"],
        plugins: { local: { rules: { "max-code-lines": maxCodeLines } } },
        rules: {
            "local/max-code-lines": [
                "error",
                { ceilings: fileSizeCeilings, max: MAX_CODE_LINES },
            ],
        },
    },
    {
        // TASK-297: a fixed wait makes a test slow when the page is fast and
        // flaky when it is slow.
        files: ["e2e/**/*.ts"],
        rules: {
            "no-restricted-properties": [
                "error",
                {
                    message:
                        "Wait for a state instead: expect(...) on the element or URL, a request's response(), animationsFinished(), or afterNextPaint() before a check that something did not happen (e2e/helpers/settle.ts).",
                    property: "waitForTimeout",
                },
            ],
        },
    },
    // Every `no-restricted-syntax` config: a later one for the same files
    // replaces the selectors, so each in `src` starts from `sourceSyntaxRules`.
    {
        files: ["src/**/*.{ts,tsx}", "workers/**/*.ts"],
        rules: { "no-restricted-syntax": ["error", ...sourceSyntaxRules] },
    },
    {
        files: ["src/features/*/api/guest-*.ts"],
        ignores: TEST_FILES,
        rules: {
            "no-restricted-syntax": [
                "error",
                ...sourceSyntaxRules,
                {
                    message: guestAdapterMessage,
                    selector:
                        "ImportExpression > Literal.source[value=/supabase/]",
                },
            ],
        },
    },
    {
        files: SOURCE_READING_BAN_FILES,
        ignores: sourceReadingTests,
        rules: {
            "no-restricted-syntax": [
                "error",
                ...sourceSyntaxRules,
                ...sourceReadingSyntaxRules,
            ],
        },
    },
    {
        // Typed with the raw generated file: no override layer here yet
        files: ["supabase/functions/**/*.ts"],
        rules: noRpcCasts(
            "edge functions have no override yet, so add one to supabase/functions/_shared/database-client.ts like NullableRpcFields in src/shared/api/database.ts"
        ),
    },
    eslintConfigPrettier
);
