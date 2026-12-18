import aboutRu from "./about/ru.json";
import authRu from "./auth/ru.json";
import boardRu from "./board/ru.json";
import commandRu from "./command/ru.json";
import commonRu from "./common/ru.json";
import dashboardRu from "./dashboard/ru.json";
import homeRu from "./home/ru.json";
import legalRu from "./legal/ru.json";
import whatsNewRu from "./whatsNew/ru.json";

/**
 * Every namespace of the ru UI text. Its own chunk: `load-locale.ts`
 * imports it when the app shows ru (TASK-211).
 */
export const bundle = {
    about: aboutRu,
    auth: authRu,
    board: boardRu,
    command: commandRu,
    common: commonRu,
    dashboard: dashboardRu,
    home: homeRu,
    legal: legalRu,
    whatsNew: whatsNewRu,
};
