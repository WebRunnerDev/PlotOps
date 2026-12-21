import { TASK_MEDIA_BUCKET } from "@/features/tasks/lib/task-media-path";
import { getSessionUser } from "@/shared/api/session-user";
import { supabase } from "@/shared/api/supabase";
import { isImageFile } from "@/shared/ui/rich-text-editor/image-file";

import { signTaskMediaPath, taskMediaReferenceUrl } from "./task-media-url";

export const TASK_MEDIA_MAX_BYTES = 5 * 1024 * 1024;

export class TaskMediaUploadError extends Error {
    constructor(message: string) {
        super(message);
        this.name = "TaskMediaUploadError";
    }
}

export async function uploadTaskMedia(
    file: File,
    taskId: string
): Promise<string> {
    if (!isImageFile(file)) {
        throw new TaskMediaUploadError("unsupportedType");
    }

    if (file.size > TASK_MEDIA_MAX_BYTES) {
        throw new TaskMediaUploadError("tooLarge");
    }

    const user = await getSessionUser();

    if (!user) {
        throw new TaskMediaUploadError("unauthenticated");
    }

    const contentType = contentTypeForFile(file);
    const path = `${user.id}/${taskId}/${crypto.randomUUID()}.${extensionForFile(file)}`;

    const { error: uploadError } = await supabase.storage
        .from(TASK_MEDIA_BUCKET)
        .upload(path, file, {
            cacheControl: "3600",
            contentType,
            upsert: false,
        });

    if (uploadError) {
        throw new TaskMediaUploadError(uploadError.message);
    }

    // Warm the signed-URL cache so the image shows without a second wait.
    await signTaskMediaPath(path).catch(() => {});

    return taskMediaReferenceUrl(path);
}

function contentTypeForFile(file: File): string {
    if (file.type && file.type.startsWith("image/")) {
        return file.type === "image/jpg" ? "image/jpeg" : file.type;
    }

    switch (extensionForFile(file)) {
        case "gif": {
            return "image/gif";
        }
        case "jpeg":
        case "jpg": {
            return "image/jpeg";
        }
        case "webp": {
            return "image/webp";
        }
        default: {
            return "image/png";
        }
    }
}

function extensionForFile(file: File): string {
    const fromName = file.name.split(".").pop()?.toLowerCase();
    if (fromName && /^[a-z0-9]{1,5}$/.test(fromName)) {
        return fromName === "jpeg" ? "jpg" : fromName;
    }

    switch (file.type) {
        case "image/gif": {
            return "gif";
        }
        case "image/jpeg":
        case "image/jpg": {
            return "jpg";
        }
        case "image/png": {
            return "png";
        }
        case "image/webp": {
            return "webp";
        }
        default: {
            return "png";
        }
    }
}
