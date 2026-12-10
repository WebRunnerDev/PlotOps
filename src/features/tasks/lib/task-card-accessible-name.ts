import type { Task } from "@/entities/task";

/**
 * What a screen reader hears for a Kanban card's open button: the key and
 * title, then the Priority and Assignee the card shows as a flag and an
 * avatar. No Priority on the card ⇒ none in the name; no Assignee ⇒ the
 * card's empty avatar is read as "Unassigned".
 */
export function taskCardAccessibleName(
    task: Pick<Task, "assignee" | "key" | "priority" | "title">,
    t: (key: string, options?: Record<string, unknown>) => string
): string {
    const parts = [
        t("card.accessibleName", { key: task.key, title: task.title }),
    ];
    if (task.priority) {
        parts.push(
            t("card.accessibleNamePriority", {
                priority: t(`priority.${task.priority}`),
            })
        );
    }
    parts.push(
        task.assignee
            ? t("card.accessibleNameAssignee", { name: task.assignee.name })
            : t("card.accessibleNameUnassigned")
    );
    return parts.join(", ");
}
