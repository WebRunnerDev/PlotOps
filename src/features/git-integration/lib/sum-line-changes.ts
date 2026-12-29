/** Added and deleted lines over all of a diff's files. */
export function sumLineChanges(
    files: ReadonlyArray<{ additions: number; deletions: number }>
): { additions: number; deletions: number } {
    let additions = 0;
    let deletions = 0;
    for (const file of files) {
        additions += file.additions;
        deletions += file.deletions;
    }
    return { additions, deletions };
}
