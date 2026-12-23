import { describe, expect, it } from "vitest";

import { taskMediaPathFromUrl } from "./task-media-path";

const BASE = "https://example.supabase.co/storage/v1/object";
const PATH = "user-1/task-1/image.png";

describe("taskMediaPathFromUrl", () => {
    it.each([
        ["reference", `${BASE}/authenticated/task-media/${PATH}`],
        ["legacy public", `${BASE}/public/task-media/${PATH}`],
        ["signed", `${BASE}/sign/task-media/${PATH}?token=t1`],
    ])("reads the path from the %s form", (_form, url) => {
        expect(taskMediaPathFromUrl(url)).toBe(PATH);
    });

    it.each([
        ["another bucket", `${BASE}/public/avatars/${PATH}`],
        ["another host", "https://example.com/a.png"],
        ["a blob URL", "blob:https://app/123"],
    ])("ignores %s", (_case, url) => {
        expect(taskMediaPathFromUrl(url)).toBeNull();
    });
});
