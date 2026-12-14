import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const dirname = path.dirname(fileURLToPath(import.meta.url));

function readUi(name: string) {
    return readFileSync(path.join(dirname, name), "utf8");
}

describe("Command palette local reset seam", () => {
    it("resets query on close but keeps in-flight create guard", () => {
        const source = readUi("command-palette.tsx");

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
        const source = readUi("command-palette.tsx");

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
        const source = readUi("command-palette.tsx");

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
        const source = readUi("command-palette.tsx");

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
        const source = readUi("command-palette.tsx");

        expect(source).toMatch(/resolveOpenArchiveIntent/);
        expect(source).toMatch(/requestOpenArchiveDialog/);
        expect(source).toMatch(/command:openArchive/);
    });

    it("threads create-task taskType into createTask options", () => {
        const source = readUi("command-palette.tsx");

        expect(source).toMatch(
            /resolveCreateTaskIntent\(routeContext,\s*query,\s*taskType\)/
        );
        expect(source).toMatch(/taskType:\s*intent\.taskType/);
        expect(source).toMatch(/command:createBugWithTitle/);
        expect(source).toMatch(/command:createStoryWithTitle/);
        expect(source).toMatch(/command:createEpicWithTitle/);
    });
});

describe("Command palette Recent seam", () => {
    it("records picks per owner and shows Recent only on an empty query", () => {
        const source = readUi("command-palette.tsx");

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
        const source = readUi("command-palette.tsx");

        expect(source).toMatch(/command:includeArchived/);
        expect(source).toMatch(/setIncludeArchived\(checked === true\)/);
        expect(source).toMatch(
            /resolveCommandPaletteTaskHits\([\s\S]*\{\s*includeArchived\s*\}/
        );
    });
});

describe("Command palette Search Members seam", () => {
    it("queries Team membership and navigates to Team member settings", () => {
        const source = readUi("command-palette.tsx");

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
        const source = readUi("command-palette.tsx");

        expect(source).toMatch(/isCommandPaletteShortcut/);
        expect(source).not.toMatch(/event\.key\.toLowerCase\(\)\s*===\s*"k"/);
    });
});

describe("Command palette jump Parent and blockers seam", () => {
    it("wires resolveJumpTaskIntents to select-task for the focused Task", () => {
        const source = readUi("command-palette.tsx");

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
        const source = readUi("command-palette.tsx");

        expect(source.match(/useProjectTasks\(/g)).toHaveLength(1);
        expect(source).toMatch(
            /useProjectTasks\(\s*projectId \?\? "",\s*isOpen,\s*\{\s*includeArchived:\s*true,?\s*\}\s*\)/
        );
    });

    it("shows loading or a retry instead of no matches before Tasks arrive", () => {
        const source = readUi("command-palette.tsx");

        expect(source).toMatch(/resolveCommandPaletteTasksView/);
        expect(source).toMatch(/command:tasksLoading/);
        expect(source).toMatch(/command:tasksLoadFailed/);
        expect(source).toMatch(/tasksQuery\.refetch\(\)/);
        expect(source).toMatch(
            /tasksView\s*===\s*"loading"\s*\?\s*null\s*:\s*\(\s*<CommandEmpty>/
        );
    });
});
