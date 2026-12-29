import type {
    GuestGitLink,
    GuestSandbox,
    GuestTask,
} from "@/features/guest-mode";
import type { TaskRecordPatch } from "@/features/tasks/api/tasks-api";

/**
 * Mirror `update_task_details` (ADR 0036): Git fields write the Git link
 * `git_link_id` — an id the Task does not hold adds one with that id. Without
 * an id, the single Git link in `repository_id` (optional while the Project
 * has exactly one Repository). A link left with neither branch nor PR is
 * removed.
 */
export function applyGuestGitLinkPatch(
    sandbox: GuestSandbox,
    task: GuestTask,
    patch: TaskRecordPatch
): void {
    const touchesBranch = patch.branch_name !== undefined;
    const touchesPr =
        patch.pr_number !== undefined ||
        patch.pr_state !== undefined ||
        patch.pr_url !== undefined;
    if (!touchesBranch && !touchesPr) return;

    const links = task.gitLinks ?? [];
    let current = patch.git_link_id
        ? links.find((link) => link.id === patch.git_link_id)
        : undefined;
    if (
        current &&
        patch.repository_id &&
        patch.repository_id !== current.repositoryId
    ) {
        throw new Error("Git link belongs to another Repository");
    }

    const repositories =
        sandbox.projects.find((project) => project.id === task.projectId)
            ?.repositories ?? [];
    let repositoryId = current?.repositoryId ?? patch.repository_id;
    if (!repositoryId) {
        if (repositories.length !== 1) {
            throw new Error(
                `repository_id is required when the Project has ${repositories.length} Repositories`
            );
        }
        repositoryId = repositories[0]!.id;
    } else if (!repositories.some((repo) => repo.id === repositoryId)) {
        throw new Error("Repository not found in this Project");
    }

    if (!patch.git_link_id) {
        const inRepository = links.filter(
            (link) => link.repositoryId === repositoryId
        );
        if (inRepository.length > 1) {
            throw new Error(
                `git_link_id is required when the Task has ${inRepository.length} Git links in this Repository`
            );
        }
        current = inRepository[0];
    }

    const branchName = touchesBranch
        ? patch.branch_name?.trim() || undefined
        : current?.branchName;
    let pr = current?.pr;
    if (touchesPr) {
        pr =
            patch.pr_number != undefined &&
            patch.pr_url != undefined &&
            (patch.pr_state === "open" ||
                patch.pr_state === "closed" ||
                patch.pr_state === "merged")
                ? {
                      number: patch.pr_number,
                      state: patch.pr_state,
                      url: patch.pr_url,
                  }
                : undefined;
    }

    const others = links.filter((link) => link !== current);
    if (!branchName && !pr) {
        if (others.length > 0) task.gitLinks = others;
        else delete task.gitLinks;
        return;
    }
    // Same uniqueness as `task_git_links`: one row per PR, one branch-only
    // row per branch, per Task × Repository.
    const duplicate = others.some(
        (link) =>
            link.repositoryId === repositoryId &&
            (pr
                ? link.pr?.number === pr.number
                : !link.pr && link.branchName === branchName)
    );
    if (duplicate) {
        throw new Error("This branch or PR is already linked to the Task");
    }
    const next: GuestGitLink = {
        id: current?.id ?? patch.git_link_id ?? crypto.randomUUID(),
        repositoryId,
    };
    if (branchName) next.branchName = branchName;
    if (pr) next.pr = pr;
    task.gitLinks = current
        ? links.map((link) => (link === current ? next : link))
        : [...links, next];
}
