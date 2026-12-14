import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const dirname = path.dirname(fileURLToPath(import.meta.url));

// Source seam: vitest runs in node without a DOM, so pin what the values'
// load counts. People feed the Assignee and Author values: while they load,
// a person in the URL must read «…», not «Unknown», and when they fail the
// pickers must say so and offer Retry, though Me and Unassigned are there.
describe("useListOptions values' load", () => {
    const source = readFileSync(
        path.join(dirname, "use-list-options.ts"),
        "utf8"
    );
    const load = /const load = resolveQueryLoadView\(\{([^}]*)\}\)/.exec(
        source
    )?.[1];
    const retry = /const retry = useCallback\(\(\) => \{([^}]*)\}/.exec(
        source
    )?.[1];

    it("counts the people queries", () => {
        expect(load).toMatch(/\.\.\.peopleLoads,/);
    });

    it("asks the failed people queries again on Retry", () => {
        expect(retry).toMatch(/if \(membersFailed\) void refetchMembers\(\);/);
        expect(retry).toMatch(/if \(ownerFailed\) void refetchOwner\(\);/);
    });
});
