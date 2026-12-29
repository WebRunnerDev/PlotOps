import { describe, expect, it } from "vitest";

import type { WhatsNewChangeKind } from "../model/releases";

import { groupChanges } from "./group-changes";

const change = (kind: WhatsNewChangeKind, en: string) => ({ en, kind, ru: en });

describe("groupChanges", () => {
    it("puts new before improved before fixed and keeps the written order inside a kind", () => {
        const groups = groupChanges([
            change("fixed", "f1"),
            change("new", "n1"),
            change("improved", "i1"),
            change("new", "n2"),
        ]);

        expect(
            groups.map(({ changes, kind }) => [
                kind,
                ...changes.map(({ en }) => en),
            ])
        ).toEqual([
            ["new", "n1", "n2"],
            ["improved", "i1"],
            ["fixed", "f1"],
        ]);
    });

    it("leaves out a kind the release has no changes of", () => {
        expect(
            groupChanges([change("fixed", "f1")]).map(({ kind }) => kind)
        ).toEqual(["fixed"]);
    });
});
