export const namespaces = [
    "about",
    "auth",
    "board",
    "command",
    "common",
    "dashboard",
    "home",
    "legal",
    "whatsNew",
] as const;

export type Namespace = (typeof namespaces)[number];
