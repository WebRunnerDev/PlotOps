import { describe, expect, it } from "vitest";

import { DESTINATIONS } from "../../../src/shared/lib/destinations.ts";
import { GUIDE_TOPICS, guideText } from "./guide.ts";
import { SERVER_INSTRUCTIONS } from "./mcp.ts";
import { ToolInputError } from "./tool-io.ts";
import { callTool, toolListPayload } from "./tools/registry.ts";

const TOPIC_IDS = Object.keys(GUIDE_TOPICS);

const context = {
    clientId: null,
    supabase: {} as never,
    user: { id: "user-1" } as never,
};

describe("get_guide", () => {
    it("without a topic lists every topic with its summary", async () => {
        const { text } = await callTool("get_guide", {}, context);

        for (const [id, topic] of Object.entries(GUIDE_TOPICS)) {
            expect(text).toContain(`- ${id}: ${topic.summary}`);
        }
    });

    it.each(TOPIC_IDS)(
        "with topic %s returns that topic's text",
        async (id) => {
            const { text } = await callTool(
                "get_guide",
                { topic: id },
                context
            );

            expect(text).toBe(
                `# ${id}\n\n${GUIDE_TOPICS[id as keyof typeof GUIDE_TOPICS].text}`
            );
        }
    );

    it.each([
        { case: "an unknown topic", topic: "billing" },
        { case: "an inherited property name", topic: "toString" },
        { case: "a topic that is not a string", topic: 5 },
        { case: "a null topic", topic: null },
        { case: "an empty topic", topic: "" },
    ])("refuses $case and names the topics", ({ topic }) => {
        expect(() => guideText(topic)).toThrow(ToolInputError);
        expect(() => guideText(topic)).toThrow(TOPIC_IDS.join(", "));
    });

    it("is listed as a read-only tool whose topic enum is the guide's topics", () => {
        const tool = toolListPayload().tools.find(
            (item) => item.name === "get_guide"
        );

        expect(tool?.annotations).toEqual({ readOnlyHint: true });
        expect(tool?.inputSchema).toMatchObject({
            properties: { topic: { enum: TOPIC_IDS } },
        });
    });

    it("is named in the server instructions", () => {
        expect(SERVER_INSTRUCTIONS).toMatch(/get_guide/);
    });
});

function escapeRegExp(text: string) {
    return text.replaceAll(/[$()*+.?[\\\]^{|}]/g, String.raw`\$&`);
}

/** `/projects/$projectId/list` → `/projects/<project_id>/list`. */
function placeholderPath(route: string) {
    return route.replaceAll(
        /\$(\w+)Id/g,
        (_match, name: string) => `<${name}_id>`
    );
}

describe("get_guide pages topic", () => {
    it.each(DESTINATIONS.map((destination) => destination))(
        "names the address of the app destination $id",
        (destination) => {
            const { text } = GUIDE_TOPICS.pages;
            // The page's own line, `Name — /path:` or `Name — /path.`: a bare
            // substring would also match a longer path that starts with it.
            expect(text).toMatch(
                new RegExp(
                    `— ${escapeRegExp(placeholderPath(destination.to))}[:.]`
                )
            );
            if ("section" in destination) {
                expect(text).toContain(`?section=${destination.section}`);
            }
        }
    );
});
