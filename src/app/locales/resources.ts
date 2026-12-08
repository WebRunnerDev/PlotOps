import aboutEn from "./about/en.json";
import aboutRu from "./about/ru.json";
import authEn from "./auth/en.json";
import authRu from "./auth/ru.json";
import boardEn from "./board/en.json";
import boardRu from "./board/ru.json";
import commandEn from "./command/en.json";
import commandRu from "./command/ru.json";
import commonEn from "./common/en.json";
import commonRu from "./common/ru.json";
import dashboardEn from "./dashboard/en.json";
import dashboardRu from "./dashboard/ru.json";
import homeEn from "./home/en.json";
import homeRu from "./home/ru.json";
import legalEn from "./legal/en.json";
import legalRu from "./legal/ru.json";
import whatsNewEn from "./whatsNew/en.json";
import whatsNewRu from "./whatsNew/ru.json";

/** Every locale bundle, by language and namespace. `src/app/i18n.ts` loads them. */
export const resources = {
    en: {
        about: aboutEn,
        auth: authEn,
        board: boardEn,
        command: commandEn,
        common: commonEn,
        dashboard: dashboardEn,
        home: homeEn,
        legal: legalEn,
        whatsNew: whatsNewEn,
    },
    ru: {
        about: aboutRu,
        auth: authRu,
        board: boardRu,
        command: commandRu,
        common: commonRu,
        dashboard: dashboardRu,
        home: homeRu,
        legal: legalRu,
        whatsNew: whatsNewRu,
    },
};

export const namespaces = [
    "about",
    "auth",
    "board",
    "command",
    "common",
    "dashboard",
    "home",
    "legal",
    "whatsNew",
] as const;

export type Namespace = (typeof namespaces)[number];
