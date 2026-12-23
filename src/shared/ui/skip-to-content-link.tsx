import type { MouseEvent } from "react";

import { useTranslation } from "react-i18next";

/**
 * First stop of the Tab order: jumps past the top bar to the page's
 * `<main>`. Sits above the viewport until it has keyboard focus.
 */
export function SkipToContentLink({ targetId }: { targetId: string }) {
    const { t } = useTranslation("common");

    // Focus the target ourselves: a bare `#id` hash would go through the
    // router's history and add an entry. The target is focusable only for
    // this jump: a lasting tabindex would let any click on page text focus
    // it and send the next Tab back to the top of the page.
    const skip = (event: MouseEvent<HTMLAnchorElement>) => {
        event.preventDefault();
        const target = document.querySelector<HTMLElement>(`#${targetId}`);
        if (!target) return;
        target.setAttribute("tabindex", "-1");
        target.addEventListener(
            "blur",
            () => target.removeAttribute("tabindex"),
            { once: true }
        );
        target.focus();
    };

    return (
        <a
            className="fixed top-2 left-2 z-100 -translate-y-[200%] border border-primary/25 bg-background px-3 py-2 text-ui font-medium shadow-sm focus-visible:translate-y-0 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
            href={`#${targetId}`}
            onClick={skip}
        >
            {t("skipToContent")}
        </a>
    );
}
