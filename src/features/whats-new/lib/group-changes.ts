import type { WhatsNewChangeKind, WhatsNewEntry } from "../model/releases";

/** The order a release is read in: what one can now do comes first. */
const KIND_ORDER: readonly WhatsNewChangeKind[] = ["new", "improved", "fixed"];

type WhatsNewChanges = WhatsNewEntry["changes"];

/** A release's changes by kind; a kind without changes is left out. */
export function groupChanges(
    changes: WhatsNewChanges
): Array<{ changes: WhatsNewChanges; kind: WhatsNewChangeKind }> {
    return KIND_ORDER.map((kind) => ({
        changes: changes.filter((change) => change.kind === kind),
        kind,
    })).filter((group) => group.changes.length > 0);
}
