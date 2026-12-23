import { useEffect, useState } from "react";

import {
    typedText,
    TYPING_MS_PER_CHAR,
    type TypingPhase,
} from "../lib/typed-text";
import { useStillScene } from "./use-still-scene";

/**
 * The part of `text` a typing chat line shows, one character per tick while
 * `phase` is "typing"; each new "typing" phase starts from the first
 * character. In a still scene (reduced motion, the prerender) the line is
 * whole and runs no timer.
 */
export function useTypedText(text: string, phase: TypingPhase): string {
    const still = useStillScene();
    const typing = phase === "typing" && !still;
    const [count, setCount] = useState(0);
    const [wasTyping, setWasTyping] = useState(typing);
    if (typing !== wasTyping) {
        setWasTyping(typing);
        setCount(0);
    }

    useEffect(() => {
        if (!typing || count >= text.length) return;
        const timer = setTimeout(() => {
            setCount((typed) => typed + 1);
        }, TYPING_MS_PER_CHAR);
        return () => {
            clearTimeout(timer);
        };
    }, [count, text.length, typing]);

    return typedText(text, still ? "done" : phase, count);
}
