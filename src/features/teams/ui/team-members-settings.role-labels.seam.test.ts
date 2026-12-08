import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import { localeTranslator } from "@/app/locales/test-translator";

const dirname = path.dirname(fileURLToPath(import.meta.url));

describe("Team members show Role names, not Role keys", () => {
    const source = readFileSync(
        path.join(dirname, "team-members-settings.tsx"),
        "utf8"
    );

    it("names the Role in the member row's select, badge and invite rows", () => {
        // A select option or trigger that prints the raw key (`admin`).
        expect(source).not.toMatch(/>\s*\{item\}\s*</);
        expect(source).not.toMatch(/\?\s*value\s*:\s*null/);
        expect(source).not.toMatch(/\{invite\.role\}/);
        expect(source).not.toMatch(/>\s*\{role\}\s*</);

        expect(source).toMatch(/\{roleLabel\(invite\.role, t\)\}/);
        const badgeStart = source.indexOf("function RoleBadge");
        const badge = source.slice(
            badgeStart,
            source.indexOf("\n}\n", badgeStart)
        );
        expect(badge).toMatch(/roleLabel\(role, t\)/);
    });

    it("finds a pending invite by the Role name the viewer reads", () => {
        const start = source.indexOf("const pendingInvites = useMemo");
        const filter = source.slice(start, source.indexOf("}, [", start));
        expect(filter).toMatch(/roleLabel\(invite\.role, t\)/);
    });

    it("has a name for every Role in EN and RU", () => {
        const en = localeTranslator("en", "board");
        const ru = localeTranslator("ru", "board");

        expect(en("members.roles.admin")).toBe("Admin");
        expect(ru("members.roles.admin")).toBe("Админ");
        expect(ru("members.roles.owner")).toBe("Владелец");
        expect(ru("members.roles.manager")).toBe("Менеджер");
        // Not «Исполнитель»: that is the Assignee field, and CONTEXT.md
        // lists "Executor" under _Avoid_ for Contributor
        expect(ru("members.roles.contributor")).toBe("Контрибьютор");
        expect(ru("members.roles.viewer")).toBe("Наблюдатель");
    });
});
