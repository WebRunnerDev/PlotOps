// Rule: this is the Guest Mode twin of `saved_filters`
// (supabase/migrations/20261213120000_saved_filters.sql): names trimmed,
// 1–80 characters, unique per Project among team filters and per author among
// personal ones (case-insensitive, `AlreadyTakenError`); a query with only the
// List's string keys, at most 8 KiB as the table stores it (23514); the cap
// (P0001, hint `saved_filters_cap`). A rule changed on one side changes on the other in the
// same commit, with its case added to both `saved_filters_test.sql` and
// `guest-saved-filters.seam.test.ts`.
// The visitor is the demo Team's Owner, so no Role check applies here.
import type { SavedFiltersProvider } from "@/features/list/api/saved-filters-provider";

import {
    getGuestSandbox,
    GUEST_SEED_ACTOR_ID,
    type GuestSavedFilter,
    updateGuestSandbox,
} from "@/features/guest-mode";
import {
    LIST_SEARCH_KEYS,
    type ListSearch,
    trimSpaces,
} from "@/features/list/lib/list-query";
import {
    SAVED_FILTER_NAME_MAX,
    SAVED_FILTERS_CAP,
    type SavedFilter,
    sortSavedFilters,
} from "@/features/list/lib/saved-filter";
import { AlreadyTakenError } from "@/shared/lib/already-taken-error";

const QUERY_KEYS = new Set<string>(LIST_SEARCH_KEYS);
/** The table's `octet_length(query::text) <= 8192`. */
const SAVED_FILTER_QUERY_MAX_BYTES = 8192;

/** Guest Mode: Saved filters in the sandbox, by the table's rules. */
export const guestSavedFiltersProvider: SavedFiltersProvider = {
    async createSavedFilter(projectId, input) {
        const now = new Date().toISOString();
        const created: GuestSavedFilter = {
            authorId: GUEST_SEED_ACTOR_ID,
            createdAt: now,
            id: crypto.randomUUID(),
            name: checkedName(input.name),
            projectId,
            search: checkedSearch(input.search),
            updatedAt: now,
            visibility: input.visibility,
        };
        updateGuestSandbox((sandbox) => {
            const filters = sandbox.savedFilters ?? [];
            assertUniqueName(filters, created);
            assertUnderCap(filters, created);
            filters.push(created);
            sandbox.savedFilters = filters;
        });
        return toSavedFilter(created);
    },

    async deleteSavedFilter(filterId) {
        updateGuestSandbox((sandbox) => {
            const filters = sandbox.savedFilters ?? [];
            requireFilter(filters, filterId);
            sandbox.savedFilters = filters.filter(
                (filter) => filter.id !== filterId
            );
        });
    },

    async fetchSavedFilters(projectId) {
        const sandbox = getGuestSandbox();
        if (!sandbox) {
            throw new Error("No Guest Session");
        }
        return sortSavedFilters(
            (sandbox.savedFilters ?? [])
                .filter((filter) => filter.projectId === projectId)
                .map((filter) => toSavedFilter(filter))
        );
    },

    async updateSavedFilter(filterId, patch) {
        let updated: GuestSavedFilter | undefined;
        updateGuestSandbox((sandbox) => {
            const filters = sandbox.savedFilters ?? [];
            const current = requireFilter(filters, filterId);
            const next: GuestSavedFilter = {
                ...current,
                ...(patch.name === undefined
                    ? {}
                    : { name: checkedName(patch.name) }),
                ...(patch.search === undefined
                    ? {}
                    : { search: checkedSearch(patch.search) }),
                ...(patch.visibility === undefined
                    ? {}
                    : { visibility: patch.visibility }),
                updatedAt: new Date().toISOString(),
            };
            const others = filters.filter((filter) => filter.id !== filterId);
            assertUniqueName(others, next);
            if (next.visibility !== current.visibility) {
                assertUnderCap(others, next);
            }
            sandbox.savedFilters = filters.map((filter) =>
                filter.id === filterId ? next : filter
            );
            updated = next;
        });
        if (!updated) throw notFound();
        return toSavedFilter(updated);
    },
};

function assertUnderCap(filters: GuestSavedFilter[], added: GuestSavedFilter) {
    const count = filters.filter((filter) => inScope(filter, added)).length;
    if (count >= SAVED_FILTERS_CAP) {
        throw withCode(
            "This Project already holds the most Saved filters of this kind",
            "P0001",
            "saved_filters_cap"
        );
    }
}

function assertUniqueName(
    filters: GuestSavedFilter[],
    added: GuestSavedFilter
) {
    const name = added.name.toLowerCase();
    const taken = filters.some(
        (filter) =>
            filter.id !== added.id &&
            inScope(filter, added) &&
            filter.name.toLowerCase() === name
    );
    if (taken) {
        throw new AlreadyTakenError(`Saved filter name ${added.name} is taken`);
    }
}

/** As the table's `btrim` check: spaces only, 1–80 characters. */
function checkedName(name: string): string {
    const trimmed = trimSpaces(name);
    const length = [...trimmed].length;
    if (length === 0 || length > SAVED_FILTER_NAME_MAX) {
        throw withCode("Saved filter name is blank or too long", "23514");
    }
    return trimmed;
}

function checkedSearch(search: ListSearch): Record<string, string> {
    const entries = Object.entries(search).filter(
        ([, value]) => value !== undefined
    );
    for (const [key, value] of entries) {
        if (!QUERY_KEYS.has(key) || typeof value !== "string") {
            throw withCode("Saved filter query has an unknown key", "23514");
        }
    }
    const stored = Object.fromEntries(entries) as Record<string, string>;
    if (storedQueryBytes(stored) > SAVED_FILTER_QUERY_MAX_BYTES) {
        throw withCode("Saved filter query is too long", "23514");
    }
    return stored;
}

/** Same counter and name space: team filters of a Project, or one author's personal ones. */
function inScope(filter: GuestSavedFilter, other: GuestSavedFilter): boolean {
    return (
        filter.projectId === other.projectId &&
        filter.visibility === other.visibility &&
        (other.visibility === "team" || filter.authorId === other.authorId)
    );
}

/** As the table answers a write RLS filters out (`supabase-saved-filters.ts`). */
function notFound(): Error {
    return withCode("Saved filter not found", "42501");
}

function requireFilter(
    filters: GuestSavedFilter[],
    filterId: string
): GuestSavedFilter {
    const filter = filters.find((item) => item.id === filterId);
    if (!filter) throw notFound();
    return filter;
}

/**
 * UTF-8 bytes of the query as the table's `octet_length(query::text)` counts
 * them: jsonb writes `{"key": "value", …}`, escaping strings as JSON does.
 * Its key order differs, but the length does not.
 */
function storedQueryBytes(query: Record<string, string>): number {
    const pairs = Object.entries(query).map(
        ([key, value]) => `${JSON.stringify(key)}: ${JSON.stringify(value)}`
    );
    return new TextEncoder().encode(`{${pairs.join(", ")}}`).length;
}

function toSavedFilter(filter: GuestSavedFilter): SavedFilter {
    return {
        authorId: filter.authorId,
        id: filter.id,
        name: filter.name,
        projectId: filter.projectId,
        search: { ...filter.search },
        updatedAt: filter.updatedAt,
        visibility: filter.visibility,
    };
}

function withCode(message: string, code: string, hint?: string): Error {
    return Object.assign(new Error(message), {
        code,
        ...(hint ? { hint } : {}),
    });
}
