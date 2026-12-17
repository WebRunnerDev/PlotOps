export function matchesArchiveQuery(label: string, normalizedQuery: string) {
    if (normalizedQuery.length === 0) {
        return true;
    }
    return [label.toLowerCase(), "archive", "archived", "архив"].some(
        (keyword) =>
            keyword.includes(normalizedQuery) ||
            normalizedQuery.includes(keyword)
    );
}

export function matchesJumpQuery(
    kind: "blocker" | "parent",
    targetKey: string,
    normalizedQuery: string,
    translate: (key: string, options?: Record<string, string>) => string
): boolean {
    if (normalizedQuery.length === 0) {
        return true;
    }

    const label =
        kind === "parent"
            ? translate("command:goToParent").toLowerCase()
            : translate("command:goToBlockingTask", {
                  key: targetKey,
              }).toLowerCase();
    if (
        label.includes(normalizedQuery) ||
        targetKey.toLowerCase().includes(normalizedQuery)
    ) {
        return true;
    }

    const keywords =
        kind === "parent"
            ? ["parent", "родитель", "subtask"]
            : ["block", "blocker", "blocking", "блокер", "блокир"];

    return keywords.some(
        (keyword) =>
            keyword.includes(normalizedQuery) ||
            normalizedQuery.includes(keyword)
    );
}
