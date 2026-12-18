import { bundle as en } from "./en";
import { bundle as ru } from "./ru";

export { type Namespace, namespaces } from "./namespaces";

/**
 * Every locale bundle, by language and namespace, for tests and the SSG
 * build. The app loads one language at a time (`load-locale.ts`).
 */
export const resources = { en, ru };
