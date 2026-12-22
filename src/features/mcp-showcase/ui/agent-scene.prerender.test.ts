import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { initSsgI18n } from "@/app/ssg/i18n";

import { SCENE_TASK_KEY } from "../lib/agent-scene-steps";
import { AgentScene } from "./agent-scene";

const i18n = initSsgI18n();
const t = i18n.getFixedT("ru", "about");

/**
 * The prerendered About page (scripts/ssg.mjs) shows the scene before any
 * script runs, and a crawler never runs one: it gets the finished story,
 * still, as reduced motion does.
 */
describe("agent scene in the prerender", () => {
    const html = renderToString(createElement(AgentScene));

    it("shows the ask typed out in full", () => {
        expect(html).toContain(`<span>${t("mcp.scene.ask")}</span>`);
    });

    it("shows the agent's reply typed out in full", () => {
        expect(html).toContain(
            `<span>${t("mcp.scene.reply", { key: SCENE_TASK_KEY })}</span>`
        );
    });

    it("shows every chat line and tool result", () => {
        expect(html).not.toMatch(/[\s"]opacity-0[\s"]/);
    });

    it("shows the Task card at rest, not at the start of its entrance", () => {
        expect(html).not.toMatch(/scale\(0\.9\)/);
    });
});
