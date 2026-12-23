// Must evaluate first: it captures `?code=` before Supabase strips it, so it
// is imported on its own rather than through the `@/features/auth` barrel.
// eslint-disable-next-line no-restricted-imports
import "@/features/auth/lib/oauth-boot-snapshot";
import { MotionConfig } from "motion/react";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "react-loading-skeleton/dist/skeleton.css";

import "./styles/index.css";
import { AuthProvider } from "@/features/auth";
import { initTheme } from "@/shared/lib/theme";

import { AppRouter } from "./app-router";
import { i18nReady } from "./i18n";
import { queryClient } from "./router";

initTheme();

const rootElement = document.querySelector("#root");

if (!rootElement) {
    throw new Error("Root element not found");
}

// The first render waits for the UI language's text (TASK-211); until then
// the prerendered page, or the shell, stays on screen. Not a top-level
// await: that turns off Rolldown's chunk optimizations for the whole graph.
// eslint-disable-next-line unicorn/prefer-top-level-await
void i18nReady.then(() => {
    createRoot(rootElement).render(
        <StrictMode>
            {/* With "reduce motion" on, motion jumps position, size and
                transform to their end; opacity still fades. */}
            <MotionConfig reducedMotion="user">
                <AuthProvider queryClient={queryClient}>
                    <AppRouter />
                </AuthProvider>
            </MotionConfig>
        </StrictMode>
    );
});
