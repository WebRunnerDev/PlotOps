/**
 * Longest texts a Task holds, in characters, shared by the app and the MCP
 * Worker. Each matches a `char_length` CHECK in the database.
 */

/** Task title, as Jira and GitHub cap an issue title (`tasks_title_length`). */
export const TASK_TITLE_MAX_LENGTH = 255;

/** Stored HTML of a Task description (`tasks_description_length`). */
export const TASK_DESCRIPTION_MAX_LENGTH = 131_072;

/** Stored HTML of one Comment (`task_comments_body_length`). */
export const TASK_COMMENT_MAX_LENGTH = 32_768;

/** Plain text of a Custom field value, ADR 0024 (`task_custom_field_values_value_length`). */
export const CUSTOM_FIELD_VALUE_MAX_LENGTH = 8192;
