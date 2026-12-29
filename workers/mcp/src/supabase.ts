import { createClient, type SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "../../../src/shared/api/database.ts";
import type { McpEnv as McpEnvironment } from "./env.ts";

/**
 * The caller's Supabase client, typed by the generated schema (with the web
 * app's nullable RPC overrides), so a renamed column or RPC argument fails
 * `npm run typecheck` instead of failing in prod.
 */
export type UserSupabase = SupabaseClient<Database>;

export function createUserClient(
    environment: McpEnvironment,
    accessToken: string
): UserSupabase {
    return createClient<Database>(
        environment.SUPABASE_URL,
        environment.SUPABASE_PUBLISHABLE_KEY,
        {
            auth: {
                autoRefreshToken: false,
                detectSessionInUrl: false,
                persistSession: false,
            },
            global: {
                headers: {
                    Authorization: `Bearer ${accessToken}`,
                },
            },
        }
    );
}

/** Unwraps an RPC response: throws its error, otherwise returns its data. */
export async function rpcResult<T>(
    promise: PromiseLike<{ data: null | T; error: null | { message: string } }>
): Promise<T> {
    const { data, error } = await promise;
    if (error) throw new Error(error.message);
    // supabase-js returns `data: null` only alongside an error.
    return data as T;
}
