export const INVITE_TTL_OPTIONS = [
    { days: 1, value: "1" },
    { days: 7, value: "7" },
    { days: 30, value: "30" },
    { days: null, value: "never" },
] as const;

export type InviteTtlValue = (typeof INVITE_TTL_OPTIONS)[number]["value"];

export function expiresAtFromTtl(ttl: InviteTtlValue): null | string {
    const option = INVITE_TTL_OPTIONS.find((item) => item.value === ttl);
    if (!option || option.days === null) return null;
    const date = new Date();
    date.setUTCDate(date.getUTCDate() + option.days);
    return date.toISOString();
}
