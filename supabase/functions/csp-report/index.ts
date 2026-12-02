import { parseAllowedOrigins } from "../_shared/cors.ts";
import { createCspReportHandler } from "./handler.ts";

Deno.serve(
    createCspReportHandler({
        cors: {
            allowedOrigins: parseAllowedOrigins(
                Deno.env.get("CORS_ALLOWED_ORIGINS")
            ),
            allowHeaders: "content-type",
        },
    })
);
