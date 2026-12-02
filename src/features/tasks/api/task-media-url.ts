import type { ImageSourceResolver } from "@/shared/ui/rich-text-editor";

import { supabase } from "@/shared/api/supabase";

/**
 * Task images live in the private `task-media` bucket. Stored HTML keeps a
 * stable reference URL; the browser loads a short-lived signed URL, which
 * Storage issues only to members of the Task's Project.
 */
export const TASK_MEDIA_BUCKET = "task-media";

export const TASK_MEDIA_SIGNED_URL_TTL_SECONDS = 60 * 60;
// Re-sign before expiry so a freshly rendered <img> never gets a dying URL.
const REFRESH_MARGIN_MS = 5 * 60 * 1000;

// `public` is the pre-BUG-170 form still found in stored HTML; `sign` covers a
// signed URL that was copied into content.
const TASK_MEDIA_URL =
    /\/storage\/v1\/object\/(?:authenticated|public|sign)\/task-media\/([^?#]+)/;

export type SignTaskMediaPaths = (
    paths: string[],
    expiresInSeconds: number
) => Promise<
    { error: null | string; path: null | string; signedUrl: null | string }[]
>;

type QueuedPath = {
    path: string;
    reject: (error: unknown) => void;
    resolve: (url: string) => void;
};

/**
 * Signs task-media paths in batches (one request per render pass) and caches
 * each URL until shortly before it expires.
 */
export function createTaskMediaSigner({
    now = Date.now,
    sign,
}: {
    now?: () => number;
    sign: SignTaskMediaPaths;
}) {
    const cache = new Map<string, { expiresAt: number; url: string }>();
    const inFlight = new Map<string, Promise<string>>();
    let queue: QueuedPath[] = [];

    function cached(path: string): string | undefined {
        const entry = cache.get(path);
        return entry && entry.expiresAt - REFRESH_MARGIN_MS > now()
            ? entry.url
            : undefined;
    }

    async function flush() {
        const batch = queue;
        queue = [];
        const requestedAt = now();
        try {
            const results = await sign(
                [...new Set(batch.map((item) => item.path))],
                TASK_MEDIA_SIGNED_URL_TTL_SECONDS
            );
            const expiresAt =
                requestedAt + TASK_MEDIA_SIGNED_URL_TTL_SECONDS * 1000;
            const signed = new Map<string, string>();
            for (const result of results) {
                if (result.path && result.signedUrl && !result.error) {
                    signed.set(result.path, result.signedUrl);
                    cache.set(result.path, {
                        expiresAt,
                        url: result.signedUrl,
                    });
                }
            }
            for (const item of batch) {
                const url = signed.get(item.path);
                if (url) item.resolve(url);
                else item.reject(new Error(`Cannot sign ${item.path}`));
            }
        } catch (error) {
            for (const item of batch) item.reject(error);
        }
    }

    function signPath(path: string): Promise<string> {
        const hit = cached(path);
        if (hit) return Promise.resolve(hit);

        const pending = inFlight.get(path);
        if (pending) return pending;

        const promise = new Promise<string>((resolve, reject) => {
            if (queue.length === 0) queueMicrotask(() => void flush());
            queue.push({ path, reject, resolve });
        }).finally(() => inFlight.delete(path));
        inFlight.set(path, promise);
        return promise;
    }

    const resolver: ImageSourceResolver = {
        peek(source) {
            const path = taskMediaPathFromUrl(source);
            return path === null ? source : cached(path);
        },
        resolve(source) {
            const path = taskMediaPathFromUrl(source);
            return path === null ? Promise.resolve(source) : signPath(path);
        },
    };

    return { resolver, signPath };
}

/** The object path of a task-media URL, or `null` for any other URL. */
export function taskMediaPathFromUrl(url: string): null | string {
    const match = TASK_MEDIA_URL.exec(url);
    if (!match) return null;
    try {
        return decodeURIComponent(match[1]);
    } catch {
        return null;
    }
}

/** The URL stored in content for an uploaded object. Needs auth to load. */
export function taskMediaReferenceUrl(path: string): string {
    const { data } = supabase.storage
        .from(TASK_MEDIA_BUCKET)
        .getPublicUrl(path);
    return data.publicUrl.replace(
        `/storage/v1/object/public/${TASK_MEDIA_BUCKET}/`,
        `/storage/v1/object/authenticated/${TASK_MEDIA_BUCKET}/`
    );
}

const taskMediaSigner = createTaskMediaSigner({
    async sign(paths, expiresInSeconds) {
        const { data, error } = await supabase.storage
            .from(TASK_MEDIA_BUCKET)
            .createSignedUrls(paths, expiresInSeconds);
        if (error) throw error;
        return data;
    },
});

export const taskMediaImageSourceResolver = taskMediaSigner.resolver;
export const signTaskMediaPath = taskMediaSigner.signPath;
