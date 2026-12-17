import type {
    BuildsRepository,
    ProjectBuild,
} from "@/features/ci-cd/model/types";

import { isInFlightStatus } from "@/features/ci-cd/lib/is-in-flight-status";
import { isOnDefaultBranch } from "@/features/ci-cd/model/project-feed";

/** Most important run for the Live Signal — in-flight first, else default branch. */
export function pickSignalBuild(
    builds: ProjectBuild[],
    repositoriesById: ReadonlyMap<string, BuildsRepository>
): ProjectBuild | undefined {
    const live = builds.find((build) => isInFlightStatus(build.status));
    if (live) return live;
    const onDefault = builds.find((build) =>
        isOnDefaultBranch(build, repositoriesById)
    );
    if (onDefault) return onDefault;
    return builds[0];
}
