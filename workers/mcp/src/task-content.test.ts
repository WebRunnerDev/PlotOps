import { describe, expect, it } from "vitest";

import { ToolInputError } from "./tool-io.ts";
import { callTool } from "./tools.ts";

const TASK_ID = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const COMMENT_ID = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const STORAGE = "https://db.example.co/storage/v1/object";
const IMAGE_PATH = `user-1/${TASK_ID}/shot.png`;
const IMAGE_SRC = `${STORAGE}/authenticated/task-media/${IMAGE_PATH}`;
const PNG_BYTES = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
/** Base64 of PNG_BYTES, worked out independently of the code under test. */
const PNG_BASE64 = "iVBORw0KGgo=";

type ClipMarker = { length: number; next_offset: number };

type Filter = [string, ...unknown[]];

type TaskPayload = {
    clipped_text?: string;
    comments: {
        body: string;
        body_clipped?: ClipMarker;
        id: string;
    }[];
    images: {
        alt: null | string;
        comment_id: null | string;
        source: string;
        src: string;
    }[];
    task: { description: string; description_clipped?: ClipMarker };
};

type TextPayload = {
    comment_id: null | string;
    length: number;
    next_offset: null | number;
    offset: number;
    task_id: string;
    text: string;
};

function contextWith(supabase: never) {
    return { clientId: null, supabase, user: { id: "user-1" } as never };
}

/**
 * Rows by table for every select (filters are recorded, not applied) and
 * `task-media` objects by path for Storage downloads.
 */
function fakeSupabase(
    tables: Record<string, unknown[]>,
    objects: Record<string, Blob> = {}
) {
    const queries: { filters: Filter[]; table: string }[] = [];
    const downloads: { bucket: string; path: string }[] = [];

    const supabase = {
        from: (table: string) => ({
            select: () => {
                const filters: Filter[] = [];
                queries.push({ filters, table });
                const data = tables[table] ?? [];
                const query: object = Object.assign(
                    Promise.resolve({ data, error: null }),
                    Object.fromEntries(
                        ["eq", "in", "is", "limit", "or", "order"].map(
                            (method) => [
                                method,
                                (...args: unknown[]) => {
                                    filters.push([method, ...args]);
                                    return query;
                                },
                            ]
                        )
                    )
                );
                return query;
            },
        }),
        storage: {
            from: (bucket: string) => ({
                download: (path: string) => {
                    downloads.push({ bucket, path });
                    const blob = bucket === "task-media" && objects[path];
                    return Promise.resolve(
                        blob
                            ? { data: blob, error: null }
                            : {
                                  data: null,
                                  error: { message: "Object not found" },
                              }
                    );
                },
            }),
        },
    };
    return { downloads, queries, supabase: supabase as never };
}

function filtersOf(
    fake: ReturnType<typeof fakeSupabase>,
    table: string
): Filter[] {
    return fake.queries.find((query) => query.table === table)?.filters ?? [];
}

async function getTask(tables: Record<string, unknown[]>) {
    const fake = fakeSupabase(tables);
    const result = await callTool(
        "get_task",
        { task_id: TASK_ID },
        contextWith(fake.supabase)
    );
    return payloadOf<TaskPayload>(result);
}

/** HTML of exactly `length` characters made of whole paragraphs. */
function paragraphs(length: number, word = "text"): string {
    const unit = `<p>${word}</p>`;
    const whole = unit.repeat(Math.ceil(length / unit.length));
    return whole.slice(0, length);
}

function payloadOf<T>(result: { text: string }): T {
    return JSON.parse(result.text) as T;
}

async function readAll(
    tables: Record<string, unknown[]>,
    commentId?: string
): Promise<string> {
    let text = "";
    let offset: null | number = 0;
    let pages = 0;
    while (offset !== null) {
        const result = await callTool(
            "get_task_text",
            { comment_id: commentId, offset, task_id: TASK_ID },
            contextWith(fakeSupabase(tables).supabase)
        );
        const page = payloadOf<TextPayload>(result);
        text += page.text;
        offset = page.next_offset;
        pages += 1;
        if (pages > 50) throw new Error("get_task_text never ended");
    }
    return text;
}

describe("get_task rich content", () => {
    it.each([
        [
            "table",
            "<table><tbody><tr><th><p>Env</p></th><td><p>prod</p></td></tr></tbody></table>",
        ],
        [
            "code block",
            '<pre><code class="language-ts">const a = 1 &lt; 2;\n</code></pre>',
        ],
        [
            "mention",
            '<p><span data-type="mention" data-id="u-1" data-label="Ann">@Ann</span></p>',
        ],
        [
            "task mention",
            '<p><span data-type="taskMention" data-id="t-1" data-label="WEB-2">#WEB-2</span></p>',
        ],
        [
            "checklist",
            '<ul data-type="taskList"><li data-type="taskItem" data-checked="true"><p>done</p></li></ul>',
        ],
    ])("returns a %s in the description as stored", async (_kind, html) => {
        const payload = await getTask({
            tasks: [{ description: html, id: TASK_ID }],
        });
        expect(payload.task.description).toBe(html);
        expect(payload.task.description_clipped).toBeUndefined();
        expect(payload.clipped_text).toBeUndefined();
    });

    it("lists a Task image in the description as one get_task_image reads", async () => {
        const payload = await getTask({
            tasks: [
                {
                    description: `<p>Bug:</p><img class="rich-text-image" src="${IMAGE_SRC}" alt="Error dialog" width="320">`,
                    id: TASK_ID,
                },
            ],
        });
        expect(payload.images).toEqual([
            {
                alt: "Error dialog",
                comment_id: null,
                source: "plotops",
                src: IMAGE_SRC,
            },
        ]);
    });

    it("lists a Task image in a comment with that comment's id", async () => {
        const legacy = `${STORAGE}/public/task-media/${IMAGE_PATH}`;
        const payload = await getTask({
            task_comments: [
                { body: `<p>See</p><img src="${legacy}">`, id: COMMENT_ID },
            ],
            tasks: [{ description: "<p>No images</p>", id: TASK_ID }],
        });
        expect(payload.images).toEqual([
            {
                alt: null,
                comment_id: COMMENT_ID,
                source: "plotops",
                src: legacy,
            },
        ]);
    });

    it("marks an image from another site as external", async () => {
        const src = "https://example.com/chart.png?a=1&b=2";
        const payload = await getTask({
            tasks: [
                {
                    description:
                        '<img src="https://example.com/chart.png?a=1&amp;b=2">',
                    id: TASK_ID,
                },
            ],
        });
        expect(payload.images).toEqual([
            { alt: null, comment_id: null, source: "external", src },
        ]);
    });

    it("lists an image that sits past the clipped part of the description", async () => {
        const payload = await getTask({
            tasks: [
                {
                    description: `${paragraphs(40_000)}<img src="${IMAGE_SRC}">`,
                    id: TASK_ID,
                },
            ],
        });
        expect(payload.task.description).not.toContain("<img");
        expect(payload.images.map((image) => image.src)).toEqual([IMAGE_SRC]);
    });

    it("clips a description at the limit and says where the rest starts", async () => {
        const description = paragraphs(131_072);
        const payload = await getTask({
            tasks: [{ description, id: TASK_ID }],
        });
        const page = payload.task.description;
        expect(page.length).toBeGreaterThan(15_000);
        expect(page.length).toBeLessThanOrEqual(16_000);
        expect(description.startsWith(page)).toBe(true);
        expect(payload.task.description_clipped).toEqual({
            length: 131_072,
            next_offset: page.length,
        });
        expect(payload.clipped_text).toContain("get_task_text");
    });

    it("clips a long comment and leaves a short one whole", async () => {
        const long = paragraphs(32_768, "long");
        const payload = await getTask({
            task_comments: [
                { body: long, id: COMMENT_ID },
                { body: "<p>short</p>", id: "short" },
            ],
            tasks: [{ description: "<p>d</p>", id: TASK_ID }],
        });
        const [clipped, whole] = payload.comments;
        expect(long.startsWith(clipped!.body)).toBe(true);
        expect(clipped!.body_clipped).toEqual({
            length: 32_768,
            next_offset: clipped!.body.length,
        });
        expect(whole).toEqual({ body: "<p>short</p>", id: "short" });
    });

    it("keeps description and comment text within 32 000 characters however many long comments there are", async () => {
        const comments = Array.from({ length: 30 }, (_, index) => ({
            body: paragraphs(32_768),
            id: `comment-${index}`,
        }));
        const fake = fakeSupabase({
            task_comments: comments,
            tasks: [{ description: paragraphs(131_072), id: TASK_ID }],
        });
        const result = await callTool(
            "get_task",
            { task_id: TASK_ID },
            contextWith(fake.supabase)
        );
        const payload = payloadOf<TaskPayload>(result);
        const bodies = payload.comments.reduce(
            (sum, comment) => sum + comment.body.length,
            0
        );
        expect(payload.comments).toHaveLength(30);
        expect(payload.task.description.length + bodies).toBeLessThanOrEqual(
            32_000
        );
        expect(payload.comments.at(-1)).toEqual({
            body: "",
            body_clipped: { length: 32_768, next_offset: 0 },
            id: "comment-29",
        });
    });

    it.each([
        [
            "a tag",
            15_950,
            `<img src="${STORAGE}/authenticated/task-media/${"a".repeat(200)}.png">`,
        ],
        ["an entity", 15_998, "&amp;"],
        ["an emoji", 15_999, "😀"],
    ])("never ends a clipped page inside %s", async (_case, before, split) => {
        const description = `${"x".repeat(before)}${split}${paragraphs(20_000)}`;
        const payload = await getTask({
            tasks: [{ description, id: TASK_ID }],
        });
        expect(payload.task.description).toBe("x".repeat(before));
    });
});

describe("get_task_text", () => {
    it("reads a clipped description in pages that join into the whole text", async () => {
        const description = `${paragraphs(70_000)}<img src="${IMAGE_SRC}">&amp;${"é".repeat(9000)}😀${paragraphs(52_000)}`;
        const tables = { tasks: [{ description, id: TASK_ID }] };
        expect(await readAll(tables)).toBe(description);
    });

    it("reads a long comment in pages that join into the whole body", async () => {
        const body = paragraphs(32_768, "comment");
        const tables = {
            task_comments: [{ body, id: COMMENT_ID, task_id: TASK_ID }],
        };
        expect(await readAll(tables, COMMENT_ID)).toBe(body);
    });

    it("starts at the offset get_task gave", async () => {
        const description = paragraphs(40_000);
        const fake = fakeSupabase({ tasks: [{ description, id: TASK_ID }] });
        const result = await callTool(
            "get_task_text",
            { offset: 16_000, task_id: TASK_ID },
            contextWith(fake.supabase)
        );
        const page = payloadOf<TextPayload>(result);
        expect(page.offset).toBe(16_000);
        expect(description.slice(16_000).startsWith(page.text)).toBe(true);
        expect(page.length).toBe(40_000);
        expect(filtersOf(fake, "tasks")).toContainEqual(["eq", "id", TASK_ID]);
    });

    it("reads a comment only of the Task it names", async () => {
        const fake = fakeSupabase({
            task_comments: [{ body: "<p>hi</p>", id: COMMENT_ID }],
        });
        await callTool(
            "get_task_text",
            { comment_id: COMMENT_ID, task_id: TASK_ID },
            contextWith(fake.supabase)
        );
        expect(filtersOf(fake, "task_comments")).toEqual(
            expect.arrayContaining([
                ["eq", "id", COMMENT_ID],
                ["eq", "task_id", TASK_ID],
            ])
        );
    });

    it("ends with next_offset null on the last page", async () => {
        const fake = fakeSupabase({
            tasks: [{ description: "<p>short</p>", id: TASK_ID }],
        });
        const result = await callTool(
            "get_task_text",
            { task_id: TASK_ID },
            contextWith(fake.supabase)
        );
        expect(payloadOf<TextPayload>(result)).toEqual({
            comment_id: null,
            length: 12,
            next_offset: null,
            offset: 0,
            task_id: TASK_ID,
            text: "<p>short</p>",
        });
    });

    it("says so when the comment is not on the Task", async () => {
        const fake = fakeSupabase({ task_comments: [] });
        await expect(
            callTool(
                "get_task_text",
                { comment_id: COMMENT_ID, task_id: TASK_ID },
                contextWith(fake.supabase)
            )
        ).rejects.toThrow("Comment not found on this Task");
    });
});

describe("get_task_image", () => {
    it("returns a Task image as an image the client shows", async () => {
        const fake = fakeSupabase(
            {},
            { [IMAGE_PATH]: new Blob([PNG_BYTES], { type: "image/png" }) }
        );
        const result = await callTool(
            "get_task_image",
            { src: IMAGE_SRC },
            contextWith(fake.supabase)
        );
        expect(result.images).toEqual([
            { data: PNG_BASE64, mimeType: "image/png" },
        ]);
        expect(fake.downloads).toEqual([
            { bucket: "task-media", path: IMAGE_PATH },
        ]);
    });

    it("reads the type from the file name when Storage gives none", async () => {
        const path = `user-1/${TASK_ID}/photo.jpg`;
        const fake = fakeSupabase({}, { [path]: new Blob([PNG_BYTES]) });
        const result = await callTool(
            "get_task_image",
            { src: `${STORAGE}/authenticated/task-media/${path}` },
            contextWith(fake.supabase)
        );
        expect(result.images?.[0]?.mimeType).toBe("image/jpeg");
    });

    it("refuses a URL outside PlotOps Task images without fetching it", async () => {
        const fake = fakeSupabase({});
        await expect(
            callTool(
                "get_task_image",
                { src: "https://example.com/chart.png" },
                contextWith(fake.supabase)
            )
        ).rejects.toBeInstanceOf(ToolInputError);
        expect(fake.downloads).toEqual([]);
    });

    it("says the image is missing or hidden when Storage refuses it", async () => {
        const fake = fakeSupabase({});
        await expect(
            callTool(
                "get_task_image",
                { src: IMAGE_SRC },
                contextWith(fake.supabase)
            )
        ).rejects.toThrow("Image not found, or you cannot view its Task");
    });
});
