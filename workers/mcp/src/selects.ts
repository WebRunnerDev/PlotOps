// One literal string, not a joined array: supabase-js parses a literal select
// against the schema, so a renamed column fails typecheck.
export const TASK_LIST_SELECT =
    "id, task_key, title, status, priority, task_type, board_id, project_id, assignee_id, author_id, parent_id, epic_id, deadline, estimate, archived_at, created_at";

/**
 * Git data lives in `task_git_links` (any number of branches / PRs per Task
 * per Repository, ADR 0036), embedded as `git_links` with the Repository it
 * belongs to.
 */
const TASK_GIT_LINKS_SELECT =
    "git_links:task_git_links(id, repository_id, branch_name, pr_number, pr_state, pr_url, created_at, repository:project_repositories(github_full_name, github_html_url))";

/** `sprint` (null = Backlog) names where the Task is, e.g. after create_task. */
const TASK_SPRINT_SELECT = "sprint:sprints(id, name, state)";

export const TASK_DETAIL_SELECT = `${TASK_LIST_SELECT}, description, epic_color, sprint_id, ${TASK_SPRINT_SELECT}, ${TASK_GIT_LINKS_SELECT}`;

export const LABEL_SELECT = "id, name, color, custom_color";
