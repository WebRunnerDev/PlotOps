import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const dirname = path.dirname(fileURLToPath(import.meta.url));

/** The palette and the files it is split into: a rule may sit in any of them. */
const PALETTE_FILES = [
    "command-palette.tsx",
    "command-palette-body.tsx",
    "palette-actions-group.tsx",
    "palette-items.tsx",
    "palette-members-group.tsx",
    "palette-tasks-group.tsx",
    "../model/use-palette-create-task.ts",
    "../model/use-palette-navigation.ts",
    "../model/use-palette-recent.ts",
];

function readPalette() {
    return PALETTE_FILES.map((name) => readUi(name)).join("\n");
}

function readUi(name: string) {
    return readFileSync(path.join(dirname, name), "utf8").replaceAll(
        "\r\n",
        "\n"
    );
}

describe("Command palette local reset seam", () => {
    it("resets query on close but keeps in-flight create guard", () => {
        const source = readPalette();

        expect(source).toMatch(/resetCommandPaletteLocalState/);
        expect(source).toMatch(
            /useEffect\(\(\)\s*=>\s*\{[\s\S]*if\s*\(isOpen\)\s*return/
        );
        expect(source).toMatch(/setQuery\(reset\.query\)/);
        expect(source).not.toMatch(/setIsCreating\(reset\.isCreating\)/);
    });
});

describe("Command palette create-task columnsReady seam", () => {
    it("gates create on columnsReady via resolveCreateTaskColumnGate", () => {
        const source = readPalette();

        expect(source).toMatch(/columnsReady/);
        expect(source).toMatch(/columnsError/);
        expect(source).toMatch(/resolveCreateTaskColumnGate/);
        expect(source).toMatch(/createColumnGate\s*===\s*"loading"/);
        expect(source).toMatch(/createColumnGate\s*===\s*"error"/);
        expect(source).toMatch(/command:columnsLoading/);
        expect(source).toMatch(/command:columnsLoadFailed/);
    });
});

describe("Command palette active sprint create seam", () => {
    it("resolves create Sprint via resolveCreateTaskSprint and blocks pick mode", () => {
        const source = readPalette();

        expect(source).toMatch(/resolveCreateTaskSprint/);
        expect(source).toMatch(/resolveActiveSprintFilterIds/);
        expect(source).toMatch(/createTaskSprint\.mode\s*===\s*"pick"/);
        // Epics never join a Sprint (ADR 0031) — only non-Epic creates use it.
        expect(source).toMatch(
            /sprintId:\s*isEpic\s*\?\s*undefined\s*:\s*createSprintId/
        );
    });
});

describe("Command palette Navigation + typed create seam", () => {
    it("builds Navigation from the Destinations registry in fixed group order", () => {
        const source = readPalette();

        expect(source).toMatch(
            /resolveVisibleDestinations\(destinationContext\)/
        );
        expect(source).toMatch(/matchDestinations/);
        expect(source).toMatch(/getFixedT\("en", "command"\)/);
        expect(source).toMatch(/getFixedT\("ru", "command"\)/);
        expect(source).toMatch(/resolveDestinationAddress/);
        expect(source).toMatch(/formatDestinationPath/);
        expect(source).toMatch(/resolveCommandPaletteGroupOrder\(query\)/);
        expect(source).toMatch(/command:navigation/);
        expect(source).not.toMatch(/resolveNavigateIntent/);
        expect(source).not.toMatch(/command:navigate\./);
        expect(source).not.toMatch(/replace:\s*true/);
    });

    it("keeps Archive as an Action that opens the Archive dialog", () => {
        const source = readPalette();

        expect(source).toMatch(/resolveOpenArchiveIntent/);
        expect(source).toMatch(/requestOpenArchiveDialog/);
        expect(source).toMatch(/command:openArchive/);
    });

    it("threads create-task taskType into createTask options", () => {
        const source = readPalette();

        expect(source).toMatch(
            /resolveCreateTaskIntent\(routeContext,\s*query,\s*taskType\)/
        );
        expect(source).toMatch(/taskType:\s*intent\.taskType/);
        expect(source).toMatch(/createTaskLabelKey\(intent\.taskType\)/);
    });
});

describe("Command palette Recent seam", () => {
    it("records picks per owner and shows Recent only on an empty query", () => {
        const source = readPalette();

        expect(source).toMatch(
            /resolveCommandPaletteRecentOwner\(guest,\s*userId\)/
        );
        expect(source).toMatch(/readCommandPaletteRecent/);
        expect(source).toMatch(/recordCommandPaletteRecent/);
        expect(source).toMatch(/kind:\s*"destination"/);
        expect(source).toMatch(/kind:\s*"task"/);
        expect(source).toMatch(/kind:\s*"project"/);
        expect(source).toMatch(
            /normalizedQuery\.length\s*===\s*0\s*\?\s*resolveCommandPaletteRecent/
        );
        expect(source).toMatch(/!task\.archivedAt/);
        expect(source).toMatch(/command:recent/);
    });

    it("clears Recent on sign out and Leave / Reset demo", () => {
        const source = readFileSync(
            path.join(dirname, "../../../widgets/top-bar/ui/user-menu.tsx"),
            "utf8"
        );

        expect(source.match(/resetCommandPaletteLocalState\(\{/g)).toHaveLength(
            3
        );
        expect(source).toMatch(/recentOwner:\s*\{\s*kind:\s*"guest"\s*\}/);
    });
});

describe("Command palette include-archived search seam", () => {
    it("opts into archived Task search via the toggle, which filters the loaded Tasks", () => {
        const source = readPalette();

        expect(source).toMatch(/command:includeArchived/);
        expect(source).toMatch(/setIncludeArchived\(/);
        expect(source).toMatch(
            /resolveCommandPaletteTaskHits\([\s\S]*\{\s*includeArchived\s*\}/
        );
    });
});

describe("Command palette Search Members seam", () => {
    it("queries Team membership and navigates to Team member settings", () => {
        const source = readPalette();

        expect(source).toMatch(/useTeamMembers/);
        expect(source).toMatch(/useTeamOwnerProfile/);
        expect(source).toMatch(/resolveCommandPaletteMemberHits/);
        expect(source).toMatch(/openMemberSettingsIntent/);
        expect(source).toMatch(/to:\s*"\/teams\/\$teamId\/settings"/);
        expect(source).toMatch(/command:members/);
        expect(source).toMatch(/visibility\.searchMembers/);
    });
});

describe("Command palette keyboard shortcut seam", () => {
    it("opens via layout-independent KeyK helper (Ctrl+K / Ctrl+Л)", () => {
        const source = readPalette();

        expect(source).toMatch(/isCommandPaletteShortcut/);
        expect(source).not.toMatch(/event\.key\.toLowerCase\(\)\s*===\s*"k"/);
    });
});

describe("Command palette jump Parent and blockers seam", () => {
    it("wires resolveJumpTaskIntents to select-task for the focused Task", () => {
        const source = readPalette();

        expect(source).toMatch(/resolveJumpTaskIntents/);
        expect(source).toMatch(/selectedTaskId/);
        expect(source).toMatch(/includeArchived:\s*true/);
        expect(source).toMatch(/hasOpenBlocker/);
        expect(source).toMatch(/command:goToParent/);
        expect(source).toMatch(/command:goToBlockingTask/);
        expect(source).not.toMatch(/createSubtask/);
        expect(source).not.toMatch(/createTaskLink/);
        expect(source).not.toMatch(/addLink/);
    });
});

// The palette is always mounted: it loaded every Project Task twice (active,
// and with archive) on every Project page, opened or not (TASK-200).
describe("Command palette Project Tasks request seam", () => {
    it("requests Project Tasks once, archive included, only while open", () => {
        const source = readPalette();

        expect(source.match(/useProjectTasks\(/g)).toHaveLength(1);
        expect(source).toMatch(
            /useProjectTasks\([^;]*isOpen[^;]*includeArchived:\s*true/
        );
    });

    // Which view shows loading, an error or hits is unit-tested in
    // `resolve-command-palette-tasks-view.test.ts`.
    it("reads the Tasks view from the shared load of the Tasks query", () => {
        const source = readPalette();

        expect(source).toMatch(/resolveCommandPaletteTasksView/);
        expect(source).toMatch(/toQueryLoad\(tasksQuery\)/);
        expect(source).not.toMatch(/hasData:/);
    });

    // A listbox owns only options and groups: a status or alert inside it
    // breaks its structure (axe aria-required-children).
    it("announces Tasks loading and failure outside the listbox", () => {
        const source = readUi("command-palette-body.tsx");
        const listStart = source.indexOf("<CommandList");
        const listEnd = source.indexOf("</CommandList>");
        const groupsStart = source.indexOf("    const groups");
        const groups = source.slice(
            groupsStart,
            source.indexOf("\n    };\n", groupsStart)
        );
        const beforeList = source.slice(0, listStart);

        expect(listStart).toBeGreaterThan(-1);
        expect(groups).toMatch(/command:navigation[\s\S]*command:recent/);
        expect(beforeList).toMatch(/aria-live/);
        for (const inList of [
            source.slice(listStart, listEnd),
            groups,
            ...PALETTE_FILES.filter((name) => name.startsWith("palette-")).map(
                (name) => readUi(name)
            ),
        ]) {
            expect(inList).not.toMatch(/role="(?:status|alert)"/);
            expect(inList).not.toMatch(/aria-live/);
        }
    });
});
