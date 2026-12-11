// Rule: every Saved filter write failure the person sees is read through
// `savedFilterErrorKind`, here: a bare `catch` with one generic message hides
// the refusal these writes really meet (42501: the filter was deleted
// meanwhile, or the person lost the right to change it).
import {
    savedFilterErrorKind,
    type SavedFilterVisibility,
} from "@/features/list";

/** A refused save in the Saved filter dialog: a key under `list.savedFilters.errors`. */
export type SavedFilterDialogError =
    "capPersonal" | "capTeam" | "forbidden" | "nameTaken" | "other";

/**
 * Why the dialog's save was refused. The cap counts team filters per Project
 * but personal ones per author, so its message follows the visibility the
 * person submitted.
 */
export function savedFilterDialogError(
    error: unknown,
    visibility: SavedFilterVisibility
): SavedFilterDialogError {
    const kind = savedFilterErrorKind(error);
    if (kind !== "cap") return kind;
    return visibility === "team" ? "capTeam" : "capPersonal";
}

/**
 * The toast for a failed save over the open filter, or its delete. Neither
 * changes the name or who sees the filter, so a taken name and the cap cannot
 * come from them.
 */
export function savedFilterWriteFailedMessage(
    t: (key: string) => string,
    action: "delete" | "save",
    error: unknown
): string {
    const forbidden = savedFilterErrorKind(error) === "forbidden";
    if (action === "delete") {
        return t(
            forbidden
                ? "list.savedFilters.errors.deleteForbidden"
                : "list.savedFilters.deleteFailed"
        );
    }
    return t(
        forbidden
            ? "list.savedFilters.errors.forbidden"
            : "list.savedFilters.saveFailed"
    );
}
