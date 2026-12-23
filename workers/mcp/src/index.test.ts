import { beforeEach, describe, expect, it, vi } from "vitest";

import type { McpEnv } from "./env.ts";

import { MAX_MCP_BODY_BYTES } from "./limits.ts";

/** What the mocked Supabase client answers for the request under test. */
const fake = vi.hoisted(() => ({
    claims: null as null | Record<string, unknown>,
    rpcs: [] as { args?: Record<string, unknown>; fn: string }[],
}));

vi.mock("./supabase.ts", () => ({
    createUserClient: () => ({
        auth: {
            getClaims: async () =>
                fake.claims
                    ? { data: { claims: fake.claims }, error: null }
                    : { data: null, error: { message: "invalid JWT" } },
        },
        rpc: async (fn: string, args?: Record<string, unknown>) => {
            fake.rpcs.push({ args, fn });
            return { data: null, error: null };
        },
    }),
}));

const { default: worker } = await import("./index.ts");

const SUPABASE_URL = "https://db.example.test";
const ENV: McpEnv = {
    SUPABASE_PUBLISHABLE_KEY: "publishable",
    SUPABASE_URL,
};

/** A JWT-shaped token whose payload names an OAuth client. */
const TOKEN = `header.${btoa(JSON.stringify({ client_id: "client-1" }))}.sig`;

let requestCount = 0;

/** Lets the fire-and-forget `logAction` call settle. */
async function flushLog() {
    await new Promise((resolve) => setTimeout(resolve, 0));
}

function mcpRequest(
    body: unknown,
    init: { headers?: Record<string, string>; ip?: string } = {}
) {
    return new Request("https://mcp.example.test/mcp", {
        body: typeof body === "string" ? body : JSON.stringify(body),
        headers: {
            Accept: "application/json, text/event-stream",
            Authorization: `Bearer ${TOKEN}`,
            "CF-Connecting-IP": init.ip ?? `10.0.0.${++requestCount}`,
            "Content-Type": "application/json",
            Origin: "https://inspector.example.test",
            ...init.headers,
        },
        method: "POST",
    });
}

/**
 * Each request comes from its own IP and user, so the per-isolate fallback
 * rate limiters never carry hits from one case into another.
 */
function signedIn(userId = `user-${++requestCount}`) {
    fake.claims = {
        email: "ada@example.test",
        iss: `${SUPABASE_URL}/auth/v1`,
        role: "authenticated",
        sub: userId,
    };
}

function toolCall(name: string, arguments_: Record<string, unknown> = {}) {
    return {
        id: 1,
        jsonrpc: "2.0",
        method: "tools/call",
        params: { arguments: arguments_, name },
    };
}

beforeEach(() => {
    fake.claims = null;
    fake.rpcs = [];
});

describe("MCP worker HTTP entry: authorization", () => {
    it("answers a request without a bearer token with 401 and the OAuth metadata link", async () => {
        signedIn();
        const response = await worker.fetch(
            mcpRequest(toolCall("whoami"), { headers: { Authorization: "" } }),
            ENV
        );

        expect(response.status).toBe(401);
        expect(response.headers.get("WWW-Authenticate")).toContain(
            'resource_metadata="https://mcp.example.test/.well-known/oauth-protected-resource"'
        );
        expect(fake.rpcs).toEqual([]);
    });

    it("answers a request whose token fails verification with 401", async () => {
        fake.claims = null;
        const response = await worker.fetch(
            mcpRequest(toolCall("whoami")),
            ENV
        );

        expect(response.status).toBe(401);
        expect(fake.rpcs).toEqual([]);
    });

    it("answers a token issued by another auth server with 401", async () => {
        signedIn();
        fake.claims = { ...fake.claims, iss: "https://evil.example.test" };
        const response = await worker.fetch(
            mcpRequest(toolCall("whoami")),
            ENV
        );

        expect(response.status).toBe(401);
    });

    it("runs a tool for a verified token as that user", async () => {
        signedIn("user-ada");
        const response = await worker.fetch(
            mcpRequest(toolCall("whoami")),
            ENV
        );
        const body = (await response.json()) as {
            result: { content: { text: string }[] };
        };

        expect(response.status).toBe(200);
        expect(JSON.parse(body.result.content[0]!.text)).toEqual({
            client_id: "client-1",
            email: "ada@example.test",
            user_id: "user-ada",
        });
    });
});

describe("MCP worker HTTP entry: rate limits", () => {
    it("answers 429 with Retry-After when the IP limiter refuses", async () => {
        signedIn();
        const response = await worker.fetch(mcpRequest(toolCall("whoami")), {
            ...ENV,
            MCP_IP_LIMITER: { limit: async () => ({ success: false }) },
        });

        expect(response.status).toBe(429);
        expect(response.headers.get("Retry-After")).toBe("60");
        expect(fake.rpcs).toEqual([]);
    });

    it("answers 429 when the user limiter refuses a verified user", async () => {
        signedIn();
        const keys: string[] = [];
        const response = await worker.fetch(mcpRequest(toolCall("whoami")), {
            ...ENV,
            MCP_IP_LIMITER: { limit: async () => ({ success: true }) },
            MCP_USER_LIMITER: {
                limit: async ({ key }) => {
                    keys.push(key);
                    return { success: false };
                },
            },
        });

        expect(response.status).toBe(429);
        expect(keys).toEqual([`user:${fake.claims!.sub as string}`]);
    });

    it("falls back to the in-memory window when the binding errors: the 121st request from one IP in a minute is refused", async () => {
        const ip = `10.1.0.${++requestCount}`;
        const environment: McpEnv = {
            ...ENV,
            MCP_IP_LIMITER: {
                limit: async () => {
                    throw new Error("binding down");
                },
            },
        };
        const statuses: number[] = [];
        for (let index = 0; index < 121; index++) {
            const response = await worker.fetch(
                new Request("https://mcp.example.test/", {
                    headers: { "CF-Connecting-IP": ip },
                }),
                environment
            );
            statuses.push(response.status);
        }

        expect(statuses.slice(0, 120).every((status) => status === 200)).toBe(
            true
        );
        expect(statuses[120]).toBe(429);
    });
});

describe("MCP worker HTTP entry: body limit", () => {
    it("answers 413 to a body over the cap without running the tool", async () => {
        signedIn();
        const body = JSON.stringify(
            toolCall("whoami", { padding: "x".repeat(MAX_MCP_BODY_BYTES) })
        );
        const response = await worker.fetch(mcpRequest(body), ENV);
        await flushLog();

        expect(response.status).toBe(413);
        expect(await response.json()).toEqual({ error: "payload_too_large" });
        expect(fake.rpcs).toEqual([]);
    });
});

describe("MCP worker HTTP entry: CORS", () => {
    it("answers a preflight with 204 and the allowed methods and headers for the caller's Origin", async () => {
        const response = await worker.fetch(
            new Request("https://mcp.example.test/mcp", {
                headers: {
                    "Access-Control-Request-Method": "POST",
                    Origin: "https://inspector.example.test",
                },
                method: "OPTIONS",
            }),
            ENV
        );

        expect(response.status).toBe(204);
        expect(response.headers.get("Access-Control-Allow-Origin")).toBe(
            "https://inspector.example.test"
        );
        expect(response.headers.get("Access-Control-Allow-Methods")).toContain(
            "POST"
        );
        expect(response.headers.get("Access-Control-Allow-Headers")).toContain(
            "Authorization"
        );
    });

    it("exposes WWW-Authenticate on a 401 so a browser client can start OAuth", async () => {
        const response = await worker.fetch(
            mcpRequest(toolCall("whoami"), { headers: { Authorization: "" } }),
            ENV
        );

        expect(response.headers.get("Access-Control-Allow-Origin")).toBe(
            "https://inspector.example.test"
        );
        expect(response.headers.get("Access-Control-Expose-Headers")).toContain(
            "WWW-Authenticate"
        );
    });
});

describe("MCP worker HTTP entry: action log", () => {
    it("logs a successful tool call with the tool name and OAuth client", async () => {
        signedIn();
        await worker.fetch(mcpRequest(toolCall("whoami")), ENV);
        await flushLog();

        expect(fake.rpcs).toEqual([
            {
                args: {
                    p_client_id: "client-1",
                    p_error_code: undefined,
                    p_resource_id: undefined,
                    p_resource_type: undefined,
                    p_success: true,
                    p_tool_name: "whoami",
                },
                fn: "log_mcp_action",
            },
        ]);
    });

    it.each([
        {
            arguments_: { project_id: "not-a-uuid" },
            case: "refused arguments (JSON-RPC error)",
        },
        {
            // The mocked client has no `from`, so the tool itself throws.
            arguments_: { project_id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa" },
            case: "a tool that throws (result.isError)",
        },
    ])("logs a tool call with $case as tool_error", async ({ arguments_ }) => {
        signedIn();
        const logged = vi.spyOn(console, "error").mockImplementation(() => {});
        try {
            await worker.fetch(
                mcpRequest(toolCall("list_boards", arguments_)),
                ENV
            );
            await flushLog();
        } finally {
            logged.mockRestore();
        }

        expect(fake.rpcs).toEqual([
            expect.objectContaining({
                args: expect.objectContaining({
                    p_error_code: "tool_error",
                    p_success: false,
                    p_tool_name: "list_boards",
                }),
                fn: "log_mcp_action",
            }),
        ]);
    });

    it("does not log a call to a tool that does not exist", async () => {
        signedIn();
        await worker.fetch(mcpRequest(toolCall("explode")), ENV);
        await flushLog();

        expect(fake.rpcs).toEqual([]);
    });

    it("does not log a request that is not a tool call", async () => {
        signedIn();
        await worker.fetch(
            mcpRequest({ id: 1, jsonrpc: "2.0", method: "tools/list" }),
            ENV
        );
        await flushLog();

        expect(fake.rpcs).toEqual([]);
    });
});
