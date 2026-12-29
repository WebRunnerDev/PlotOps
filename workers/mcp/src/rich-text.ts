import { ToolInputError } from "./tool-io.ts";

/**
 * Task descriptions and comments are edited in a Notion-like TipTap editor
 * that stores HTML. Markdown is shown verbatim (`## Title`, `**bold**`), so
 * agents must send HTML. Shared by tool schemas and server instructions.
 */
export const RICH_TEXT_FORMAT_HINT = [
    "HTML for the Notion-like rich text editor (TipTap) — NOT Markdown; Markdown is rendered as literal text.",
    "Use <p>, <h1>-<h3>, <strong>, <em>, <u>, <s>, <mark>, <code>, <a href>, <blockquote>, <hr>,",
    '<ul>/<ol>/<li>, checklists <ul data-type="taskList"><li data-type="taskItem" data-checked="false"><p>…</p></li></ul>,',
    '<pre><code class="language-ts">…</code></pre>, <table><tr><th>/<td>.',
    'Mention a member (from list_members): <span data-type="mention" data-id="USER_ID" data-label="Name">@Name</span>.',
    'Reference a task: <span data-type="taskMention" data-id="TASK_ID" data-label="KEY-1">#KEY-1</span>.',
    "Do not encode parent/subtask, epic or blocks/relates links as text — use the parent_id / epic_id fields and link_tasks.",
].join(" ");

export const RICH_TEXT_SCHEMA_DESCRIPTION = `Rich text. ${RICH_TEXT_FORMAT_HINT}`;

const MARKDOWN_LINE_PATTERN = /^(?:#{1,6}\s|\s*[-*+]\s|\s*\d+\.\s|>\s|```)/m;

const MARKDOWN_INLINE_PATTERN = /\*\*[^*\n]+\*\*|\[[^\]\n]+\]\(https?:\/\//;

/**
 * Rejects text that is Markdown rather than HTML. Plain prose is fine (the
 * editor wraps lines in paragraphs); HTML input is never inspected.
 */
export function assertRichText(value: string, field: string): void {
    if (/<\/?[a-z][\s\S]*>/i.test(value)) return;
    if (
        MARKDOWN_LINE_PATTERN.test(value) ||
        MARKDOWN_INLINE_PATTERN.test(value)
    ) {
        throw new ToolInputError(
            `${field} looks like Markdown. Send ${RICH_TEXT_FORMAT_HINT}`
        );
    }
}
