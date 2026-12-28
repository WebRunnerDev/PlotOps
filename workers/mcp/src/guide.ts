/**
 * The `get_guide` tool's text: how PlotOps works and where things are set
 * up, for an agent helping a user. Topics are read on demand so the server
 * instructions stay short.
 *
 * Facts here follow CONTEXT.md (domain terms and Roles), the settings
 * registry in src/shared/lib/destinations.ts (pages and sections) and the
 * English UI strings. When one of those changes, change the topic too.
 *
 * Rule: a claim about where something is or who may do it is checked in the
 * code that renders or allows it (the route, the component, the capability),
 * not only in CONTEXT.md: every agent that reads a wrong line repeats it.
 */

import { z } from "zod";

import { defineTool, ToolInputError } from "./tool-io.ts";

type GuideTopic = {
    summary: string;
    text: string;
};

const APP_ORIGIN = "https://plotops.webrunner.dev";

export const GUIDE_TOPICS = {
    boards: {
        summary:
            "Board columns, the Done column, merge target, Development Boards, Base branches, sort and filters.",
        text: [
            "A Board is a kanban workflow inside a Project: its own columns and Tasks. A Project has one or more Boards (list_boards shows them with their columns). A Task's status is always a column id of its own Board.",
            "Columns: Manager+ adds, renames, reorders and deletes them on the Board itself (column header). Deleting a column moves its Tasks (archived ones too) to a column the Manager picks, else the first one; the last column cannot be deleted.",
            "Done column: one column may be marked as the Done column (the Done mark in the column header). Sprint Close pre-checks the Tasks in it, flow reports and the List's “Not Done” condition read it, and a Task cannot enter it while an open blocker (a blocks link) exists or, for a Parent Task, while a Subtask is not Done. With none marked, the rightmost column counts.",
            "Merge target (Project settings → Boards → “After a PR merges, move the task to”): the column a Task moves to when its pull requests merge. Default is the last column; pick a review column such as QA, or “Don't move”. It works only on a Development Board. list_boards and change_status return the result as merge_target_column (null = a merge moves nothing); MCP cannot change it.",
            "Development Board: a Board with Git branch mapping. It has a Base branch per linked Repository (the PR target that counts for merge sync, seeded from the GitHub default branch) and optional Allowed head patterns such as feature/* or fix/CORE-*: a branch name that matches none gets a warning, never a block. These settings show only once the Project has a Repository.",
            "Project settings → Boards also holds, per Board, the default Task type for new Tasks and Auto-assign tasks to me: a setting, shown only while the Team has one person, that assigns new Tasks on the Board to whoever creates them.",
            "Per viewer, never shared: Board sort (by Priority, Deadline, created date or Title; Manual order is the default and the only one that allows drag reorder inside a column) and Subtask visibility.",
            "A Board is deleted only when it has no Tasks and is not the Project's last Board.",
        ].join("\n\n"),
    },
    github: {
        summary:
            "Connecting GitHub, linking Repositories, Git links, auto-link by task key, merge sync and CI/CD.",
        text: [
            "1. Connect GitHub for your account: Settings → GitHub integration (/settings?section=github). It holds the API token PlotOps uses to list repositories, show pull requests and load CI. Signing in with GitHub connects it; someone who signed in with Google connects it there. Sign-in methods live under Settings → Connected accounts.",
            "2. Link Repositories to the Project: Project settings → Repositories → Add repository (Admin+). Up to 5 per Project; one GitHub repository belongs to at most one Project per Team. The section shows per Repository whether the PlotOps GitHub App is installed and offers Install GitHub App: without the App no webhook events arrive. Unlinking deletes that Repository's Git links on every Task and changes nothing on GitHub. A private Repository makes the Project private.",
            "3. Git links: a Task holds branches and pull requests per Repository. They are added from the Task panel, or automatically (auto-link) when a branch name, PR title or PR body carries the task key. So put the task_key in the branch name, every commit and the PR title (get_task returns ready-made names in `git`). Auto-link never overwrites a Git link and never brings back one a person unlinked.",
            "4. Merge sync: when every pull request linked to a Task is merged into the Base branch of the Task's Board, the Task moves to that Board's merge target column (see the boards topic). A PR closed without merge and a branch without a PR do not count. A key only in the PR body moves the Task only after a closing keyword: Closes KEY, Fixes KEY or Resolves KEY. Epics never move on merge.",
            "5. CI/CD page (/projects/<project_id>/ci-cd): GitHub Actions runs of the Project's Repositories, with jobs and logs.",
            "MCP tools read Git links (get_task → git_links) but do not link, merge or open pull requests.",
        ].join("\n\n"),
    },
    mcp: {
        summary:
            "What this MCP server can and cannot do, who you act as, and its limits.",
        text: [
            "You act as the signed-in PlotOps user: every call runs with that user's Role and the database's row-level security, so you see and change exactly what they could in the web app. A refusal names the Role it needs (for example Manager+).",
            "You can: list Projects, Boards, members, Labels, Epics, Sprints, Custom fields and Tasks; read a Task with comments, activity, watchers and images; create and update Tasks; move status; assign Sprints; comment; create Labels; set Custom field values; link and unlink Tasks; Watch and Unwatch; archive and restore Tasks.",
            "You cannot: delete Tasks (archive_task hides one, restore_task brings it back), manage Teams, members or invites, start, close or cancel Sprints, edit Boards, columns or Custom field definitions, link Repositories, or merge pull requests. Send the user to the page for those (see the pages topic).",
            "Limits: 60 requests a minute per user and 120 per IP; a request body up to 256 KB; lists return at most 100 rows a page.",
            "To connect a client, add the MCP URL as a remote MCP server; the client opens PlotOps to sign in and asks the user to approve access on the consent page. Guest Mode (the demo) cannot grant access.",
        ].join("\n\n"),
    },
    notifications: {
        summary:
            "Watches, Mentions and the Notifications inbox: who is told about what.",
        text: [
            "Notifications are in-app only (no email or push): the bell opens recent ones, /notifications holds the full inbox with a Project filter. The person who made a change is never notified of it.",
            "Watch: a subscription to one Task. Watchers hear about status, Board move, priority, deadline, Assignee, Author, title, description, Labels, Estimate, Sprint, Subtasks and comments; not archive, Git links, Custom fields or Task type. The Author and Assignee are added as Watchers when set; writing a comment adds the commenter. Anyone may Watch or Unwatch themselves; Contributor+ may add or remove others (watch_task, unwatch_task).",
            "Always on, Watch or not: assignment to the new Assignee, reassign or clear to the previous one, Author transfer, and a Mention.",
            "Mention: a structured reference to a Team member in a description or comment (see the rich-text format in the server instructions; user ids from list_members). Only newly added Mentions notify; plain text like @Name is not a Mention.",
        ].join("\n\n"),
    },
    pages: {
        summary:
            "Where each page and setting is in the web app, with its address.",
        text: [
            `Addresses are paths in the PlotOps web app (${APP_ORIGIN}); <...> are ids from the list tools. The command palette (Ctrl+K / Cmd+K) finds the pages and settings sections below by name, except What's new (in the user menu) and a Task page (find the Task by key or title there).`,
            [
                "Home — /home: your Teams and Projects.",
                "Dashboard — /dashboard.",
                "Notifications — /notifications.",
                "Settings — /settings: Profile (?section=profile), GitHub integration (?section=github), Connected accounts (?section=accounts), Task drawer layout (?section=drawer).",
                "Team — /teams/<team_id>: the Team's Projects; the Team Owner deletes a Project from its card here.",
                "Team Tasks — /teams/<team_id>/tasks: one list of Tasks across all the Team's Projects (default: assigned to me, not Done).",
                "Team settings — /teams/<team_id>/settings: Name (?section=name), Members and invites (?section=members).",
                "Board — /projects/<project_id>/boards/<board_id>: the kanban.",
                "Backlog — /projects/<project_id>/boards/<board_id>/backlog: Sprint planning, Drafts, Start, the Epics panel.",
                "Sprints — /projects/<project_id>/boards/<board_id>/sprints: Active Sprint health, Velocity, history, Sprint reports; Flow tab (?view=flow) for Cumulative flow and Cycle time.",
                "List — /projects/<project_id>/list: search every Task of the Project, Basic or JQL query, Saved filters, bulk edit.",
                "CI/CD — /projects/<project_id>/ci-cd: GitHub Actions runs.",
                "Project settings — /projects/<project_id>/settings: the Project name, Repositories, Move to another Team, Boards (?section=boards: add, rename or delete Boards; per Board the default Task type, Development Board, Allowed head patterns, merge target, auto-assign), Labels (?section=labels), Custom fields (?section=customFields).",
                "A Task — /projects/<project_id>/tasks/<task_key>.",
                "What's new — /whats-new: release notes.",
                "About — /about: what PlotOps is, and the demo.",
            ].join("\n"),
        ].join("\n\n"),
    },
    roles: {
        summary:
            "Team Roles (Owner, Admin, Manager, Contributor, Viewer) and what each may do.",
        text: [
            "Access comes from Team membership: a Role applies to every Project of the Team. There is no per-Project membership. People join only by redeeming an Invite (Team settings → Members): an email invite or an open link, at a chosen Role, expiring in 1, 7 or 30 days or never.",
            "Owner (one per Team, not a member Role): everything, including deleting Projects or the empty Team, transferring ownership and granting Admin.",
            "Admin: members and invites, Team settings, creating Projects, linking Repositories; plus all Manager powers.",
            "Manager: plans work — creates, edits and deletes Tasks and Boards; columns, Base branches, head patterns, Labels, Custom fields, Estimates, Epics, and Sprints (create, Start, Close, Cancel, membership and order).",
            "Contributor: works on any Task — status, Assignee, description, Git links, comments, Subtasks under an existing Parent Task, Task links. Cannot create root Tasks, Estimate, or change Sprints, Boards, columns or Labels.",
            "Viewer: read-only; may Watch Tasks and save personal filters.",
            "Caps: a user owns at most 3 Teams and joins at most 10 more; a Team holds at most 10 Projects; a Project at most 5 Repositories and 10 Custom fields.",
        ].join("\n\n"),
    },
    sprints: {
        summary:
            "Sprints, the Backlog, Estimates, Sprint Close and the Sprints page.",
        text: [
            "A Sprint is a timebox of Tasks on one Board. Lifecycle: Draft (planning) → Active (dates required; a Board may run several at once) → Closed (with a report) or Canceled (Tasks go back to the Backlog). Draft, Start, Close and Cancel are Manager+ on the Backlog page; MCP can put Tasks in or out of a Sprint, not run the lifecycle.",
            "Backlog: the Board's Tasks in no Sprint. It is not a column. A restored Task returns to the Backlog.",
            'Through MCP: create_task with sprint_id "active" puts the Task in the Board\'s Active Sprint; without sprint_id it lands in the Backlog.',
            "Start takes the Commitment snapshot; later adds and removes are Scope changes. Close asks which Tasks count as completed (it pre-checks those in the Done column); completed ones stay in the Closed Sprint, the rest move to the Backlog or another Sprint (Carryover).",
            "Estimate: Fibonacci story points (1, 2, 3, 5, 8, 13, 21), Manager+. Sprint badges, reports, burndown and Velocity use points when any exist, else task counts.",
            "Sprints page: health of each Active Sprint, Velocity over the last 5 Closed Sprints with Commitment accuracy, history and per-Sprint reports. Its Flow tab shows Cumulative flow and Cycle time for teams without Sprints.",
        ].join("\n\n"),
    },
    structure: {
        summary:
            "Teams, Projects, Boards and Tasks: types, Epics, Subtasks, Task links, Labels and Custom fields.",
        text: [
            "Team → Projects → Boards → Tasks. A Team owns members and Roles; a Project holds Boards, Tasks, Labels, Custom fields and linked GitHub Repositories; every Task sits on exactly one Board.",
            "Task types: epic, story, task, bug; the type sets the key prefix (EPIC-, STORY-, TASK-, BUG-). Priority: urgent, high, medium (default), low.",
            "Epic: groups root Stories, Tasks and Bugs of the Project (set epic_id; list_epics). It has no Sprint, Estimate, Subtasks or branch; its progress is its members'. Created by Manager+.",
            "Parent Task and Subtask: one level only (set parent_id). A Parent Task cannot enter Done or be archived while a Subtask is open. A Subtask counts toward its Parent's Epic.",
            "Task links (link_tasks): blocks — the target cannot enter Done while the source is open; relates_to — context only. Same Project only; no cycles.",
            "Labels: Project-wide tags (list_labels, create_label). Custom fields: Project-wide text fields, each for chosen Task types, up to 10 (list_custom_fields, set_custom_field); definitions are edited in Project settings → Custom fields.",
            "A Task moves between Boards of its Project. archive_task hides a Task and restore_task brings it back; Manager+ may delete an archived Task for good from the Board's Archive in the web app, which MCP cannot do. A Project can move to another Team (Project settings → Move to another Team, by the Team Owner); keys stay the same. Only the Team Owner deletes a Project, from its card on the Team page.",
        ].join("\n\n"),
    },
} satisfies Record<string, GuideTopic>;

type GuideTopicId = keyof typeof GUIDE_TOPICS;

export const GUIDE_TOOL = defineTool({
    description:
        "How PlotOps works and where things are set up in the web app: Roles, Boards and columns, Sprints, GitHub, notifications, pages and settings, and what this MCP server can and cannot do. Without topic: the list of topics. Read it before telling a user how to do something in PlotOps.",
    handler: async (arguments_) => ({ text: guideText(arguments_.topic) }),
    input: z.strictObject({
        topic: z.enum(Object.keys(GUIDE_TOPICS) as GuideTopicId[]).optional(),
    }),
    name: "get_guide",
    readOnly: true,
});

/** No topic → the index of topics; a topic → its text. */
export function guideText(topic: unknown): string {
    if (topic === undefined) {
        return [
            "PlotOps guide. Call get_guide with one of these topics:",
            ...Object.entries(GUIDE_TOPICS).map(
                ([id, entry]) => `- ${id}: ${entry.summary}`
            ),
        ].join("\n");
    }
    if (typeof topic !== "string" || !isTopic(topic)) {
        throw new ToolInputError(
            `Unknown guide topic. Use one of: ${Object.keys(GUIDE_TOPICS).join(", ")}`
        );
    }
    return `# ${topic}\n\n${GUIDE_TOPICS[topic].text}`;
}

function isTopic(value: string): value is GuideTopicId {
    return Object.hasOwn(GUIDE_TOPICS, value);
}
