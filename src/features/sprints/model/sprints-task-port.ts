import type { TaskSprintsPort } from "@/features/tasks";

import { invalidateSprintBoardCaches } from "./invalidate-sprint-board";
import { useBoardSprints } from "./use-sprints";

/** `sprints` side of the Task ↔ Sprint port; the app passes it to `TaskSprintsPortProvider`. */
export const sprintsTaskPort: TaskSprintsPort = {
    invalidateBoardSprints: invalidateSprintBoardCaches,
    useBoardSprints,
};
