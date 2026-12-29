import { z } from "zod";

import { GUIDE_TOPICS, guideText, type GuideTopicId } from "../guide.ts";
import { defineTool } from "../tool-io.ts";

export const GET_GUIDE_TOOL = defineTool({
    description:
        "How PlotOps works and where things are set up in the web app: Roles, Boards and columns, Sprints, GitHub, notifications, pages and settings, and what this MCP server can and cannot do. Without topic: the list of topics. Read it before telling a user how to do something in PlotOps.",
    handler: async (arguments_) => ({ text: guideText(arguments_.topic) }),
    input: z.strictObject({
        topic: z.enum(Object.keys(GUIDE_TOPICS) as GuideTopicId[]).optional(),
    }),
    name: "get_guide",
    readOnly: true,
});
