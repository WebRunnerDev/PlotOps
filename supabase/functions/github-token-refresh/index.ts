import { createClient } from "@supabase/supabase-js";

import type { Database } from "../_shared/database.types.ts";

import { parseAllowedOrigins } from "../_shared/cors.ts";
import { createPostgresRateLimiter } from "../_shared/postgres-rate-limit.ts";
import { createGithubTokenRefreshHandler } from "./handler.ts";
import { createTokenCipher } from "./token-cipher.ts";
import { createTokenStore } from "./token-store.ts";

const supabaseUrl = Deno.env.get("SUPABASE_URL");
const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");

// Service role backs the stored token pairs and the shared rate limit; the
// caller is resolved from their own JWT.
const adminClient =
    supabaseUrl && serviceRoleKey
        ? createClient<Database>(supabaseUrl, serviceRoleKey, {
              auth: { autoRefreshToken: false, persistSession: false },
          })
        : null;

const encryptionKey = Deno.env.get("GITHUB_TOKEN_ENCRYPTION_KEY");
const cipher = createTokenCipher(encryptionKey);
if (encryptionKey && !cipher) {
    console.error(JSON.stringify({ reason: "encryption_key_malformed" }));
}

Deno.serve(
    createGithubTokenRefreshHandler({
        app: {
            clientId: Deno.env.get("GITHUB_APP_CLIENT_ID") ?? null,
            clientSecret: Deno.env.get("GITHUB_APP_CLIENT_SECRET") ?? null,
        },
        cipher,
        cors: {
            allowedOrigins: parseAllowedOrigins(
                Deno.env.get("CORS_ALLOWED_ORIGINS")
            ),
            allowHeaders: "authorization, x-client-info, apikey, content-type",
        },
        createUserClient: (authHeader) => {
            if (!supabaseUrl || !anonKey) return null;
            return createClient<Database>(supabaseUrl, anonKey, {
                auth: { autoRefreshToken: false, persistSession: false },
                global: { headers: { Authorization: authHeader } },
            });
        },
        rateLimiter: createPostgresRateLimiter(
            adminClient
                ? (name, parameters) => adminClient.rpc(name, parameters)
                : null
        ),
        store: adminClient ? createTokenStore(adminClient) : null,
    })
);
