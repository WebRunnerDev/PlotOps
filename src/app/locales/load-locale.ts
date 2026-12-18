import { APP_LOCALES, type AppLocale } from "@/shared/lib/app-locale";

import type { Namespace } from "./namespaces";

type Bundle = Record<Namespace, Record<string, unknown>>;

const importers: Record<AppLocale, () => Promise<{ bundle: Bundle }>> = {
    en: () => import("./en"),
    ru: () => import("./ru"),
};

const loading = new Map<AppLocale, Promise<Bundle>>();

/**
 * One language's UI text, from its own chunk, so the entry carries no
 * locale JSON (TASK-211). A failed fetch is forgotten, so the next call
 * asks the network again. A language outside `APP_LOCALES` has no text.
 */
export async function loadLocale(
    language: string
): Promise<Bundle | undefined> {
    const locale = APP_LOCALES.find((item) => item === language);
    if (!locale) return;
    let pending = loading.get(locale);
    if (!pending) {
        pending = importers[locale]().then(
            (module) => module.bundle,
            (error: unknown) => {
                loading.delete(locale);
                throw error;
            }
        );
        loading.set(locale, pending);
    }
    return pending;
}
