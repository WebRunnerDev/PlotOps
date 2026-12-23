import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { initSsgI18n } from "@/app/ssg/i18n";

import { GuestDemoStartFailure } from "./guest-demo-start-failure";

const i18n = initSsgI18n();
const common = i18n.getFixedT("ru", "common");
const auth = i18n.getFixedT("ru", "auth");

function render(failure: "chunk-load-failed" | "failed") {
    return renderToString(createElement(GuestDemoStartFailure, { failure }));
}

describe("GuestDemoStartFailure", () => {
    it("offers a reload when the demo could not be downloaded", () => {
        const html = render("chunk-load-failed");

        expect(html).toContain(common("chunkLoad.reload"));
        expect(html).not.toContain(auth("errors.generic"));
    });

    it("says something went wrong for any other failure", () => {
        const html = render("failed");

        expect(html).toContain(auth("errors.generic"));
        expect(html).not.toContain(common("chunkLoad.reload"));
    });

    it.each(["chunk-load-failed", "failed"] as const)(
        "announces a %s start as an alert",
        (failure) => {
            expect(render(failure)).toContain('role="alert"');
        }
    );
});
