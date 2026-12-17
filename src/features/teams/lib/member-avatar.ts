const AVATAR_TONES = [
    "bg-teal-600 text-white",
    "bg-violet-600 text-white",
    "bg-emerald-600 text-white",
    "bg-sky-600 text-white",
    "bg-rose-600 text-white",
    "bg-amber-600 text-black",
] as const;

/** Avatar color, the same for a name on every render. */
export function avatarTone(seed: string) {
    let hash = 0;
    for (const char of seed) {
        hash = (hash + char.codePointAt(0)!) % AVATAR_TONES.length;
    }
    return AVATAR_TONES[hash] ?? AVATAR_TONES[0];
}

export function initials(name: string) {
    return name.slice(0, 2).toUpperCase();
}
