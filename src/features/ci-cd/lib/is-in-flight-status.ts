import type { BuildStatus } from "@/features/ci-cd/model/types";

/** Queued or running: no result yet, so the run is live and keeps refreshing. */
export function isInFlightStatus(status: BuildStatus | undefined): boolean {
    return status === "queued" || status === "running";
}
