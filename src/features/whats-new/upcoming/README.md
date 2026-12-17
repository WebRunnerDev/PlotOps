# Upcoming What's new notes

Notes for the next release, waiting to ship. A PR that changes something users
notice adds one JSON file here (any name, e.g. `task-peek.json`). One file per
PR, so parallel PRs never conflict.

```json
{
    "changes": [
        {
            "kind": "new",
            "en": "Task Peek opens a Task without leaving the page.",
            "ru": "Быстрый просмотр открывает задачу, не уводя со страницы."
        }
    ]
}
```

- `kind`: `new`, `improved` or `fixed`.
- `en` and `ru` are both required: one sentence each, in product terms (Task,
  Board, Sprint — see `CONTEXT.md`), about what a person can now do.
- Rule: a term is spelled as `CONTEXT.md` spells it, case included, and a
  field, button or page is named exactly as the UI names it, in RU in «»
  (copy the locale string): «Тип задачи», not «Тип», when the picker says
  «Тип задачи». `whats-new.test.ts` checks the one sentence; the names are
  the PR's to check (`docs/review-patterns.md`, "What's New note breaks
  README format").
- Optional `title` and `summary` (`{ "en": …, "ru": … }`) name a big release;
  without them the page titles the release by its version.

On release, the bot moves every file here into
`../data/releases.json` under the new version and deletes them. Process:
`docs/RELEASING.md`.
