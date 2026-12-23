import type { Locator, Page } from "@playwright/test";

// Rule: an e2e test reads a box, a position or a scroll offset only once the
// page holds still: after `animationsFinished` on what opens with an
// animation, or after `expect.poll` sees the value stop changing. Read
// earlier, it passes on a fast machine and fails on a CI runner (TASK-297).

/**
 * Waits for the page to paint twice. Work an input queued (React's commit and
 * effects, a router navigation, a store update) runs before that, so a check
 * that something did NOT happen (no drawer, no `?task=`) can follow it instead
 * of a fixed `waitForTimeout`. Work behind a network request is not covered:
 * wait for that request first.
 */
export async function afterNextPaint(page: Page): Promise<void> {
    await page.evaluate(
        () =>
            new Promise<void>((resolve) => {
                requestAnimationFrame(() => {
                    requestAnimationFrame(() => {
                        setTimeout(resolve, 0);
                    });
                });
            })
    );
}

/** Waits for the element's CSS animations (an open zoom or slide) to end. */
export async function animationsFinished(locator: Locator): Promise<void> {
    await locator.evaluate((element) =>
        Promise.all(
            element
                .getAnimations({ subtree: true })
                .map((animation) => animation.finished)
        )
    );
}
