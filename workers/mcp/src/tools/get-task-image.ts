import { Buffer } from "node:buffer";
import { z } from "zod";

import {
    TASK_MEDIA_BUCKET,
    TASK_MEDIA_MAX_BYTES,
    taskMediaPathFromUrl,
} from "../../../../src/features/tasks/lib/task-media-path.ts";
import {
    defineTool,
    jsonText,
    nonBlank,
    type ToolContext,
    ToolInputError,
    type ToolResult,
} from "../tool-io.ts";

const EXTERNAL_IMAGE_HINT =
    "src is not a PlotOps Task image (get_task lists those with source plotops). PlotOps does not fetch other sites: open an external image's src with your own web tools.";

const IMAGE_NOT_READABLE = "Image not found, or you cannot view its Task";

const IMAGE_TYPES: Record<string, string> = {
    gif: "image/gif",
    jpeg: "image/jpeg",
    jpg: "image/jpeg",
    png: "image/png",
    webp: "image/webp",
};

const GET_TASK_IMAGE_INPUT = z.strictObject({
    src: z.string().describe("The image's src from get_task images"),
});

export const GET_TASK_IMAGE_TOOL = defineTool({
    description:
        "Show an image from a Task's description or comments: pass a src from get_task images with source plotops. Returns the image itself (png, jpeg, gif or webp, up to 5 MB), read with your permissions; PlotOps hands out no image URL. An external image (source external) is not fetched here: open its src with your own web tools.",
    handler: getTaskImage,
    input: GET_TASK_IMAGE_INPUT,
    name: "get_task_image",
    readOnly: true,
});

/**
 * Node's encoder (nodejs_compat): a 5 MB image in about 1 ms, where a
 * String.fromCodePoint + btoa loop takes some 270 ms, far over the Workers
 * Free CPU limit (10 ms).
 */
function base64Of(bytes: Uint8Array): string {
    return Buffer.from(
        bytes.buffer,
        bytes.byteOffset,
        bytes.byteLength
    ).toString("base64");
}

async function getTaskImage(
    arguments_: z.infer<typeof GET_TASK_IMAGE_INPUT>,
    context: ToolContext
): Promise<ToolResult> {
    const src = nonBlank(arguments_.src, "src");
    const path = taskMediaPathFromUrl(src);
    if (path === null) throw new ToolInputError(EXTERNAL_IMAGE_HINT);

    const { data, error } = await context.supabase.storage
        .from(TASK_MEDIA_BUCKET)
        .download(path);
    if (error || !data) throw new Error(IMAGE_NOT_READABLE);
    if (data.size > TASK_MEDIA_MAX_BYTES) {
        throw new Error(
            `Image is ${data.size} bytes, over the ${TASK_MEDIA_MAX_BYTES}-byte cap for Task images`
        );
    }
    const mimeType = imageTypeOf(data.type, path);
    if (!mimeType) {
        throw new Error(
            "Not an image type PlotOps shows (png, jpeg, gif, webp)"
        );
    }
    const bytes = new Uint8Array(await data.arrayBuffer());
    return {
        images: [{ data: base64Of(bytes), mimeType }],
        text: jsonText({ bytes: bytes.length, mime_type: mimeType, src }),
    };
}

function imageTypeOf(storedType: string, path: string): null | string {
    const extension = path.split(".").pop()?.toLowerCase() ?? "";
    const allowed = new Set(Object.values(IMAGE_TYPES));
    if (allowed.has(storedType)) return storedType;
    return IMAGE_TYPES[extension] ?? null;
}
