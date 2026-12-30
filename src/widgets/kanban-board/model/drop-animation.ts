import {
    defaultDropAnimationSideEffects,
    type DropAnimation,
} from "@dnd-kit/core";

/** How a dropped card or column settles; its source stays faded meanwhile. */
export const dropAnimation: DropAnimation = {
    duration: 220,
    easing: "cubic-bezier(0.2, 0, 0, 1)",
    sideEffects: defaultDropAnimationSideEffects({
        styles: {
            active: { opacity: "0.4" },
        },
    }),
};
