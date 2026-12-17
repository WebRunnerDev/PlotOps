export function formatExpiresAt(
    expiresAt: null | string,
    t: (key: string, options?: Record<string, unknown>) => string
) {
    if (!expiresAt) return t("members.expiresNever");
    const ms = new Date(expiresAt).getTime() - Date.now();
    if (Number.isNaN(ms) || ms <= 0) return t("members.expiresSoon");
    const days = Math.ceil(ms / (1000 * 60 * 60 * 24));
    if (days <= 1) return t("members.expiresInDays", { count: 1 });
    return t("members.expiresInDays", { count: days });
}
