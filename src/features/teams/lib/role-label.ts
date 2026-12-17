/** A Role's name as the viewer reads it, never its key (`admin`). */
export function roleLabel(role: string, t: (key: string) => string) {
    return t(`members.roles.${role}`);
}
