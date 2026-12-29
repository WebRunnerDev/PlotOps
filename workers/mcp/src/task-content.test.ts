import { describe, expect, it } from "vitest";

import { scriptedSupabase, TASK_ID } from "./scripted-supabase.test-helper.ts";
import { ToolInputError } from "./tool-io.ts";
import { callTool } from "./tools/registry.ts";

const COMMENT_ID = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const FIELD_ID = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
const STORAGE = "https://db.example.co/storage/v1/object";
const IMAGE_PATH = `user-1/${TASK_ID}/shot.png`;
const IMAGE_SRC = `${STORAGE}/authenticated/task-media/${IMAGE_PATH}`;
const PNG_BYTES = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
/** Base64 of PNG_BYTES, worked out independently of the code under test. */
const PNG_BASE64 = "iVBORw0KGgo=";

type ClipMarker = { length: number; next_offset: number };

type CommentsPage = {
    next_offset: null | number;
    offset: number;
    total: number;
};

type CommentsPayload = CommentsPage & {
    comments: TaskPayload["comments"];
    images: TaskPayload["images"];
    task_id: string;
};

type TaskPayload = {
    clipped_notice?: string;
    comments: {
        body: string;
        body_clipped?: ClipMarker;
        id: string;
    }[];
    comments_page: CommentsPage;
    custom_fields: {
        field_id: string;
        name: string;
        value: null | string;
        value_clipped?: ClipMarker;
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
    field_id: null | string;
    length: number;
    next_offset: null | number;
    offset: number;
    task_id: string;
    text: string;
};

function contextWith(supabase: never) {
    return { clientId: null, supabase, user: { id: "user-1" } as never };
}

function filtersOf(
    fake: ReturnType<typeof scriptedSupabase>,
    table: string
): unknown[][] {
    return fake.queries.find((query) => query.table === table)?.filters ?? [];
}

async function getTask(tables: Record<string, unknown[]>) {
    const { payload } = await getTaskWith(tables);
    return payload;
}

/**
 * Calls get_task and asserts the reads every get_task test relies on: the
 * Task, its comments and its Custom field values, each by TASK_ID.
 */
async function getTaskWith(
    tables: Record<string, unknown[]>,
    counts?: Record<string, number>
) {
    const fake = scriptedSupabase(tables, { counts });
    const result = await callTool(
        "get_task",
        { task_id: TASK_ID },
        contextWith(fake.supabase)
    );
    expect(filtersOf(fake, "tasks")).toContainEqual(["eq", "id", TASK_ID]);
    for (const table of ["task_comments", "task_custom_field_values"]) {
        expect(filtersOf(fake, table)).toContainEqual([
            "eq",
            "task_id",
            TASK_ID,
        ]);
    }
    return { fake, payload: payloadOf<TaskPayload>(result) };
}

/** Calls list_comments and asserts it read the comments of TASK_ID. */
async function listComments(
    offset: number,
    tables: Record<string, unknown[]>,
    counts?: Record<string, number>
) {
    const fake = scriptedSupabase(tables, { counts });
    const result = await callTool(
        "list_comments",
        { offset, task_id: TASK_ID },
        contextWith(fake.supabase)
    );
    expect(filtersOf(fake, "task_comments")).toContainEqual([
        "eq",
        "task_id",
        TASK_ID,
    ]);
    return { fake, payload: payloadOf<CommentsPayload>(result) };
}

/** `count` comments of `length` characters, newest first as the read orders them. */
function longComments(count: number, length = 32_768) {
    return Array.from({ length: count }, (_, index) => ({
        body: paragraphs(length),
        id: `comment-${index}`,
    }));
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

/** Every page of one text get_task_text reads (`comment_id` / `field_id`). */
async function readAll(
    tables: Record<string, unknown[]>,
    which: { comment_id?: string; field_id?: string } = {}
): Promise<string> {
    let text = "";
    let offset: null | number = 0;
    let pages = 0;
    while (offset !== null) {
        const result = await callTool(
            "get_task_text",
            { ...which, offset, task_id: TASK_ID },
            contextWith(scriptedSupabase(tables).supabase)
        );
        const page = payloadOf<TextPayload>(result);
        text += page.text;
        offset = page.next_offset;
        pages += 1;
        if (pages > 50) throw new Error("get_task_text never ended");
    }
    return text;
}

function withFieldValue(value: string) {
    return {
        custom_field_definitions: [
            {
                applies_to: ["task"],
                id: FIELD_ID,
                name: "Notes",
                position: 0,
            },
        ],
        task_custom_field_values: [{ field_id: FIELD_ID, value }],
        tasks: [
            {
                description: "<p>d</p>",
                id: TASK_ID,
                project_id: "project-1",
                task_type: "task",
            },
        ],
    };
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
        expect(payload.clipped_notice).toBeUndefined();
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

    it("lists an image whose src and alt are not quoted", async () => {
        const payload = await getTask({
            tasks: [
                {
                    description: `<p>Bug:</p><img src=${IMAGE_SRC} alt=Dialog>`,
                    id: TASK_ID,
                },
            ],
        });
        expect(payload.images).toEqual([
            {
                alt: "Dialog",
                comment_id: null,
                source: "plotops",
                src: IMAGE_SRC,
            },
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
        expect(payload.clipped_notice).toContain("get_task_text");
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

describe("get_task comments", () => {
    it("reads the newest 20 comments of the Task", async () => {
        const { fake } = await getTaskWith({
            task_comments: longComments(20, 10),
            tasks: [{ description: "<p>d</p>", id: TASK_ID }],
        });
        expect(filtersOf(fake, "task_comments")).toEqual([
            ["eq", "task_id", TASK_ID],
            ["order", "created_at", { ascending: false }],
            ["range", 0, 19],
        ]);
    });

    it("gives the comment total and where the next older page starts", async () => {
        const { payload } = await getTaskWith(
            {
                task_comments: longComments(20, 10),
                tasks: [{ description: "<p>d</p>", id: TASK_ID }],
            },
            { task_comments: 1500 }
        );
        expect(payload.comments_page).toEqual({
            next_offset: 20,
            offset: 0,
            total: 1500,
        });
    });

    it("gives no next page when every comment is shown", async () => {
        const { payload } = await getTaskWith({
            task_comments: longComments(3, 10),
            tasks: [{ description: "<p>d</p>", id: TASK_ID }],
        });
        expect(payload.comments_page).toEqual({
            next_offset: null,
            offset: 0,
            total: 3,
        });
    });

    it("spends the comment text budget on the newest comments first", async () => {
        const { fake, payload } = await getTaskWith({
            task_comments: longComments(20),
            tasks: [{ description: paragraphs(131_072), id: TASK_ID }],
        });
        const bodies = payload.comments.reduce(
            (sum, comment) => sum + comment.body.length,
            0
        );
        expect(payload.task.description.length + bodies).toBeLessThanOrEqual(
            32_000
        );
        expect(filtersOf(fake, "task_comments")).toContainEqual([
            "order",
            "created_at",
            { ascending: false },
        ]);
        expect(payload.comments[0]!.body.length).toBeGreaterThan(3900);
        expect(payload.comments.at(-1)).toEqual({
            body: "",
            body_clipped: { length: 32_768, next_offset: 0 },
            id: "comment-19",
        });
    });
    it("gives an empty preview when the budget left would end it inside a tag", async () => {
        const { payload } = await getTaskWith({
            task_comments: [
                ...[4000, 4000, 4000, 3988].map((length, index) => ({
                    body: paragraphs(length),
                    id: `comment-${index}`,
                })),
                { body: '<p class="x">hello world</p>', id: COMMENT_ID },
            ],
            tasks: [{ description: "<p>d</p>", id: TASK_ID }],
        });
        expect(payload.comments.at(-1)).toEqual({
            body: "",
            body_clipped: { length: 28, next_offset: 0 },
            id: COMMENT_ID,
        });
    });
});

describe("a Task echoed after a write", () => {
    const BOARD_ID = "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee";

    it.each([
        ["create_task", { board_id: BOARD_ID, title: "New" }],
        ["update_task", { task_id: TASK_ID, title: "New" }],
        ["restore_task", { task_id: TASK_ID }],
    ])("%s clips a long description as get_task does", async (tool, args) => {
        const description = paragraphs(131_072);
        const fake = scriptedSupabase({
            board_columns: [{ id: "todo" }],
            tasks: [
                {
                    archived_at: "2026-12-01T00:00:00Z",
                    board_id: BOARD_ID,
                    description,
                    id: TASK_ID,
                    status: "todo",
                },
            ],
        });
        const result = await callTool(tool, args, contextWith(fake.supabase));
        const { task } = payloadOf<Pick<TaskPayload, "task">>(result);
        const echoRead = fake.queries.at(-1);
        expect(echoRead?.table).toBe("tasks");
        expect(echoRead?.filters).toContainEqual(["eq", "id", TASK_ID]);
        expect(task.description.length).toBeLessThanOrEqual(16_000);
        expect(description.startsWith(task.description)).toBe(true);
        expect(task.description_clipped).toEqual({
            length: 131_072,
            next_offset: task.description.length,
        });
    });
});

describe("get_task Custom fields", () => {
    it("clips a long value and says where the rest starts", async () => {
        const value = "note ".repeat(1700);
        const payload = await getTask(withFieldValue(value));
        const [field] = payload.custom_fields;
        expect(field!.value!.length).toBeGreaterThan(400);
        expect(field!.value!.length).toBeLessThanOrEqual(500);
        expect(value.startsWith(field!.value!)).toBe(true);
        expect(field!.value_clipped).toEqual({
            length: 8500,
            next_offset: field!.value!.length,
        });
        expect(payload.clipped_notice).toContain("field_id");
    });

    it("leaves a short value whole", async () => {
        const payload = await getTask(withFieldValue("Short note"));
        expect(payload.custom_fields).toEqual([
            { field_id: FIELD_ID, name: "Notes", value: "Short note" },
        ]);
    });
});

describe("list_comments", () => {
    it("reads the 20 comments from the offset get_task gave, newest first", async () => {
        const { fake } = await listComments(20, {
            task_comments: [{ body: "<p>older</p>", id: COMMENT_ID }],
        });
        expect(filtersOf(fake, "task_comments")).toEqual([
            ["eq", "task_id", TASK_ID],
            ["order", "created_at", { ascending: false }],
            ["range", 20, 39],
        ]);
    });

    it("gives the total and the next offset past 1000 comments", async () => {
        const comments = Array.from({ length: 20 }, (_, index) => ({
            body: "<p>c</p>",
            id: `comment-${index}`,
        }));
        const { payload } = await listComments(
            1000,
            { task_comments: comments },
            { task_comments: 1500 }
        );
        expect(payload).toMatchObject({
            next_offset: 1020,
            offset: 1000,
            task_id: TASK_ID,
            total: 1500,
        });
        expect(payload.comments).toHaveLength(20);
    });

    it("ends with next_offset null on the oldest page", async () => {
        const { payload } = await listComments(
            40,
            { task_comments: [{ body: "<p>first</p>", id: COMMENT_ID }] },
            { task_comments: 41 }
        );
        expect(payload.next_offset).toBeNull();
    });

    it("clips a long comment as get_task does", async () => {
        const body = paragraphs(32_768);
        const { payload } = await listComments(20, {
            task_comments: [{ body, id: COMMENT_ID }],
        });
        const [comment] = payload.comments;
        expect(body.startsWith(comment!.body)).toBe(true);
        expect(comment!.body_clipped).toEqual({
            length: 32_768,
            next_offset: comment!.body.length,
        });
    });

    it("lists the images of the comments on its page", async () => {
        const { payload } = await listComments(20, {
            task_comments: [
                { body: `<img src="${IMAGE_SRC}">`, id: COMMENT_ID },
            ],
        });
        expect(payload.images).toEqual([
            {
                alt: null,
                comment_id: COMMENT_ID,
                source: "plotops",
                src: IMAGE_SRC,
            },
        ]);
    });

    it("refuses a negative offset", async () => {
        const fake = scriptedSupabase({});
        await expect(
            callTool(
                "list_comments",
                { offset: -1, task_id: TASK_ID },
                contextWith(fake.supabase)
            )
        ).rejects.toThrow("offset must be a whole number");
    });
});

describe("get_task_text", () => {
    it("reads a clipped description in pages that join into the whole text", async () => {
        const description = `${paragraphs(70_000)}<img src="${IMAGE_SRC}">&amp;${"é".repeat(9000)}😀${paragraphs(52_000)}`;
        const tables = { tasks: [{ description, id: TASK_ID }] };
        expect(await readAll(tables)).toBe(description);
    });

    it("reads on through a tag longer than a page", async () => {
        const description = `<p>a</p><img src="data:image/png;base64,${"A".repeat(40_000)}">${paragraphs(20_000)}`;
        const tables = { tasks: [{ description, id: TASK_ID }] };
        expect(await readAll(tables)).toBe(description);
    });

    it("reads a long comment in pages that join into the whole body", async () => {
        const body = paragraphs(32_768, "comment");
        const tables = {
            task_comments: [{ body, id: COMMENT_ID, task_id: TASK_ID }],
        };
        expect(await readAll(tables, { comment_id: COMMENT_ID })).toBe(body);
    });

    it("reads on from the next_offset get_task gave", async () => {
        const description = paragraphs(40_000);
        const tables = { tasks: [{ description, id: TASK_ID }] };
        const preview = await getTask(tables);
        const offset = preview.task.description_clipped!.next_offset;
        const fake = scriptedSupabase(tables);
        const result = await callTool(
            "get_task_text",
            { offset, task_id: TASK_ID },
            contextWith(fake.supabase)
        );
        const page = payloadOf<TextPayload>(result);
        expect(page.offset).toBe(offset);
        expect(page.text).not.toBe("");
        expect(page.text).toBe(description.slice(offset, page.next_offset!));
        expect(page.length).toBe(40_000);
        expect(filtersOf(fake, "tasks")).toContainEqual(["eq", "id", TASK_ID]);
    });

    it("returns a long Custom field value whole", async () => {
        const value = "é<b>".repeat(2048); // 8192, the longest value
        const tables = {
            task_custom_field_values: [{ field_id: FIELD_ID, value }],
        };
        expect(await readAll(tables, { field_id: FIELD_ID })).toBe(value);
    });

    it("reads a Custom field value only of the Task it names", async () => {
        const fake = scriptedSupabase({
            task_custom_field_values: [{ field_id: FIELD_ID, value: "v" }],
        });
        await callTool(
            "get_task_text",
            { field_id: FIELD_ID, task_id: TASK_ID },
            contextWith(fake.supabase)
        );
        expect(filtersOf(fake, "task_custom_field_values")).toEqual(
            expect.arrayContaining([
                ["eq", "task_id", TASK_ID],
                ["eq", "field_id", FIELD_ID],
            ])
        );
    });

    it("says so when the Custom field has no value on the Task", async () => {
        const fake = scriptedSupabase({ task_custom_field_values: [] });
        await expect(
            callTool(
                "get_task_text",
                { field_id: FIELD_ID, task_id: TASK_ID },
                contextWith(fake.supabase)
            )
        ).rejects.toThrow("Custom field has no value on this Task");
    });

    it("refuses comment_id and field_id together", async () => {
        const fake = scriptedSupabase({});
        await expect(
            callTool(
                "get_task_text",
                {
                    comment_id: COMMENT_ID,
                    field_id: FIELD_ID,
                    task_id: TASK_ID,
                },
                contextWith(fake.supabase)
            )
        ).rejects.toThrow("comment_id or field_id, not both");
    });

    it("reads a comment only of the Task it names", async () => {
        const fake = scriptedSupabase({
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
        const fake = scriptedSupabase({
            tasks: [{ description: "<p>short</p>", id: TASK_ID }],
        });
        const result = await callTool(
            "get_task_text",
            { task_id: TASK_ID },
            contextWith(fake.supabase)
        );
        expect(payloadOf<TextPayload>(result)).toEqual({
            comment_id: null,
            field_id: null,
            length: 12,
            next_offset: null,
            offset: 0,
            task_id: TASK_ID,
            text: "<p>short</p>",
        });
    });

    it("says so when the comment is not on the Task", async () => {
        const fake = scriptedSupabase({ task_comments: [] });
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
        const fake = scriptedSupabase(
            {},
            {
                objects: {
                    [IMAGE_PATH]: new Blob([PNG_BYTES], { type: "image/png" }),
                },
            }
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
        const fake = scriptedSupabase(
            {},
            { objects: { [path]: new Blob([PNG_BYTES]) } }
        );
        const result = await callTool(
            "get_task_image",
            { src: `${STORAGE}/authenticated/task-media/${path}` },
            contextWith(fake.supabase)
        );
        expect(result.images?.[0]?.mimeType).toBe("image/jpeg");
    });

    it("refuses a URL outside PlotOps Task images without fetching it", async () => {
        const fake = scriptedSupabase({});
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
        const fake = scriptedSupabase({});
        await expect(
            callTool(
                "get_task_image",
                { src: IMAGE_SRC },
                contextWith(fake.supabase)
            )
        ).rejects.toThrow("Image not found, or you cannot view its Task");
    });
});
