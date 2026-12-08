import i18next from "i18next";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import boardEn from "@/app/locales/board/en.json";
import boardRu from "@/app/locales/board/ru.json";

const dirname = path.dirname(fileURLToPath(import.meta.url));

function translator(lng: "en" | "ru") {
    const instance = i18next.createInstance();
    void instance.init({
        defaultNS: "board",
        initAsync: false,
        lng,
        resources: { en: { board: boardEn }, ru: { board: boardRu } },
    });
    return (key: string) => instance.t(key);
}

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
        const en = translator("en");
        const ru = translator("ru");

        expect(en("members.roles.admin")).toBe("Admin");
        expect(ru("members.roles.admin")).toBe("Админ");
        expect(ru("members.roles.owner")).toBe("Владелец");
        expect(ru("members.roles.manager")).toBe("Менеджер");
        expect(ru("members.roles.contributor")).toBe("Исполнитель");
        expect(ru("members.roles.viewer")).toBe("Наблюдатель");
    });
});
