import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import { localeTranslator } from "@/app/locales/test-translator";

const dirname = path.dirname(fileURLToPath(import.meta.url));

function read(name: string) {
    return readFileSync(path.join(dirname, name), "utf8");
}

describe("Team members show Role names, not Role keys", () => {
    const badge = read("role-badge.tsx");
    const invites = read("team-pending-invites.tsx");
    const sources = [
        badge,
        invites,
        read("team-invite-form.tsx"),
        read("team-members-list.tsx"),
    ];

    it("names the Role in the member row's select, badge and invite rows", () => {
        for (const source of sources) {
            // A select option or trigger that prints the raw key (`admin`).
            expect(source).not.toMatch(/>\s*\{item\}\s*</);
            expect(source).not.toMatch(/\?\s*value\s*:\s*null/);
            expect(source).not.toMatch(/\{invite\.role\}/);
            expect(source).not.toMatch(/>\s*\{role\}\s*</);
        }

        expect(invites).toMatch(/\{roleLabel\(invite\.role, t\)\}/);
        expect(badge).toMatch(/roleLabel\(role, t\)/);
    });

    it("finds a pending invite by the Role name the viewer reads", () => {
        const start = invites.indexOf("const pendingInvites = useMemo");
        const filter = invites.slice(start, invites.indexOf("}, [", start));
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
        // Not «Наблюдатель»: that is a Watcher of a Task
        expect(ru("members.roles.viewer")).toBe("Читатель");
    });
});
