import eslint from "@eslint/js";
import eslintConfigPrettier from "eslint-config-prettier";
import { flatConfigs as importXFlatConfigs } from "eslint-plugin-import-x";
import { configs as perfectionistConfigs } from "eslint-plugin-perfectionist";
import unicorn from "eslint-plugin-unicorn";
import globals from "globals";
import { config, configs as tseslintConfigs } from "typescript-eslint";

export default config(
    {
        ignores: [
            "dist",
            "node_modules",
            // wrangler dev / dry-run output
            "**/.wrangler",
            "src/app/routeTree.gen.ts",
            // Upstream shadcn primitives — keep stock formatting
            "src/shared/shadcn/ui/**",
            // Bklit chart primitives — keep stock formatting
            "src/components/**",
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
    unicorn.configs["flat/recommended"],
    {
        rules: {
            "unicorn/no-null": "warn",
        },
        settings: {
            "import-x/resolver": {
                typescript: {
                    noWarnOnMultipleProjects: true,
                    project: [
                        "./tsconfig.app.json",
                        "./tsconfig.node.json",
                        "./tsconfig.mcp.json",
                    ],
                },
            },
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
            "unicorn/prevent-abbreviations": "off",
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
            "unicorn/prevent-abbreviations": "off",
        },
    },
    eslintConfigPrettier
);
