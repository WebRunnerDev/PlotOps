import type { GuestGitHubRepo, GuestSandbox } from "../model/types";

// ~20 KB that only a Guest needs, so it stays out of the entry.
// eslint-disable-next-line no-restricted-syntax -- the one loader
const importSeed = () => import("./guest-demo-seed");

/** The Guest's fake GitHub repositories, for the repo pickers. */
export async function loadGuestDemoGitHubRepos(): Promise<
    readonly GuestGitHubRepo[]
> {
    const { GUEST_DEMO_GITHUB_REPOS } = await importSeed();
    return GUEST_DEMO_GITHUB_REPOS;
}

/** A clean deep clone of the seed for a new or reset Guest Session. */
export async function loadGuestDemoSeed(): Promise<GuestSandbox> {
    const { cloneGuestDemoSeed } = await importSeed();
    return cloneGuestDemoSeed();
}
