# The List's query language reads into the condition list, grouped by OR

The List's JQL mode (STORY-330) does not store or send its text. The text is
parsed against what the Project holds now into the same structure the chips
edit — the conditions (with ids), the text and the sort — plus one new part,
a grouping that joins conditions and the text by AND / OR in brackets. The
text shown in the box is printed back from that structure.

## Decision

- **Grouping over the flat list.** `ListQuery.where` holds groups whose items
  are condition indexes, the text, or groups. It is set only when an OR is in
  it: a query of ANDs alone is the flat list the chips show, as before.
- **URL and Saved filters: a new key `w`** (`or(0,and(1,t))`) next to `c`.
  Old URLs and Saved filters without `w` read as AND, unchanged.
  `saved_filter_query_is_valid` takes the key.
- **RPC: `p_where jsonb`** on `list_query_tasks`, null meaning all by AND.
  `list_where_sql` turns it into SQL over the row's condition results; only
  integers it parsed and fixed words go into that SQL. The Guest twin reads
  it the same way.
- **Names resolve when the text is read.** A value names ids at that moment:
  `me` is saved as the viewer, as the pinned Assignee picker does; a renamed
  Label still matches, a deleted one is struck and not applied, as for chips.
  A name several things share (two Boards' "Sprint 1") names all of them.

## Rejected

- **Store the JQL text** (`q=` in the URL, the text in Saved filters, a parser
  in SQL). Two parsers to keep alike (SQL and the Guest twin), names that
  break on a rename, and no answer for what chips show for a text.
- **Expand OR into several condition lists (DNF).** Brackets grow it
  exponentially, and the RPC would run once per list.
- **A dynamic `me`** (each viewer of a team filter sees their own Tasks).
  The pinned picker already saves Me as the person; two meanings of one word
  would confuse a filter shared between modes.
