// Must evaluate first: it captures `?code=` before Supabase strips it, so it
// is imported on its own rather than through the `@/features/auth` barrel.
// eslint-disable-next-line no-restricted-imports
import "@/features/auth/lib/oauth-boot-snapshot";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "react-loading-skeleton/dist/skeleton.css";

import "./styles/index.css";
import "./i18n";
import { AuthProvider } from "@/features/auth";
import { initTheme } from "@/shared/lib/theme";

import { AppRouter } from "./app-router";
import { queryClient } from "./router";

initTheme();

const rootElement = document.querySelector("#root");

if (!rootElement) {
    throw new Error("Root element not found");
}

createRoot(rootElement).render(
    <StrictMode>
        <AuthProvider queryClient={queryClient}>
            <AppRouter />
        </AuthProvider>
    </StrictMode>
);
