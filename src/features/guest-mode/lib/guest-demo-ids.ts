/**
 * Ids of the Guest demo seed that the app names on its own (routes, providers,
 * the pickers). Kept out of `guest-demo-seed.ts`, which loads only when a demo
 * starts: import that file through `load-guest-demo-seed.ts`, never statically.
 */

/** Fixed demo actor — chrome identity only; not a Supabase user. */
export const GUEST_SEED_ACTOR_ID =
    "a0000000-0000-4000-8000-000000000001" as const;

/** Seeded multi-repo Project «Web + API» — Try demo lands on this Board. */
export const GUEST_DEMO_PROJECT_ID =
    "b0000000-0000-4000-8000-000000000010" as const;
/** Seeded Board for the «Web + API» demo Project. */
export const GUEST_DEMO_BOARD_ID =
    "b0000000-0000-4000-8000-000000000012" as const;
/** «Web + API» Repositories (ADR 0035): the frontend and the backend. */
export const GUEST_DEMO_WEB_REPOSITORY_ID =
    "b0000000-0000-4000-8000-000000000050" as const;
export const GUEST_DEMO_API_REPOSITORY_ID =
    "b0000000-0000-4000-8000-000000000051" as const;
