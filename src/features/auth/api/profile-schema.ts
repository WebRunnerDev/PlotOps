import { z } from "zod/mini";

import type { Database } from "@/shared/api/database.types";

type ProfileRow = Database["public"]["Tables"]["profiles"]["Row"];

export const userProfileSchema = z.object({
    avatar_url: z.nullable(z.string()),
    first_name: z.nullable(z.string()),
    github_id: z.nullable(z.number()),
    github_login: z.nullable(z.string()),
    id: z.string(),
    last_name: z.nullable(z.string()),
    username: z.nullable(z.string()),
}) satisfies z.ZodMiniType<
    Pick<
        ProfileRow,
        | "avatar_url"
        | "first_name"
        | "github_id"
        | "github_login"
        | "id"
        | "last_name"
        | "username"
    >
>;

export type UserProfile = z.infer<typeof userProfileSchema>;

export const profileNameRowSchema = z.object({
    first_name: z.nullable(z.string()),
    github_id: z.nullable(z.number()),
    github_login: z.nullable(z.string()),
    id: z.string(),
    last_name: z.nullable(z.string()),
    username: z.nullable(z.string()),
}) satisfies z.ZodMiniType<
    Pick<
        ProfileRow,
        | "first_name"
        | "github_id"
        | "github_login"
        | "id"
        | "last_name"
        | "username"
    >
>;

export type ProfileNameRow = z.infer<typeof profileNameRowSchema>;

export function parseProfileNameRow(data: unknown): ProfileNameRow {
    return profileNameRowSchema.parse(data);
}

export function parseUserProfile(data: unknown): UserProfile {
    return userProfileSchema.parse(data);
}

export function parseUserProfileOrNull(data: unknown): null | UserProfile {
    if (data == undefined) return null;
    return parseUserProfile(data);
}
