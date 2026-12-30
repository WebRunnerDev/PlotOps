import type { Tables } from "@/shared/api/database";

export type TeamRow = Pick<
    Tables<"teams">,
    "created_at" | "id" | "name" | "owner_id" | "updated_at"
>;
