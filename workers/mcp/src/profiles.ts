type MemberProfile = {
    first_name: null | string;
    id: string;
    last_name: null | string;
    username: null | string;
};

export function displayName(profile: MemberProfile | null | undefined): string {
    if (!profile) return "";
    const composed = [profile.first_name, profile.last_name]
        .map((part) => part?.trim())
        .filter(Boolean)
        .join(" ");
    return composed || profile.username?.trim() || "";
}

export function firstOf<T>(value: null | T | T[] | undefined): null | T {
    if (!value) return null;
    return Array.isArray(value) ? (value[0] ?? null) : value;
}
