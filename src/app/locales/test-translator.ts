import { createInstance } from "i18next";

import { type Namespace, resources } from "./resources";

/**
 * For tests only: a `t` bound to one language and namespace, on its own
 * i18next instance. The app's instance (`src/app/i18n.ts`) needs a browser,
 * and switching it would leak the language into other tests.
 */
export function localeTranslator(lng: "en" | "ru", namespace: Namespace) {
    const instance = createInstance();
    void instance.init({
        defaultNS: namespace,
        initAsync: false,
        lng,
        resources,
    });
    return (key: string, options?: Record<string, unknown>): string =>
        instance.t(key, options);
}
