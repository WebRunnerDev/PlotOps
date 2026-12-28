/**
 * How long fetched data counts as fresh (`staleTime`), by what can change it.
 * A query takes one of these by name; most take none and get the default the
 * app's QueryClient sets.
 */

/** The default: Realtime or an explicit invalidation keeps the data current. */
export const DEFAULT_STALE_TIME_MS = 30_000;

/** Refetched on every use: a stale answer would allow a wrong action. */
export const ALWAYS_STALE_MS = 0;

/** The Inbox and Watchers: long enough only to share one opening's requests. */
export const INBOX_STALE_TIME_MS = 5000;

/** Workflow jobs of a run; polled on top while the run is in flight. */
export const BUILD_JOBS_STALE_TIME_MS = 10_000;

/** Workflow runs and their totals; polled on top while any is in flight. */
export const BUILDS_STALE_TIME_MS = 15_000;

/** GitHub data other people change: PRs, branches, repositories, access. */
export const GITHUB_STALE_TIME_MS = 60_000;

/** Commits and diffs: only a push changes a PR's, nothing changes a SHA's. */
export const GITHUB_COMMIT_STALE_TIME_MS = 5 * 60_000;
