import { describe, expect, it, vi } from "vitest";

import {
    createTaskMediaSigner,
    type SignTaskMediaPaths,
    TASK_MEDIA_SIGNED_URL_TTL_SECONDS,
    taskMediaPathFromUrl,
    taskMediaReferenceUrl,
} from "./task-media-url";

const BASE = "https://example.supabase.co/storage/v1/object";

vi.mock("@/shared/api/supabase", () => ({
    supabase: {
        storage: {
            from: (bucket: string) => ({
                getPublicUrl: (path: string) => ({
                    data: { publicUrl: `${BASE}/public/${bucket}/${path}` },
                }),
            }),
        },
    },
}));

const PATH = "user-1/task-1/image.png";

function signedUrl(path: string, n = 1) {
    return `${BASE}/sign/task-media/${path}?token=t${n}`;
}

function signer(now = () => 0) {
    const sign = vi.fn<SignTaskMediaPaths>(async (paths) =>
        paths.map((path) => ({ error: null, path, signedUrl: signedUrl(path) }))
    );
    return { sign, ...createTaskMediaSigner({ now, sign }) };
}

describe("taskMediaPathFromUrl", () => {
    it("reads the path from the reference, legacy public and signed forms", () => {
        expect(
            taskMediaPathFromUrl(`${BASE}/authenticated/task-media/${PATH}`)
        ).toBe(PATH);
        expect(taskMediaPathFromUrl(`${BASE}/public/task-media/${PATH}`)).toBe(
            PATH
        );
        expect(taskMediaPathFromUrl(signedUrl(PATH))).toBe(PATH);
    });

    it("ignores other buckets and hosts' images", () => {
        expect(
            taskMediaPathFromUrl(`${BASE}/public/avatars/${PATH}`)
        ).toBeNull();
        expect(taskMediaPathFromUrl("https://example.com/a.png")).toBeNull();
        expect(taskMediaPathFromUrl("blob:https://app/123")).toBeNull();
    });
});

describe("taskMediaReferenceUrl", () => {
    it("points at the authenticated endpoint, not the public one", () => {
        expect(taskMediaReferenceUrl(PATH)).toBe(
            `${BASE}/authenticated/task-media/${PATH}`
        );
    });
});

describe("createTaskMediaSigner", () => {
    it("passes non-task-media sources through untouched", async () => {
        const { resolver, sign } = signer();
        const source = "https://example.com/a.png";

        expect(resolver.peek(source)).toBe(source);
        await expect(resolver.resolve(source)).resolves.toBe(source);
        expect(sign).not.toHaveBeenCalled();
    });

    it("signs every image of one render pass in a single request", async () => {
        const { resolver, sign } = signer();
        const other = "user-1/task-1/other.png";

        const urls = await Promise.all([
            resolver.resolve(`${BASE}/public/task-media/${PATH}`),
            resolver.resolve(`${BASE}/authenticated/task-media/${PATH}`),
            resolver.resolve(`${BASE}/authenticated/task-media/${other}`),
        ]);

        expect(urls).toEqual([
            signedUrl(PATH),
            signedUrl(PATH),
            signedUrl(other),
        ]);
        expect(sign).toHaveBeenCalledTimes(1);
        expect(sign).toHaveBeenCalledWith(
            [PATH, other],
            TASK_MEDIA_SIGNED_URL_TTL_SECONDS
        );
    });

    it("serves a cached URL synchronously until it nears expiry", async () => {
        let time = 0;
        const { resolver, sign } = signer(() => time);
        const source = `${BASE}/authenticated/task-media/${PATH}`;

        expect(resolver.peek(source)).toBeUndefined();
        await resolver.resolve(source);
        expect(resolver.peek(source)).toBe(signedUrl(PATH));

        time = (TASK_MEDIA_SIGNED_URL_TTL_SECONDS - 60) * 1000;
        expect(resolver.peek(source)).toBeUndefined();
        await resolver.resolve(source);
        expect(sign).toHaveBeenCalledTimes(2);
    });

    it("rejects a path Storage refuses to sign and does not cache it", async () => {
        const sign = vi.fn<SignTaskMediaPaths>(async (paths) =>
            paths.map((path) => ({
                error: "Either the object does not exist or you do not have access to it",
                path,
                signedUrl: null,
            }))
        );
        const { resolver } = createTaskMediaSigner({ sign });
        const source = `${BASE}/public/task-media/${PATH}`;

        await expect(resolver.resolve(source)).rejects.toThrow();
        expect(resolver.peek(source)).toBeUndefined();
    });

    it("rejects the whole batch when the request fails", async () => {
        const sign = vi.fn<SignTaskMediaPaths>(async () => {
            throw new Error("offline");
        });
        const { signPath } = createTaskMediaSigner({ sign });

        await expect(signPath(PATH)).rejects.toThrow("offline");
    });
});
