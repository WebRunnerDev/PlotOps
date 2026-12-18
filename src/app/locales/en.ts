import aboutEn from "./about/en.json";
import authEn from "./auth/en.json";
import boardEn from "./board/en.json";
import commandEn from "./command/en.json";
import commonEn from "./common/en.json";
import dashboardEn from "./dashboard/en.json";
import homeEn from "./home/en.json";
import legalEn from "./legal/en.json";
import whatsNewEn from "./whatsNew/en.json";

/**
 * Every namespace of the en UI text. Its own chunk: `load-locale.ts`
 * imports it when the app shows en (TASK-211).
 */
export const bundle = {
    about: aboutEn,
    auth: authEn,
    board: boardEn,
    command: commandEn,
    common: commonEn,
    dashboard: dashboardEn,
    home: homeEn,
    legal: legalEn,
    whatsNew: whatsNewEn,
};
