import type {
    BuildsRepository,
    ProjectBuild,
} from "@/features/ci-cd/model/types";

import { isInFlight } from "@/features/ci-cd/model/build-status";
import { isOnDefaultBranch } from "@/features/ci-cd/model/project-feed";

/** Most important run for the Live Signal — in-flight first, else default branch. */
export function pickSignalBuild(
    builds: ProjectBuild[],
    repositoriesById: ReadonlyMap<string, BuildsRepository>
): ProjectBuild | undefined {
    const live = builds.find((build) => isInFlight(build.status));
    if (live) return live;
    const onDefault = builds.find((build) =>
        isOnDefaultBranch(build, repositoriesById)
    );
    if (onDefault) return onDefault;
    return builds[0];
}
