import { isUniqueViolation } from "@/shared/lib/postgres-errors";

/**
 * A write refused because the name, slug or Repository is already in use.
 * Adapters without a database (Guest Mode) throw it; the Supabase ones let
 * Postgres' unique_violation through. Ask `isAlreadyTaken`, which knows both.
 */
export class AlreadyTakenError extends Error {
    override readonly name = "AlreadyTakenError";
}

export function isAlreadyTaken(error: unknown): boolean {
    return error instanceof AlreadyTakenError || isUniqueViolation(error);
}
