import { useTranslation } from "react-i18next";

import { cn } from "@/shared/lib/utils";
import { Skeleton } from "@/shared/shadcn/ui/skeleton";
import { SkeletonRegion } from "@/shared/ui/loading-skeletons";

const FILE_WIDTHS = ["w-4/5", "w-3/5", "w-11/12", "w-2/3", "w-1/2"];
const LINE_WIDTHS = [
    "w-1/3",
    "w-3/5",
    "w-1/2",
    "w-3/4",
    "w-2/5",
    "w-2/3",
    "w-1/4",
    "w-1/2",
    "w-3/5",
    "w-1/3",
];

/** The open file of the diff viewer while it loads: its name and lines. */
export function DiffFileSkeleton() {
    const { t } = useTranslation("board");
    return (
        <SkeletonRegion label={t("git.loadingCommitFiles")}>
            <DiffFileBlocks />
        </SkeletonRegion>
    );
}

/** The whole diff viewer while it loads: the file list and the open file. */
export function PrDiffSkeleton() {
    const { t } = useTranslation("board");
    return (
        <SkeletonRegion
            className="flex flex-col md:flex-row"
            fill
            label={t("git.loadingDiff")}
        >
            <div className="flex flex-col gap-2 border-b border-border px-3 py-2 md:hidden">
                <Skeleton className="h-8 w-full" />
                <Skeleton className="h-8 w-full" />
            </div>
            <div className="hidden w-56 shrink-0 flex-col gap-3 border-r border-border px-3 py-3 md:flex md:w-72">
                <Skeleton className="h-8 w-full" />
                {FILE_WIDTHS.map((width) => (
                    <Skeleton className={cn("h-3.5", width)} key={width} />
                ))}
            </div>
            <div className="min-w-0 flex-1">
                <DiffFileBlocks />
            </div>
        </SkeletonRegion>
    );
}

function DiffFileBlocks() {
    return (
        <>
            <div className="border-b border-border px-3 py-2">
                <Skeleton className="h-4 w-1/2 max-w-72" />
            </div>
            <div className="flex flex-col gap-2.5 p-3">
                {LINE_WIDTHS.map((width, index) => (
                    <Skeleton className={cn("h-3", width)} key={index} />
                ))}
            </div>
        </>
    );
}
