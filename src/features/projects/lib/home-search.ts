import type { Project } from "@/features/projects/model/types";

/** True when every word of the search is in at least one of the texts. */
export function matchesSearch(
    texts: readonly string[],
    query: string
): boolean {
    const haystacks = texts.map((text) => text.toLowerCase());
    return query
        .toLowerCase()
        .split(/\s+/)
        .every((word) => haystacks.some((text) => text.includes(word)));
}

/** What a Project is found by: its name and its Repositories' full names. */
export function projectSearchTexts(project: Project): string[] {
    return [
        project.name,
        ...project.repositories.map(
            (repository) => repository.github_full_name
        ),
    ];
}
