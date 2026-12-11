import { describe, expect, it } from "vitest";

import { splitSnippetHits } from "./list-snippet";

describe("splitSnippetHits", () => {
    it("marks every place the text stands in the snippet, in any case", () => {
        expect(
            splitSnippetHits("Invoice sent; the invoice is paid", "INVOICE")
        ).toEqual([
            { hit: true, text: "Invoice" },
            { hit: false, text: " sent; the " },
            { hit: true, text: "invoice" },
            { hit: false, text: " is paid" },
        ]);
    });

    it("marks the words a Russian word form of the text starts when the text itself is not there", () => {
        expect(
            splitSnippetHits("Релиз ждёт & подписи юриста", "юристу")
        ).toEqual([
            { hit: false, text: "Релиз ждёт & подписи " },
            { hit: true, text: "юриста" },
        ]);
    });

    it("marks no word form for a key-shaped text", () => {
        expect(splitSnippetHits("Blocked on TASK-8", "TASK-7")).toEqual([
            { hit: false, text: "Blocked on TASK-8" },
        ]);
    });

    it("leaves a snippet with no hit as one plain part", () => {
        expect(splitSnippetHits("Nothing to see", "invoice")).toEqual([
            { hit: false, text: "Nothing to see" },
        ]);
    });
});
