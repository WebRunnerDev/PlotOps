# Changelog

Technical log of every release, written by release-please from Conventional
Commits. The user-facing story lives on the **What's new** page
(`/whats-new`, notes in `src/features/whats-new/`).

## [1.10.0](https://github.com/WebRunnerDev/PlotOps/compare/v1.9.1...v1.10.0) (2026-12-23)


### Features

* a bar under the top bar says when the app is offline, so a paused page reads as waiting, not broken (TASK-319) ([37d2f6f](https://github.com/WebRunnerDev/PlotOps/commit/37d2f6f361eebed565b321d3cd22640d9d15f076))
* a Team switcher next to the Team crumb moves to another Team or creates one, as the Project switcher does (TASK-357) ([a4a97fe](https://github.com/WebRunnerDev/PlotOps/commit/a4a97feaf125ebc8844e1c4a8ea72b272d4e27a5))
* About PlotOps opens without signing in, is prerendered and in the sitemap (TASK-360) ([a52cd11](https://github.com/WebRunnerDev/PlotOps/commit/a52cd111d2651519a9691b16e2460505b4b3ce6b))
* About shows an AI agent working PlotOps over MCP, with an animated scene; the demo home links to it (TASK-354) ([4039b7c](https://github.com/WebRunnerDev/PlotOps/commit/4039b7c7a7e8034a77aeecc99d300674db28bd01))
* Backlog rows move from the keyboard between Sprints, the Backlog and Epics: Space on a row's title picks it up, the arrow keys move it, Space drops it; the narrow-screen card gets its own drag id, so its drag starts where the card is, not at the hidden table row (TASK-255) ([76f3001](https://github.com/WebRunnerDev/PlotOps/commit/76f300101c34fc29c2b9bdeb7e6a356df92f9ad7))
* Board cards and statuses move from the keyboard: Space on a card's title or a status handle picks it up, the arrow keys move it, Space drops it, Escape cancels; Enter still opens the Task; the drag instructions and announcements are translated (TASK-255) ([3595202](https://github.com/WebRunnerDev/PlotOps/commit/3595202bce8a874f1655832704ca15a067748910))
* check MCP tool input against one zod schema per tool (TASK-234) ([e653fba](https://github.com/WebRunnerDev/PlotOps/commit/e653fba49dc16099ea7a5882b87c752dfbd4f500))
* editors are named textboxes; e2e find them by role, not .ProseMirror (TASK-361) ([97ace3f](https://github.com/WebRunnerDev/PlotOps/commit/97ace3f8ccd8a1d2f65480b265d6cad5d571fb34))
* every focus ring 3px of the ring colour at half strength, as DESIGN.md says; ESLint keeps ring-2 out (TASK-256) ([08bac60](https://github.com/WebRunnerDev/PlotOps/commit/08bac6056cacc582911c8e0844fc55536cac3832))
* get_guide MCP tool explains how PlotOps works (TASK-362) ([7fed253](https://github.com/WebRunnerDev/PlotOps/commit/7fed25350a08e71831d9342dc1b43bc004cd6d92))
* GitHub API responses are checked against schemas; an unexpected shape is a clear error naming the path and fields instead of undefined in the UI (TASK-237) ([b9def38](https://github.com/WebRunnerDev/PlotOps/commit/b9def3863b57eb1fc2da51fa4e8b1e38777cc2d5))
* hover-only buttons show on touch screens, and a lint rule keeps new ones from hiding there (TASK-285) ([4359de6](https://github.com/WebRunnerDev/PlotOps/commit/4359de6f81469fde28b50e2d2a18ad226d09f1b8))
* **mcp:** get_task hands an agent every kind of Task content (TASK-356) ([45ff9fc](https://github.com/WebRunnerDev/PlotOps/commit/45ff9fcb109010f3712a6f9b7c003195bafc77fc))
* name every search field and Select by a label, not only a placeholder (TASK-286) ([0e1fcde](https://github.com/WebRunnerDev/PlotOps/commit/0e1fcdea02b6fc291dc6ec5f9347b2e8dec5ea3f))
* one main landmark after the top bar, with a Skip to content link (TASK-287) ([9679448](https://github.com/WebRunnerDev/PlotOps/commit/9679448fcb7dbb996e0804d3b16df62a847858fc))
* respect reduced motion app-wide via MotionConfig; chart value animations hold still (TASK-284) ([341a8f0](https://github.com/WebRunnerDev/PlotOps/commit/341a8f0ba22c8e5621893de7c70b53d75360cd28))
* Show as table under the sprint burndown and burnup chart (TASK-289) ([e27d8a5](https://github.com/WebRunnerDev/PlotOps/commit/e27d8a5d375a46f4818b31353b76759d57b68cf4))
* strict tsconfig flags (unchecked index access, implicit returns, override) and strict node config; app code no longer sees node types, tests get them from tsconfig.app.test.json; moving a Label reports moved, duplicate or unchanged instead of success when nothing moved (TASK-260) ([7ec3de2](https://github.com/WebRunnerDev/PlotOps/commit/7ec3de21fa4b2e949ed2335bc33566535fa07cd5))
* the MCP section on About becomes the page's lead moment: a large heading over an outlined MCP, capabilities with their tools, and a scene where the ask types itself, each tool call goes out and returns, and the Board counts the moving Task; the scene plays only on screen (TASK-354) ([d63ef4d](https://github.com/WebRunnerDev/PlotOps/commit/d63ef4d8d088b3f18e5714c7cd08c5bfe76113d2))


### Bug Fixes

* a Backlog row keeps its cell content while it is dragged: cells are called, not mounted as components, so a new Estimate handler on drag start no longer replaces them and the release click keeps its target (BUG-208) ([c3a7460](https://github.com/WebRunnerDev/PlotOps/commit/c3a7460046194d6de8ddcf7f387005d9ab096a2b))
* a Backlog row picked up near the viewport edge and let go where it was stays in its Sprint: the page auto-scrolls only once the pointer has moved 24 px from where the drag began (BUG-208) ([18791dc](https://github.com/WebRunnerDev/PlotOps/commit/18791dc4e0f6c5508e80c6c79bbee25746cae45e))
* a Backlog row taken toward the edge until the page scrolls and brought back where it was picked up stays in its Sprint: auto-scroll is on only while the pointer is more than 24 px from its start spot on screen, so it stops when the pointer comes back instead of scrolling the page to its end; the edge e2e sets its viewport and scrolls the row into the band once the page holds still, as it did not load there in CI (BUG-208) ([8b9d867](https://github.com/WebRunnerDev/PlotOps/commit/8b9d8670127aabd08a85b51a386b1a8dc6592ecd))
* a dead session on /about is signed out and gets the public page instead of /sign-in; (main) still sends it to /sign-in, and the seam test checks the gate call, not its exact text (TASK-360) ([08791ee](https://github.com/WebRunnerDev/PlotOps/commit/08791ee0f21ced4dd9b587fe0bd992ecc56d2947))
* a keyboard drag back where it began says so; a drag of several selected Tasks names the dragged one and how many more; a status handle has its own drag instructions, and the Task instructions say what Up/Down and Left/Right do and that Tab also cancels; drag copy spells Task, Sprint, Backlog and Epic as CONTEXT.md does, and the locales test header states that rule (TASK-255) ([7d7ede2](https://github.com/WebRunnerDev/PlotOps/commit/7d7ede2f4a1e29a775ce8513f479096f2f60356a))
* a read-only editor stays a named textbox, marked read-only (TASK-361) ([a9a9bc7](https://github.com/WebRunnerDev/PlotOps/commit/a9a9bc798be2985bf06234caeaa182b236cf7e0e))
* a Team membership change refreshes only that Team's Projects and the Project lists, not every Project cache; drop the unused Project my-membership key (TASK-203) ([22e3153](https://github.com/WebRunnerDev/PlotOps/commit/22e3153939fb4827da5e89ec5cea9ef7ce5bed0c))
* after a keyboard drop into another column or Sprint, focus is back on the card's open button or the row's title; ArrowLeft and ArrowRight on the Board go to another column, not to the next card down; Escape that cancels a drag keeps the Board selection; the Backlog row and the Board card cancel the Space key up click through one shouldCancelOpenKeyUpClick in shared/lib/keyboard-drag (TASK-255) ([8ebea5d](https://github.com/WebRunnerDev/PlotOps/commit/8ebea5d5b12c03c868ae6ebefc4a0d91651418a7))
* an aborted or dropped GitHub request keeps its own error instead of 'body is not JSON'; commit search does not retry an answer of an unexpected shape; comments name tsconfig.app.test.json and the PR state exception; review patterns for PR [#638](https://github.com/WebRunnerDev/PlotOps/issues/638) (TASK-237) ([9931fbd](https://github.com/WebRunnerDev/PlotOps/commit/9931fbddc05819ab4ca51b485133f37a84c642ae))
* Board not found keeps the page header with the Board switcher on Sprints, Backlog and the Board (TASK-318) ([e387f2c](https://github.com/WebRunnerDev/PlotOps/commit/e387f2c4056dd9f685bca62d16252f73332c6fa1))
* burndown table reads the chart's points, the day-one cliff included (TASK-289) ([9250a63](https://github.com/WebRunnerDev/PlotOps/commit/9250a638f945be810da7168b548f8e73c06c6ca9))
* columns still loading or failed read as that, not as no columns: blockers unknown, picker waits to hide Done Tasks, List waits (TASK-322) ([0ed7b18](https://github.com/WebRunnerDev/PlotOps/commit/0ed7b18d932254a6c5aba8c5907fd6e62c3ceff2))
* ConfirmDialog holds both buttons while an async confirm runs, so a double click can't repeat a column, Label or Custom field delete; the lint ban covers relative paths, [@base-ui](https://github.com/base-ui) and the shadcn barrel; tighter seam and test titles (TASK-276) ([ec7a99a](https://github.com/WebRunnerDev/PlotOps/commit/ec7a99aab59e789db8f0479032337e0414ce7807))
* correct get_guide facts on deleting Tasks and Projects (TASK-362) ([59f7d5f](https://github.com/WebRunnerDev/PlotOps/commit/59f7d5ff496908b764109f118795cb1b48d366a9))
* focus ring ESLint selectors as String.raw (TASK-256) ([5696303](https://github.com/WebRunnerDev/PlotOps/commit/5696303109fe67b23eec612c90fc76a5c6e24830))
* main takes focus only for the skip, so a click on page text keeps the Tab position (TASK-287) ([8c4d0aa](https://github.com/WebRunnerDev/PlotOps/commit/8c4d0aa239be290dbb3fed8009837d76d3e32a26))
* MCP input refusal names a number field or a union honestly (TASK-234) ([14e9556](https://github.com/WebRunnerDev/PlotOps/commit/14e95564245405c051adfcf1d55f66e37b15670c))
* **mcp:** page get_task comments and clip every long text (TASK-356) ([60b67b8](https://github.com/WebRunnerDev/PlotOps/commit/60b67b89e0cb6559fcafef8f17d2848bf4262d80))
* notification metadata is checked by kind with zod instead of cast blindly; a malformed row keeps only its well-formed Actor and source, and readers take it as its kind's shape (TASK-233) ([3ae94ec](https://github.com/WebRunnerDev/PlotOps/commit/3ae94ec2194fcf94b379c938682baf3cdecb7276))
* on the Board, ArrowUp and ArrowDown keep a card picked up from the keyboard in its own column; at the end of a short column it stays instead of moving to the nearest card in the next column and changing status (TASK-255) ([62a5a64](https://github.com/WebRunnerDev/PlotOps/commit/62a5a64cc03cde91af25533d9db584e3c3edf5f5))
* on touch the selection checkbox takes the type icon's place, a tap near it toggles it, and a quick select-and-clear no longer opens the card; the What's New note names the buttons as the UI does (TASK-285) ([28b138c](https://github.com/WebRunnerDev/PlotOps/commit/28b138c862ed7587a3056d3245b39aea88eb34b5))
* public About keeps its header outside the one main landmark and has a skip link; a failed demo start shows at the top of the page, focused; the header's controls line up and share the app top bar's frame (TASK-360) ([32355b3](https://github.com/WebRunnerDev/PlotOps/commit/32355b3065a233287e58090d59311ceb0d1eee84))
* reduced motion drops the zoom and slide of dialogs and menus too (TASK-284) ([72eaeea](https://github.com/WebRunnerDev/PlotOps/commit/72eaeea2a9746053ebcc00730b02280c053e0e36))
* refuse "" in update_task epic_color, sprint_id and parent_id (TASK-234) ([abd4bc0](https://github.com/WebRunnerDev/PlotOps/commit/abd4bc0a7571d81f21747a1ed8ba527e018ab2c9))
* refuse MCP list offset above 10 000 instead of clamping it (TASK-234) ([7986612](https://github.com/WebRunnerDev/PlotOps/commit/798661247a5e4ee2bbfcd57fee92a4adfb3cbdee))
* **seo:** canonicals and the sitemap name the /x/ URL the Worker serves; the redirect stays as prod has it (TASK-358) ([23ca4b4](https://github.com/WebRunnerDev/PlotOps/commit/23ca4b4a43ede41a2fc8016ae15074c56fe1553b))
* **seo:** public pages answer 200 at the URL they name as canonical; the home page is titled for search; robots closes AI training (TASK-358) ([eba7636](https://github.com/WebRunnerDev/PlotOps/commit/eba7636b87111df5eedf25c04084f55ab50944ae))
* task card and CI log rows use the 3px half-strength focus ring; ESLint catches parent-drawn rings and outline-2 (TASK-256) ([51eff34](https://github.com/WebRunnerDev/PlotOps/commit/51eff342907fb7c66ecf103bd3c3dd70ae29bd35))
* Team Tasks lists go stale with every Task write and Realtime Task event, so the page shows each Task as it is now (TASK-240) ([b64d84b](https://github.com/WebRunnerDev/PlotOps/commit/b64d84b246b7c8bb0d2d68e5561a3a2daff34542))
* the Board skeleton leaves room for the scrollbar and wraps in Russian (TASK-365) ([32a4b02](https://github.com/WebRunnerDev/PlotOps/commit/32a4b02c1faf9c1d3d4740cc668db0aa636dbf45))
* the Board's Epic filter hides done Epics with no Task on the Board, keeps one that still has Tasks in the Sprint (BUG-359) ([442e4c0](https://github.com/WebRunnerDev/PlotOps/commit/442e4c0a4ce4bacb85b3c8eb4c1cd6932708e70f))
* the Board's loading skeleton matches the loaded Board (TASK-365) ([90b01c2](https://github.com/WebRunnerDev/PlotOps/commit/90b01c2135b41fa7ef411baadc959907fe21ef9b))
* the Flow tab shows Board not found too, through the Sprints page's load rule (TASK-318) ([78c4f8f](https://github.com/WebRunnerDev/PlotOps/commit/78c4f8f249c25a6a8ee8b7c3f50d9c5ba985ecd6))
* the MCP scene names columns as the demo Board does and keeps its height on phones; review rules for UI names and PR keys (TASK-354) ([167e105](https://github.com/WebRunnerDev/PlotOps/commit/167e105cf4aa274f538b8e172009c4d803afb300))
* the offline notice sticks under the top bar; RU note names the pages as the UI does (TASK-319) ([2a3bbdf](https://github.com/WebRunnerDev/PlotOps/commit/2a3bbdf487cd75d5b4bb48945c52f06c8d6fee40))
* the Task picker waits for the Boards too; link rows look up each status once (TASK-322) ([9d8f85c](https://github.com/WebRunnerDev/PlotOps/commit/9d8f85c927fffeae364b2ec696ed79b9d6ae656a))

## [1.9.1](https://github.com/WebRunnerDev/PlotOps/compare/v1.9.0...v1.9.1) (2026-12-18)


### Bug Fixes

* a delete from the Task drawer hides the Task only once the server deleted it, so a refused delete leaves its dialog visible to screen readers (BUG-350) ([fee6435](https://github.com/WebRunnerDev/PlotOps/commit/fee64357ace5cf26c833ecdc67715ca60cb0f349))
* a demo does not start after the person left sign-in (TASK-221) ([9f079da](https://github.com/WebRunnerDev/PlotOps/commit/9f079da73cc9fd8f6efc694acb2d1253f20da0da))
* a navigation refetches Board data a hover loaded earlier (TASK-213) ([127f96a](https://github.com/WebRunnerDev/PlotOps/commit/127f96aad1a0bf6b75d0b2cd2d7bc58a11435135))
* a Russian visitor downloads the Russian text only (TASK-211) ([c37a416](https://github.com/WebRunnerDev/PlotOps/commit/c37a41693d4e37e7ad8d2beafbbd508497e44946))
* kept card values survive a render React throws away (TASK-209) ([948ea67](https://github.com/WebRunnerDev/PlotOps/commit/948ea67dd3576fa6688f4e5d1e87677474c336e8))
* List value menus grow with their values up to the screen edge, scroll only past it, and no longer cut text or list at the bottom (BUG-352) ([6e54a8e](https://github.com/WebRunnerDev/PlotOps/commit/6e54a8ea6aa5186f26f3c1959d3259a880fff69a))
* one function builds the Notification search vector, and each function it reads says to recompute stored vectors when it changes (TASK-225) ([1617a7d](https://github.com/WebRunnerDev/PlotOps/commit/1617a7d05996e2a47a5e465b343f63f06ccf0252))
* Show more keeps focus and the server paging is tested (TASK-224) ([5ecfe59](https://github.com/WebRunnerDev/PlotOps/commit/5ecfe59f847326edb6818c2095ef021ececdfcdf))
* the board and its tests read a selection drag from one rule (TASK-209) ([8740281](https://github.com/WebRunnerDev/PlotOps/commit/87402810a413e12e4ac5acda3b5b203a30f417ab))
* the code block languages include shell and TOML (TASK-222) ([0e4f75b](https://github.com/WebRunnerDev/PlotOps/commit/0e4f75bd8cde2ad1bc48e7425a1f1e774835fd44))
* the error cover crossfades in over the loading one again (TASK-220) ([aae5891](https://github.com/WebRunnerDev/PlotOps/commit/aae589133692ace886afd0f9acfb36ff48bbd2f6))
* the first peek shows a loading panel; the budget's d3 check reads d3-path (TASK-199) ([b1d115f](https://github.com/WebRunnerDev/PlotOps/commit/b1d115f89558f0fb098d947de729a3a2f0c20cf5))


### Performance Improvements

* a card drag no longer re-renders the other cards (TASK-209) ([5f9139e](https://github.com/WebRunnerDev/PlotOps/commit/5f9139ec36962626d98410f05f81725761908720))
* a Task loads its Comments a page of threads at a time (TASK-224) ([2129915](https://github.com/WebRunnerDev/PlotOps/commit/2129915df676720d68fa69771983e0bac1519d2f))
* Notification search reads a stored tsvector instead of three to_tsvector calls per row (TASK-225) ([24718c5](https://github.com/WebRunnerDev/PlotOps/commit/24718c56f1e7f1a2136b719781356e29f218ead9))
* one commit search per Task across its Repositories (TASK-214) ([325bf72](https://github.com/WebRunnerDev/PlotOps/commit/325bf721d4e9fcdd8ea92ffd383c126a317e650b))
* RLS reads Project and Team access once per statement, Role helpers are one exists query (TASK-212) ([c4e078a](https://github.com/WebRunnerDev/PlotOps/commit/c4e078a01ed8d51b9d392f616666495b0ff1f2d8))
* routes load on intent; the Board route prefetches its data (TASK-213) ([d8462bd](https://github.com/WebRunnerDev/PlotOps/commit/d8462bde7d55146a86f28b46df19984592260c6c))
* the app loads the text of one language at a time (TASK-211) ([2dd3ac2](https://github.com/WebRunnerDev/PlotOps/commit/2dd3ac2891e763a99c338d602b1513d445a44d95))
* the boot screen animates with CSS, so motion leaves the entry (TASK-220) ([fbcaca3](https://github.com/WebRunnerDev/PlotOps/commit/fbcaca36229fab8e1dbdb55bf255b6200705f2ce))
* the editor registers 12 code block languages, not 37 (TASK-222) ([a25f24d](https://github.com/WebRunnerDev/PlotOps/commit/a25f24da7d4788741c1bdf79322d3092556425d4))
* the Guest demo seed and full zod leave the entry (TASK-221) ([e2aee86](https://github.com/WebRunnerDev/PlotOps/commit/e2aee86e8d8975eb666a58aabe0be9a558b802fc))
* the palette and the peek drawer load on first open; entry budget in e2e (TASK-199) ([82e7f28](https://github.com/WebRunnerDev/PlotOps/commit/82e7f28a0d8c5398673af753920377dc6414dbd4))
* the PR diff loads only the grammars it needs (TASK-210) ([7717d68](https://github.com/WebRunnerDev/PlotOps/commit/7717d68e538bce2cb97e31685579e17f090b7b76))
* the Task-key commit search keeps its result and spends less quota (TASK-214) ([f9d6e3d](https://github.com/WebRunnerDev/PlotOps/commit/f9d6e3dad1419656666af036f03773f2bfc4c846))

## [1.9.0](https://github.com/WebRunnerDev/PlotOps/compare/v1.8.0...v1.9.0) (2026-12-17)


### Features

* a Basic / JQL switch on the List query bar: the query as text with suggestions for fields, operators and values, parse errors in words, ORDER BY kept in step with the column headers, and Basic refused with the reason while the text holds an OR or does not parse (STORY-330) ([f1beddd](https://github.com/WebRunnerDev/PlotOps/commit/f1bedddd58a443ba939d5246da2b7c9163e73c72))
* a List bulk action changes every selected Task it can, the way a single edit does, and lists the rest with a reason (STORY-331) ([443608c](https://github.com/WebRunnerDev/PlotOps/commit/443608cbb588c6cfd1389e3628c5724e3b992a68))
* a List bulk edit of 10 Tasks or more asks first, as the Board's archive does, and its result offers Undo, which puts each changed Task back to its own previous value and skips one changed since (STORY-331) ([85fb22a](https://github.com/WebRunnerDev/PlotOps/commit/85fb22a5673b05e4bf37abad1884b7d40b7de70f))
* a List cell edit saves one field the way the Task panel does, shows it on the row at once and puts it back when refused (STORY-332) ([8940a06](https://github.com/WebRunnerDev/PlotOps/commit/8940a06bf1b1efded36956caa72764bd0171e7bf))
* a List row found by a Comment names its author and date and opens the Task on that Comment (STORY-336) ([8b82d02](https://github.com/WebRunnerDev/PlotOps/commit/8b82d02ac12d9ce6b653168185c151280a4ae391))
* click an Assignee, Priority, column, Deadline, Estimate or Labels cell on the List to change it there; a row that leaves the query stays dimmed and marked until the List refreshes (STORY-332) ([9a2e1f5](https://github.com/WebRunnerDev/PlotOps/commit/9a2e1f50a4e71ba0f1849f2ecd39a1a3eeffa324))
* on the List, tick up to 50 rows and change their Assignee, Priority, Labels, column, Sprint or Estimate, or archive them, at once (STORY-331) ([c34b056](https://github.com/WebRunnerDev/PlotOps/commit/c34b0568e1f2cf691034ad507ddba1964e087df3))
* the List query joins conditions by OR and in brackets — in the URL (w), Saved filters, list_query_tasks (p_where) and Guest Mode — and reads and prints as a JQL-style text (STORY-330) ([a2350d8](https://github.com/WebRunnerDev/PlotOps/commit/a2350d8102fe463a2913768947b8d56e608c26cd))


### Bug Fixes

* a Board column mounts only the cards near its visible part (BUG-349) ([81ca318](https://github.com/WebRunnerDev/PlotOps/commit/81ca318747cf8905cb168c4471d8f20d7a90f079))
* a guest Subtask made without a type takes its Parent's Board default (BUG-345) ([10dc6d5](https://github.com/WebRunnerDev/PlotOps/commit/10dc6d500b35b4132a0e58539496d724e4ffa4b3))
* a List bulk action reads each Task's Labels just before its write, plans a Sprint from where the Tasks are now, counts an archive or Label that was already set as unchanged, keeps one progress total and stops retrying gates after a pass where nothing went through (STORY-331) ([c7930af](https://github.com/WebRunnerDev/PlotOps/commit/c7930af7f23203f6a6617461c580f680d3c62e18))
* a List cell edit stops and reruns only the fetches that hold its row, Load more reloads the pages after an edit and shows each Task once, a refused edit restores the row's Updated date, and the cell pickers show load errors and loading (STORY-332) ([2f187da](https://github.com/WebRunnerDev/PlotOps/commit/2f187da0e5e30f874ae57403f23f458dda3401bc))
* a List row's truncated Comment author shows the full name on hover (STORY-336) ([33004a0](https://github.com/WebRunnerDev/PlotOps/commit/33004a0d801154d5ec80f8b5e171d28da905e5eb))
* a long Title no longer makes the Backlog table scroll sideways (BUG-343) ([b92400b](https://github.com/WebRunnerDev/PlotOps/commit/b92400ba4f32be352e1d7a795f05239cdbf764ee))
* a new Subtask starts at its Board's default Task type (BUG-340) ([a2967f8](https://github.com/WebRunnerDev/PlotOps/commit/a2967f84760a85398cffd77fb0cfe43e330a1379))
* a partly ticked checkbox shows a dash instead of a tick (STORY-331) ([25886f2](https://github.com/WebRunnerDev/PlotOps/commit/25886f2d3f7b73fd0908e37f135ad2d3331bbc86))
* a pinned picker names its values through the chips' label rule (STORY-342) ([e13fbe9](https://github.com/WebRunnerDev/PlotOps/commit/e13fbe9b6c48ef7b02c40976d778081471941319))
* a Subtask made without a type takes its Parent's Board default in create_subtask and create_task (BUG-345) ([2c392c8](https://github.com/WebRunnerDev/PlotOps/commit/2c392c87c196659a3ab0d9a90a5f8c7b9514b250))
* a Task status write that RLS lets no row through throws a permission error instead of passing as saved, on the List bulk column move and the Board drag (STORY-331) ([6a4db53](https://github.com/WebRunnerDev/PlotOps/commit/6a4db53bf0599353910d715689a9ca00571b3ee6))
* an empty List says when ticked Done columns clash with Not Done and offers to remove it (STORY-342) ([413095c](https://github.com/WebRunnerDev/PlotOps/commit/413095cd2d17760d029dccd2b1e6fb7796b45745))
* an empty Subtask form closes on a click away after a pick (BUG-340) ([a678d7c](https://github.com/WebRunnerDev/PlotOps/commit/a678d7c73a55cc5034d4dad71e8336d7beb15b1c))
* Backlog columns keep their width beside the flexible Title (BUG-343) ([95cefab](https://github.com/WebRunnerDev/PlotOps/commit/95cefaba30edd94bbbbaebadb1e97cd7e6d67961))
* Board, List and Team Tasks menu triggers share one trigger and count class (STORY-342) ([4b2e6e5](https://github.com/WebRunnerDev/PlotOps/commit/4b2e6e5b62af3965e7d67d0c6db23a1eb83cd34f))
* List pickers wait for the people and offer Retry when they fail to load (STORY-342) ([7184473](https://github.com/WebRunnerDev/PlotOps/commit/71844731a283dc78a9a061fc1abc360d1c869d3a))
* list_query_tasks without a grouping stops at the first failed condition again, and the Guest List refuses a grouping that does not name each condition once, as the RPC does (STORY-330) ([dc7de95](https://github.com/WebRunnerDev/PlotOps/commit/dc7de95485f4b5991bab865a38ff630f091fbf32))
* pick the Subtask type when creating it in the Task drawer (BUG-340) ([b1e1162](https://github.com/WebRunnerDev/PlotOps/commit/b1e11621f7fcd57a3de9a5828fb28f371e0113b8))
* pinned pickers name their fields as Add condition and the chips do (STORY-342) ([3407100](https://github.com/WebRunnerDev/PlotOps/commit/34071004dbab48754ed6f9c3e8505f88a119c4d0))
* source tests read the files the split moved code to; one in-flight predicate (TASK-205) ([35c3e8b](https://github.com/WebRunnerDev/PlotOps/commit/35c3e8bc197385f5de302f8da971443fe99dc4b4))
* the Comments seam test checks the relative time by its output, not by the date-fns call it used to name (STORY-336) ([750909e](https://github.com/WebRunnerDev/PlotOps/commit/750909ed6a19a4c3ace9752d0ea766f577c16b50))
* the JQL box is no keyboard trap: arrows and Tab work the suggestions only after typing or Ctrl+Space, the caret is not snapped back, and &gt;= != &lt;= show without ligatures (STORY-330) ([adc315a](https://github.com/WebRunnerDev/PlotOps/commit/adc315aa25de2eef3e3a192c9a1ee049451e19b0))
* the JQL text reads back as the query it prints: a shared name prints as the id, a gone column or id reads as written, Unassigned stays a value, and a header click cuts only at ORDER BY (STORY-330) ([f8c4d4e](https://github.com/WebRunnerDev/PlotOps/commit/f8c4d4e79150a25d3946f1fe54af729be9e6055b))
* the List bulk bar names its count and clear button as the Board's selection bar does, offers only the selected Tasks' Boards' columns, keeps to one row on a phone, and its result hides on another query, links each key and offers «Select skipped» only when it changes the selection (STORY-331) ([a4ba32a](https://github.com/WebRunnerDev/PlotOps/commit/a4ba32a1d2862eacaf7c9394c1af7bfaeacf2aa7))
* the Task panel fetches the Comments again before it gives up on a Comment the cached list lacks (STORY-336) ([a32cae8](https://github.com/WebRunnerDev/PlotOps/commit/a32cae8a2a55f7017217930dce8b1eaf21a95582))
* the Task panel lands on the focused Comment and keeps it in view while the panel settles (STORY-336) ([9ac8b28](https://github.com/WebRunnerDev/PlotOps/commit/9ac8b282dc928a8e6c33b9a92e45d2720968b205))
* the value filter box focuses itself only with a mouse or trackpad (STORY-342) ([129e138](https://github.com/WebRunnerDev/PlotOps/commit/129e1385bf06876fa4027ff6c0e8ac9e993653cf))
* unticked Checkbox border reaches 3:1 in both themes (BUG-335) ([40cb054](https://github.com/WebRunnerDev/PlotOps/commit/40cb054f6d061c21afec2aee685bf834897adfd0))


### Performance Improvements

* a List next page reuses the first page's Comment search instead of reading every Comment again (TASK-337) ([9fce0ae](https://github.com/WebRunnerDev/PlotOps/commit/9fce0aeb365cacdacbf7ea5404b4d769d6824fb6))

## [1.8.0](https://github.com/WebRunnerDev/PlotOps/compare/v1.7.0...v1.8.0) (2026-12-14)


### Features

* move_project_to_team RPC moves a Project into another Team (TASK-341) ([006fb6c](https://github.com/WebRunnerDev/PlotOps/commit/006fb6c837482b0be0fe2edb808f5035c6b386a7))
* Project settings move a Project to another Team (TASK-341) ([08910cd](https://github.com/WebRunnerDev/PlotOps/commit/08910cdad24d9afdc6e553317521eb8c316f04bc))
* the move confirm names the Project's new address when its slug is taken (TASK-341) ([9105483](https://github.com/WebRunnerDev/PlotOps/commit/9105483f116a9f2d89358ad86ace40be894eafbe))


### Bug Fixes

* a move refused because the caller no longer owns the Project's Team says so (TASK-341) ([ae51ff8](https://github.com/WebRunnerDev/PlotOps/commit/ae51ff85ec9b06d919769e0b28650024a685623e))
* a move refused for lost Admin rights says so; failed-move keys end in Failed (TASK-341) ([98279c3](https://github.com/WebRunnerDev/PlotOps/commit/98279c3c0a69eacdaf599787230421a4657db01e))
* a new Project locks its Team row, so it and a move cannot both pass the cap (TASK-341) ([c09fc48](https://github.com/WebRunnerDev/PlotOps/commit/c09fc487221ed91f44ff782e9a1f134071598517))
* move_project_to_team refuses a repository linked meanwhile and names lost target rights by hint (TASK-341) ([fd1bd56](https://github.com/WebRunnerDev/PlotOps/commit/fd1bd564d48ab900fc0f9f727d1599e507c3bbcc))
* palette and drawer Task pickers wait for the Project Tasks load; a new Board refreshes Project columns (TASK-200) ([df3528a](https://github.com/WebRunnerDev/PlotOps/commit/df3528a80c96aed064115bc21e30c82b1dfba853))
* task_status_changes records wall-clock time and keeps history when its Board is deleted (TASK-231) ([72e2cc0](https://github.com/WebRunnerDev/PlotOps/commit/72e2cc07aed808ee8001644904963ba1f1bdddc9))
* the move copy follows the count and names everyone who loses access (TASK-341) ([176cafd](https://github.com/WebRunnerDev/PlotOps/commit/176cafddb989ddcec6f9118dac82c8c52e231745))
* the Move section lists Saved filters among what moves and spells Project as CONTEXT.md does (TASK-341) ([bba1054](https://github.com/WebRunnerDev/PlotOps/commit/bba1054d8875c38c2feba9f2fdba6e249771b52d))
* the Move section waits for the Team Members and keeps its Teams over a failed refetch (TASK-341) ([35e8668](https://github.com/WebRunnerDev/PlotOps/commit/35e86681e1b27193c93b552bbdb1f65cbc57bdc7))


### Performance Improvements

* command palette loads Project Tasks only once opened, in one request (TASK-200) ([26c4207](https://github.com/WebRunnerDev/PlotOps/commit/26c42070e41c089d21f04747efcd11b3d3624c2e))
* Task drawer reads Tasks from the Project list and columns in one Project request (TASK-200) ([c522f7b](https://github.com/WebRunnerDev/PlotOps/commit/c522f7ba6c2e65fc2e245b6e5fc2b6067fb0032e))

## [1.7.0](https://github.com/WebRunnerDev/PlotOps/compare/v1.6.3...v1.7.0) (2026-12-14)


### Features

* a browser language PlotOps does not offer gets English, not Russian (TASK-268) ([531a0d4](https://github.com/WebRunnerDev/PlotOps/commit/531a0d49436a1d8d9efd3b2ea1c538b2b4f58c79))
* ask before a Task type change hides filled Custom fields (TASK-334) ([9efe557](https://github.com/WebRunnerDev/PlotOps/commit/9efe5576e2c1b58d21328175eda67d58c8e9e7b1))
* create_task and update_task take sprint_id "active", agents told Sprint or Backlog (TASK-325, TASK-326) ([ef05718](https://github.com/WebRunnerDev/PlotOps/commit/ef057181440e30a0149ae00b5aabba98c9cc765d))
* find the filled Custom fields a Task type change would hide (TASK-334) ([95fc8e6](https://github.com/WebRunnerDev/PlotOps/commit/95fc8e69e2a90ff3451c8285930b60762a2372a0))
* List page picks, saves and edits Saved filters; conditions naming deleted things are struck and not applied (STORY-329) ([c7929e1](https://github.com/WebRunnerDev/PlotOps/commit/c7929e10179f8be3b18d7116eec021f96991711a))
* List searches Comments with a checkbox and marks the matching Comment in the row (STORY-333) ([59e82d6](https://github.com/WebRunnerDev/PlotOps/commit/59e82d6efebb4fad8b0d6f526f87ced84afb77f5))
* list_query_tasks searches Comments when asked and returns a snippet of the match (STORY-333) ([d30393d](https://github.com/WebRunnerDev/PlotOps/commit/d30393d0ef3cebf9b26481f9842cd792fcf76076))
* Saved filters in the List feature: URL with the filter id, removed references, Guest twin (STORY-329) ([42bb16c](https://github.com/WebRunnerDev/PlotOps/commit/42bb16cb3acc1e3f5ecc435611374f67cf2a32d4))
* saved_filters table: personal for every Role, team for Contributor+, edited by the author or Manager+ (STORY-329) ([a58ff73](https://github.com/WebRunnerDev/PlotOps/commit/a58ff7306d75a6bce1a08e53185ee6afe1c306d5))


### Bug Fixes

* a successful Retry gives focus to the page's heading (TASK-317) ([20d75cb](https://github.com/WebRunnerDev/PlotOps/commit/20d75cb91c4fb0376ff5a619a4ee20daf76b2abe))
* address review on Realtime catch-up and token refresh (TASK-243, TASK-241) ([1adfb8f](https://github.com/WebRunnerDev/PlotOps/commit/1adfb8fec9dca2a2e5db17ff91214e335a0ca1f1))
* address review on the Sprint report error state (TASK-288) ([f3256ba](https://github.com/WebRunnerDev/PlotOps/commit/f3256ba6f4bbaddefa6b36dd24e44dd068ef47cd))
* an en-US browser gets English again, the html lang attribute no longer feeds language detection (TASK-268) ([83ce8d0](https://github.com/WebRunnerDev/PlotOps/commit/83ce8d00095c994b490a1b4edb8357fc37f102c9))
* an unsupported browser language gets text and dates in one language, through one appLocale() helper (TASK-268) ([7e697a5](https://github.com/WebRunnerDev/PlotOps/commit/7e697a52398d6bfb27f6f52738f2f8e87828838e))
* Backlog loading skeleton is announced as Loading, as the spinner was (TASK-316) ([00a2c24](https://github.com/WebRunnerDev/PlotOps/commit/00a2c24041f0637f1a13161a8fef3fbc3d62bf0a))
* Backlog loading skeleton says Loading in screen-reader text (TASK-316) ([da8e055](https://github.com/WebRunnerDev/PlotOps/commit/da8e0550068620eace39192ab9925b8744f124f8))
* Backlog loads, fails and retries by the Sprints page's load rule (TASK-316) ([3065ade](https://github.com/WebRunnerDev/PlotOps/commit/3065ade3d0f10d863e39383010c119f816933211))
* board card names its key, title, Priority and Assignee, and its checkbox leaves the button (TASK-269) ([d15b322](https://github.com/WebRunnerDev/PlotOps/commit/d15b322f7e595f69f56f963c604c50e4df814bc0))
* Board switcher waits, not Unknown board, while the Boards failed or are paused (TASK-315) ([7576f78](https://github.com/WebRunnerDev/PlotOps/commit/7576f7841fe5d3c3da4fe7e127e2da97651fa5bf))
* boot screen letter mask clips only vertically, so the final s keeps its edge (BUG-314) ([fe2a7b2](https://github.com/WebRunnerDev/PlotOps/commit/fe2a7b2eb8f52769bf1969402484edb95797e617))
* card name reuses the Assignee field's Unassigned string, one test case per language (TASK-269) ([5045062](https://github.com/WebRunnerDev/PlotOps/commit/5045062795489545f7deabb96caeb6c1bcb93cff))
* catch-up refetch after Realtime channel error (TASK-243, TASK-241) ([7077cb9](https://github.com/WebRunnerDev/PlotOps/commit/7077cb9689433264dad61278abd8591861183ce4))
* create_task with parent_id lets a Contributor create a Subtask; refusal texts name Roles as the glossary does (TASK-216) ([40e6ebf](https://github.com/WebRunnerDev/PlotOps/commit/40e6ebf1728273a39772d19f84e1f0ed16a09bea))
* deleting the open Saved filter shows no «not found» on the way out; Guest refuses a gone filter as the table does (STORY-329) ([aaef763](https://github.com/WebRunnerDev/PlotOps/commit/aaef7634eba7b0d0dc895b0a6637c29e9ca231e4))
* Epics panel sits beside the Sprints and hides done Epics (BUG-311) ([fc80a3a](https://github.com/WebRunnerDev/PlotOps/commit/fc80a3af66b6374e38b396dff8e0f5833ef5b38b))
* Estimate on a new Subtask is Manager+, restore security invoker (TASK-216) ([696d96c](https://github.com/WebRunnerDev/PlotOps/commit/696d96c05c573a3491f00b00c008b85116565cd7))
* Guest Mode refuses a Saved filter query over 8 KiB as the table does, and its tests cover the team cap (STORY-329) ([44e0031](https://github.com/WebRunnerDev/PlotOps/commit/44e003177ab3ea79844cc979e23128683651b4ae))
* invite expiry and character counters format in the app language, not the browser's (TASK-268) ([192235b](https://github.com/WebRunnerDev/PlotOps/commit/192235b1dd124f820ec7034e39e904ac8eb4ad09))
* keep the user across a token refresh (TASK-241, TASK-243) ([3dab56a](https://github.com/WebRunnerDev/PlotOps/commit/3dab56ab32e99021d76fc6993ca29ad05a817dae))
* load move-target columns from the provider, not fetchQuery (TASK-321) ([fead807](https://github.com/WebRunnerDev/PlotOps/commit/fead8075dfc055dda7f2b34689b1f65f3428ef8c))
* name the active Epic filter above the Sprints (BUG-311) ([80077e5](https://github.com/WebRunnerDev/PlotOps/commit/80077e57d35a0132dccedf4c7844b538214b3634))
* one Retry refetches every failed request when the Boards or Sprints request failed too (TASK-315) ([2673c39](https://github.com/WebRunnerDev/PlotOps/commit/2673c390adbf8e323ae753e3db3cbec58b29bd06))
* one RU wording per plural key, shared but for the counted words (TASK-264, TASK-290) ([100b53d](https://github.com/WebRunnerDev/PlotOps/commit/100b53df376a59622f53b61e401cc943add64826))
* page headings show the Button's 3px focus ring (TASK-317) ([cd74fa0](https://github.com/WebRunnerDev/PlotOps/commit/cd74fa0380c9e456250e3adf023c5bc6cf54d0f2))
* plural forms for counted EN and RU strings, RU story points in очки (TASK-264, TASK-290) ([2b6c20d](https://github.com/WebRunnerDev/PlotOps/commit/2b6c20db24acf5ebeca3698af95ac5cc0ccddbed))
* resolve the Sprint report view from its queries (TASK-288) ([e73f60d](https://github.com/WebRunnerDev/PlotOps/commit/e73f60d3b9e6fe609fee9fe27a189ad293736523))
* Retry focus hook takes a load view kind with loading and error, not any string (TASK-315) ([255848f](https://github.com/WebRunnerDev/PlotOps/commit/255848f3a420ca507330a4246f8774a9b78c9dd2))
* Retry gives focus to the heading only when focus was lost (TASK-317) ([5285f83](https://github.com/WebRunnerDev/PlotOps/commit/5285f838b3743a8286da6e8f25bab736221a01c2))
* RU _one forms read right at 21, Labels say Метка, per-form {{variables}} check (TASK-264, TASK-290) ([5dac6bd](https://github.com/WebRunnerDev/PlotOps/commit/5dac6bdbcc947cc34bc69ced10733493992fc980))
* RU Sprint and Epic points say «балл» and every number agrees with its word (TASK-324) ([1d584b9](https://github.com/WebRunnerDev/PlotOps/commit/1d584b9f12b1c849f492b3c862593644106e24a2))
* RU story points in баллы (TASK-264, TASK-290) ([b0789f6](https://github.com/WebRunnerDev/PlotOps/commit/b0789f6f083211a78c9189f2b1fa96915a791747))
* RU Subtask progress says «Готово» like Epics, What's New names Velocity, locale guard drops stale variables (TASK-324) ([fa03508](https://github.com/WebRunnerDev/PlotOps/commit/fa03508fac0072c1f53cce956818b0c6af6b71e6))
* Saved filter picker lists names by number value and wraps long ones; partly removed conditions say so (STORY-329) ([61eec82](https://github.com/WebRunnerDev/PlotOps/commit/61eec82c411a98cfe2be4246d31f0e6a36799ad1))
* Saved filter toasts and the cap message say why a write was refused, locked visibility options look disabled, EN copy says Could not (STORY-329) ([fea31f3](https://github.com/WebRunnerDev/PlotOps/commit/fea31f3cb69528723f2317a09c493165478f46e9))
* Space on a card's open button opens the Task once and never also toggles selection (TASK-269) ([8d2fb6d](https://github.com/WebRunnerDev/PlotOps/commit/8d2fb6d1b2229553b7bfc5e1bc8d05c12c576bce))
* Sprint report deletes a past Sprint through ConfirmDialog (TASK-288) ([df3e42c](https://github.com/WebRunnerDev/PlotOps/commit/df3e42cd403103bfc1e9e41e06c43a47cf8e931e))
* Sprint report shows a load error with Retry, not Sprint not found (TASK-288) ([b441023](https://github.com/WebRunnerDev/PlotOps/commit/b4410237aa2d3f1375761db737f225a76121e5cd))
* sprint_id "active" without an Active Sprint lists Draft Sprints, agents report where the Task landed (TASK-325, TASK-326) ([48ab92d](https://github.com/WebRunnerDev/PlotOps/commit/48ab92dce5e697865d9db458e37520ad435e7049))
* Sprints page names a failed load as the Backlog does (TASK-315) ([f9cedfa](https://github.com/WebRunnerDev/PlotOps/commit/f9cedfa31ee9e952c3d3c2633ef4fb272236f364))
* Sprints page shows a load error with Retry, not No active sprint (TASK-315) ([e8bee53](https://github.com/WebRunnerDev/PlotOps/commit/e8bee53ea13879156faada46e7a3a87db91a4dd3))
* the «deleted» mark on a List condition chip is the shared destructive Badge (STORY-329) ([036c1ab](https://github.com/WebRunnerDev/PlotOps/commit/036c1ab65fefe135cd45ee035015fd040e084623))
* the keyboard reaches the hidden field list in the type change dialog (TASK-334) ([9d24562](https://github.com/WebRunnerDev/PlotOps/commit/9d2456244881258427a18cb2025c47794899c824))
* the Task type change check reads what the Custom fields show, and waits for their data (TASK-334) ([5b295f1](https://github.com/WebRunnerDev/PlotOps/commit/5b295f16de7443b07f4b29018613574fb8b8915b))
* while a linked Saved filter loads or fails, the List offers no query edit that would drop it; its Retry shows progress (STORY-329) ([3958031](https://github.com/WebRunnerDev/PlotOps/commit/3958031c9e2d155f5143b9cbe5390a59f090a223))

## [1.6.3](https://github.com/WebRunnerDev/PlotOps/compare/v1.6.2...v1.6.3) (2026-12-08)


### Bug Fixes

* Ctrl/⌘-click on a Backlog row no longer selects the cell in Firefox (BUG-307) ([012d878](https://github.com/WebRunnerDev/PlotOps/commit/012d878189dc3684e962719046394b4df7e0d7f9))

## [1.6.2](https://github.com/WebRunnerDev/PlotOps/compare/v1.6.1...v1.6.2) (2026-12-08)


### Bug Fixes

* a merged PR moves only the Tasks it names, never an Epic (TASK-189) ([dedf6bf](https://github.com/WebRunnerDev/PlotOps/commit/dedf6bf51635311fcd4f40f16376325c84d06290))
* ask once which Team's Repository holds a PR, read Tasks only there (BUG-201) ([ffd2b03](https://github.com/WebRunnerDev/PlotOps/commit/ffd2b03d5c34e06fd6254360f501cc0760e8daf8))
* Ctrl/⌘ and Shift select Backlog rows instead of opening the Task (BUG-307) ([34a3a96](https://github.com/WebRunnerDev/PlotOps/commit/34a3a96b02ff4150d37fa5e7662324e4bcd53a7a))
* grant service_role what the GitHub functions write (BUG-201, TASK-295) ([62b2ce8](https://github.com/WebRunnerDev/PlotOps/commit/62b2ce818d6a4158dda1bb6b122cac8c2afadc70))
* MCP get_task finds a Task by its key in any case, also passed as task_id (BUG-309) ([9772a05](https://github.com/WebRunnerDev/PlotOps/commit/9772a056b84a12e9d26565efb54d8cf8f6ced07e))
* the Description field reads in the UI language until renamed (BUG-310) ([297f92a](https://github.com/WebRunnerDev/PlotOps/commit/297f92a48f73140bf488004a74789fd008d8e1be))

## [1.6.1](https://github.com/WebRunnerDev/PlotOps/compare/v1.6.0...v1.6.1) (2026-12-08)


### Bug Fixes

* address review on the Russian UI strings (TASK-267, TASK-265, TASK-266) ([7076f6c](https://github.com/WebRunnerDev/PlotOps/commit/7076f6c5975f68cf6bd012ca8c1c20d12227ef1f))
* key the Board delete dialog's has-Tasks query under taskKeys and refresh it on Task changes (TASK-242) ([8ccb6dc](https://github.com/WebRunnerDev/PlotOps/commit/8ccb6dcc46c98e5f91eab38f2983017710905e4e))
* name the Contributor Role «Контрибьютор» and add GitHub's terms to RU merge methods (TASK-265, TASK-266) ([c37435c](https://github.com/WebRunnerDev/PlotOps/commit/c37435c7aa1ab78aec3cba381f8a1d1dbbb77c15))
* opening a Task no longer saves an empty Description (BUG-308) ([ce33910](https://github.com/WebRunnerDev/PlotOps/commit/ce33910321d0849c7add38b3de82f0b4d0caf821))
* **pages:** drop the prerendered pages' _redirects rules that Pages ignores (TASK-301) ([0f2f90b](https://github.com/WebRunnerDev/PlotOps/commit/0f2f90becb8700d679e59e587795f5b5af1b66bd))
* refuse a column name another column shows, and share the status label (TASK-265) ([70c27db](https://github.com/WebRunnerDev/PlotOps/commit/70c27db008ca4b2483e2e601107edd376d4ca7f3))
* say «колонка Done» in RU messages beside the translated Done column (TASK-265, TASK-266) ([8521af0](https://github.com/WebRunnerDev/PlotOps/commit/8521af06d959146eaf5d292937887714cd6c8154))
* shared primitives announce Close, Loading and toast labels in the app's language (TASK-267) ([4e9a5c6](https://github.com/WebRunnerDev/PlotOps/commit/4e9a5c64350e413c0e17acae39a1d980f2cbedae))
* show the default Board columns in the app's language (TASK-265) ([20b3577](https://github.com/WebRunnerDev/PlotOps/commit/20b35773cf6581c742065fd5839828e03d3401fc))
* translate Board toasts, Role names, CI/CD log notices and untranslated RU values (TASK-265, TASK-266) ([a2c65f1](https://github.com/WebRunnerDev/PlotOps/commit/a2c65f121526b78700e913d9ac8689a49b9a6ced))


### Performance Improvements

* **pages:** cache hashed /assets/* for a year as immutable (TASK-226) ([a8711f0](https://github.com/WebRunnerDev/PlotOps/commit/a8711f06fd6a4e54e7b0631e4f297c698386d7bf))

## [1.6.0](https://github.com/WebRunnerDev/PlotOps/compare/v1.5.1...v1.6.0) (2026-12-08)


### Features

* offer GitHub reconnect in the Task drawer, account menu, CI/CD and Projects screens (TASK-302) ([4a7b579](https://github.com/WebRunnerDev/PlotOps/commit/4a7b5796fb86e11b5f13d352c8ebc25433c1b371))
* shared GitHub reconnect button that links or signs in and returns to the page (TASK-302) ([814d87c](https://github.com/WebRunnerDev/PlotOps/commit/814d87c0648d98212e2de0c586ec8bbfcfde5179))


### Bug Fixes

* **pages:** derive SPA rewrites exactly from the router (TASK-250) ([ad1645d](https://github.com/WebRunnerDev/PlotOps/commit/ad1645d3767213ae069088ebe96ab5c66255e487))
* **pages:** serve SPA routes with HTTP 200 (TASK-250) ([1ccb440](https://github.com/WebRunnerDev/PlotOps/commit/1ccb44055bda74d935ba70294f90cb5ea1969717))

## [1.5.1](https://github.com/WebRunnerDev/PlotOps/compare/v1.5.0...v1.5.1) (2026-12-07)


### Bug Fixes

* a blocker in a Done column no longer shows as blocking (BUG-299) ([e174ec2](https://github.com/WebRunnerDev/PlotOps/commit/e174ec2e273b78d46974adb0b162f5b53a6e478a))
* add a teammate's Watch with ON CONFLICT DO NOTHING (BUG-198) ([7951dfe](https://github.com/WebRunnerDev/PlotOps/commit/7951dfe45fb1e1059dddd8c3b0fc4ada04cb4d94))
* give the home view switch full width on phones so All projects fits (BUG-176) ([8d1bf8b](https://github.com/WebRunnerDev/PlotOps/commit/8d1bf8bbfdca35dcbbc6cc4ee569be1ac07c23e0))
* keep the Backlog selection bar off the last rows (BUG-300) ([ad6cc9d](https://github.com/WebRunnerDev/PlotOps/commit/ad6cc9d5673be1d705005e20487d76a6828d588f))
* keep the quick-add composer open when the window loses focus (BUG-179) ([65da21a](https://github.com/WebRunnerDev/PlotOps/commit/65da21a42ccca5eec0a9302935e7e9f4d9c92b9a))
* lint message covers each RPC type fix; catch non-null assertions (TASK-232) ([5734a86](https://github.com/WebRunnerDev/PlotOps/commit/5734a86045d5a63353bed29be89a583466ffc3d4))
* show full names on hover in the board filter menus (BUG-175) ([2a883b5](https://github.com/WebRunnerDev/PlotOps/commit/2a883b59bd52a0fc6694e0bc9df9af7a2fb5cac1))
* widen nullable RPC columns and args in one typed override (TASK-262) ([13108f0](https://github.com/WebRunnerDev/PlotOps/commit/13108f0599bb494b29de1b95a1037ab71d826f76))

## [1.5.0](https://github.com/WebRunnerDev/PlotOps/compare/v1.4.1...v1.5.0) (2026-12-07)


### Features

* MCP archive / restore Tasks, edit and delete own comments ([#518](https://github.com/WebRunnerDev/PlotOps/issues/518)) ([d5d410d](https://github.com/WebRunnerDev/PlotOps/commit/d5d410d9cf4f3136efbfffeae355ab3e0227546b))
* MCP Custom field values, Task activity and watchers ([#519](https://github.com/WebRunnerDev/PlotOps/issues/519), [#520](https://github.com/WebRunnerDev/PlotOps/issues/520)) ([5f8bb5d](https://github.com/WebRunnerDev/PlotOps/commit/5f8bb5d11f3fb2158596d0031ed8231031d8e8f1))
* MCP Label and Sprint lookups, full create_task, list_tasks filters ([#517](https://github.com/WebRunnerDev/PlotOps/issues/517)) ([301460a](https://github.com/WebRunnerDev/PlotOps/commit/301460a1e0f28e05b07741d32708dc9e8a8cc2a1))
* MCP labels, sprints, archive, custom fields, activity & watchers ([#517](https://github.com/WebRunnerDev/PlotOps/issues/517), [#518](https://github.com/WebRunnerDev/PlotOps/issues/518), [#519](https://github.com/WebRunnerDev/PlotOps/issues/519), [#520](https://github.com/WebRunnerDev/PlotOps/issues/520)) ([3e4d709](https://github.com/WebRunnerDev/PlotOps/commit/3e4d7094a142ac7560b548f83b886b86b793d717))


### Bug Fixes

* heal Git links stuck open after a missed merge or close (BUG-177, BUG-178) ([e4e1c5e](https://github.com/WebRunnerDev/PlotOps/commit/e4e1c5e9a3d473dbcb8838cbf5a0831e864f10c8))
* list a deleted branch's commits from its PR instead of failing on 404 (BUG-177, BUG-178) ([096a2d8](https://github.com/WebRunnerDev/PlotOps/commit/096a2d81bbd51ebf045d9fc7bff8622c3befd604))
* review findings on MCP tools ([#517](https://github.com/WebRunnerDev/PlotOps/issues/517), [#518](https://github.com/WebRunnerDev/PlotOps/issues/518), [#519](https://github.com/WebRunnerDev/PlotOps/issues/519), [#520](https://github.com/WebRunnerDev/PlotOps/issues/520)) ([3489fe7](https://github.com/WebRunnerDev/PlotOps/commit/3489fe77428ff666940b44358b720e6172c6bb93))
* review findings on stale-PR heal (BUG-177, BUG-178) ([a1c8558](https://github.com/WebRunnerDev/PlotOps/commit/a1c8558a8a6d288a65652fe00ba1f1ca3560a216))
* review fixes — heal stored PR state only, count it apart (BUG-177, BUG-178) ([4402b2a](https://github.com/WebRunnerDev/PlotOps/commit/4402b2ab8f4e4f9954770f7b610b3d68f979c21a))


### Performance Improvements

* TASK-187 patch Realtime task events into the cache instead of refetching every Board ([#427](https://github.com/WebRunnerDev/PlotOps/issues/427)) ([a779e0a](https://github.com/WebRunnerDev/PlotOps/commit/a779e0a0f6b176f1d555d97028a74cd7f171e1ab))
* TASK-187 review fixes for Realtime patches ([#427](https://github.com/WebRunnerDev/PlotOps/issues/427)) ([8d22bc3](https://github.com/WebRunnerDev/PlotOps/commit/8d22bc370c956e2b1bd420d20933e9850e1b59c3))
* TASK-187 second round of review fixes for Realtime patches ([#427](https://github.com/WebRunnerDev/PlotOps/issues/427)) ([43120e2](https://github.com/WebRunnerDev/PlotOps/commit/43120e260b7b6750262a38980a600bfcd9873812))

## [1.4.1](https://github.com/WebRunnerDev/PlotOps/compare/v1.4.0...v1.4.1) (2026-12-04)


### Bug Fixes

* a Board drag saves and takes back only its own moves (BUG-186, [#424](https://github.com/WebRunnerDev/PlotOps/issues/424)) ([d91a1d1](https://github.com/WebRunnerDev/PlotOps/commit/d91a1d1a9edab110c21486b98b0efb8f4db805b4))
* a drop no longer saves a stale status for renumbered Tasks (BUG-186, [#424](https://github.com/WebRunnerDev/PlotOps/issues/424)) ([e2bad44](https://github.com/WebRunnerDev/PlotOps/commit/e2bad44c5162258856f16d52698b379d40c48014))
* a refetch the drag cancels at its start runs after the drop (BUG-186, [#424](https://github.com/WebRunnerDev/PlotOps/issues/424)) ([14086d2](https://github.com/WebRunnerDev/PlotOps/commit/14086d27c4de53c3f5cd429cb275855181a1777c))
* archive and delete roll back only their edit; Escape refetches (TASK-184, [#444](https://github.com/WebRunnerDev/PlotOps/issues/444)) ([833fc96](https://github.com/WebRunnerDev/PlotOps/commit/833fc96a42e8d0b33ad2e842cb44cb422e729c81))
* Board move refuses a stale Subtask list; Guest matches the RPC (TASK-184, [#444](https://github.com/WebRunnerDev/PlotOps/issues/444)) ([9c275cd](https://github.com/WebRunnerDev/PlotOps/commit/9c275cd54ba75b1e626abc8e9112cbefb107718e))
* bulk delete goes on past a failed Task and reports the result (TASK-184, [#444](https://github.com/WebRunnerDev/PlotOps/issues/444), [#453](https://github.com/WebRunnerDev/PlotOps/issues/453)) ([4f64ac2](https://github.com/WebRunnerDev/PlotOps/commit/4f64ac2480376287d98a36a1f072940beda609fc))
* bulk delete goes on past a Parent Task the client gate refuses (TASK-184, [#444](https://github.com/WebRunnerDev/PlotOps/issues/444), [#453](https://github.com/WebRunnerDev/PlotOps/issues/453)) ([9f52578](https://github.com/WebRunnerDev/PlotOps/commit/9f525782bb1a6236e7e46e6ec3cb7ac7a3791e68))
* bulk delete names the refused Parent Task and keeps hidden Tasks hidden (TASK-184, [#444](https://github.com/WebRunnerDev/PlotOps/issues/444), [#453](https://github.com/WebRunnerDev/PlotOps/issues/453)) ([9427db6](https://github.com/WebRunnerDev/PlotOps/commit/9427db60484f1bc6eff65811cf8513389ee9f1d6))
* bulk delete refreshes the archive once, after the run (TASK-184, [#444](https://github.com/WebRunnerDev/PlotOps/issues/444), [#453](https://github.com/WebRunnerDev/PlotOps/issues/453)) ([c8921a5](https://github.com/WebRunnerDev/PlotOps/commit/c8921a5501cc2faabf5287d21c4c1ba296f8a39b))
* bulk delete says why the server refused a Parent Task (TASK-184, [#444](https://github.com/WebRunnerDev/PlotOps/issues/444), [#453](https://github.com/WebRunnerDev/PlotOps/issues/453)) ([e6a514b](https://github.com/WebRunnerDev/PlotOps/commit/e6a514b7f9506defaaad44d5d9765278752afee3))
* bulk restore and delete texts agree with one Task (TASK-184, [#444](https://github.com/WebRunnerDev/PlotOps/issues/444), [#453](https://github.com/WebRunnerDev/PlotOps/issues/453)) ([40b398c](https://github.com/WebRunnerDev/PlotOps/commit/40b398cc59ba53777c7e3edfe448b1f9e70a7f18))
* bulk restore goes on past a Task that fails and reports the outcome (TASK-184, [#444](https://github.com/WebRunnerDev/PlotOps/issues/444), [#453](https://github.com/WebRunnerDev/PlotOps/issues/453)) ([4e447ff](https://github.com/WebRunnerDev/PlotOps/commit/4e447fff141c8dca5cdc2713052e5c01f1d9971b))
* cancel the Board fetch and roll back only the failed edit on optimistic Board writes (TASK-184, [#444](https://github.com/WebRunnerDev/PlotOps/issues/444)) ([22a4c66](https://github.com/WebRunnerDev/PlotOps/commit/22a4c661a9db910543b48f9ef1c7ef186d0e2695))
* cancelled drag release doesn't open the Task ([#441](https://github.com/WebRunnerDev/PlotOps/issues/441), [#440](https://github.com/WebRunnerDev/PlotOps/issues/440)) ([698d80c](https://github.com/WebRunnerDev/PlotOps/commit/698d80c4c5cee7e4087c77101981d728be69e97d))
* cancelling a drag keeps a change that landed between its previews (BUG-186, [#424](https://github.com/WebRunnerDev/PlotOps/issues/424)) ([bf94838](https://github.com/WebRunnerDev/PlotOps/commit/bf94838cb5285621a40b10095d23655437e5ad43))
* confirm destructive actions, keyboard-open backlog rows ([#441](https://github.com/WebRunnerDev/PlotOps/issues/441), [#440](https://github.com/WebRunnerDev/PlotOps/issues/440)) ([518618f](https://github.com/WebRunnerDev/PlotOps/commit/518618fa0bdb84474993c93011cd9b0f7aa14eb9))
* confirm destructive actions, keyboard-open backlog rows ([#441](https://github.com/WebRunnerDev/PlotOps/issues/441), [#440](https://github.com/WebRunnerDev/PlotOps/issues/440)) ([f33a7e2](https://github.com/WebRunnerDev/PlotOps/commit/f33a7e28411b55a0bac37442dcbd147b1f400415))
* Description saves only after an edit (TASK-184, [#444](https://github.com/WebRunnerDev/PlotOps/issues/444)) ([4326383](https://github.com/WebRunnerDev/PlotOps/commit/4326383a97890464107ff38a1cc773c84e2afb23))
* keyboard open after drag, GitHub disconnect copy, review nits ([#441](https://github.com/WebRunnerDev/PlotOps/issues/441), [#440](https://github.com/WebRunnerDev/PlotOps/issues/440)) ([08b5031](https://github.com/WebRunnerDev/PlotOps/commit/08b5031da6acc0010007a2bdce4a31a3dbd8134c))
* linking a Subtask keeps its status and Sprint, MCP create_task links it in one RPC (TASK-183, [#442](https://github.com/WebRunnerDev/PlotOps/issues/442)) ([4411e87](https://github.com/WebRunnerDev/PlotOps/commit/4411e87cca942ef4255636ae53c5b02e0e943300))
* move a Task with its Subtasks and into the chosen Sprint in one transaction (TASK-184, [#444](https://github.com/WebRunnerDev/PlotOps/issues/444)) ([2f940a3](https://github.com/WebRunnerDev/PlotOps/commit/2f940a33c0fa6b8ec3c58b2e6e531db7c3dac3b5))
* Realtime refetches wait for the end of a Board drag (BUG-186, [#424](https://github.com/WebRunnerDev/PlotOps/issues/424)) ([e514884](https://github.com/WebRunnerDev/PlotOps/commit/e5148845d4242d1321e2e4131dfcd17a4b19d344))
* review findings on confirm dialogs and backlog rows ([#441](https://github.com/WebRunnerDev/PlotOps/issues/441), [#440](https://github.com/WebRunnerDev/PlotOps/issues/440)) ([7e3fd05](https://github.com/WebRunnerDev/PlotOps/commit/7e3fd052b851a9a390a2bbfe6fb3f855f9b995ae))
* review findings on Subtask column matching and sprint tests (TASK-183, [#442](https://github.com/WebRunnerDev/PlotOps/issues/442), [#433](https://github.com/WebRunnerDev/PlotOps/issues/433)) ([e0031b2](https://github.com/WebRunnerDev/PlotOps/commit/e0031b28f7d4fbac19798a113917474cf329ffc2))
* review findings on TASK-182 guards and tests (TASK-182) ([ef02e36](https://github.com/WebRunnerDev/PlotOps/commit/ef02e36ace45495292a8941c8332d34b87dae8c3))
* review findings on the Board move RPC and optimistic edits (TASK-184, [#444](https://github.com/WebRunnerDev/PlotOps/issues/444)) ([018e696](https://github.com/WebRunnerDev/PlotOps/commit/018e696ad30d5aee63091be3b9c275194cb69fad))
* review findings on the Subtask link tests and MCP docs (TASK-183, [#442](https://github.com/WebRunnerDev/PlotOps/issues/442)) ([1807ec2](https://github.com/WebRunnerDev/PlotOps/commit/1807ec2ee5ab980b6e7994280eac9080fcf65eaa))
* role helpers return false for non-members, system calls pass guards explicitly (TASK-182) ([da6c78e](https://github.com/WebRunnerDev/PlotOps/commit/da6c78eb4078c23f2363f8206b9dde6fc1337f16))
* save the Description before following a #Task mention in it (TASK-184, [#444](https://github.com/WebRunnerDev/PlotOps/issues/444)) ([39fe37d](https://github.com/WebRunnerDev/PlotOps/commit/39fe37d3ae8afbb8ac8c11c709878a4b2763adc2))
* send a tab to /sign-in when the user signs out in another tab (TASK-184, [#444](https://github.com/WebRunnerDev/PlotOps/issues/444)) ([1a11855](https://github.com/WebRunnerDev/PlotOps/commit/1a11855b7b77eb12f49b78af7087d19e687a4373))
* Sprint move rolls back only its own edit (TASK-184, [#444](https://github.com/WebRunnerDev/PlotOps/issues/444)) ([27f63cd](https://github.com/WebRunnerDev/PlotOps/commit/27f63cd71abf5f01395ed7a7168df6e566ec6c46))
* three failed edits of one field restore the server value (TASK-184, [#444](https://github.com/WebRunnerDev/PlotOps/issues/444)) ([a693df5](https://github.com/WebRunnerDev/PlotOps/commit/a693df5e7d35d29cfa2bad1d4c2448f09a81f31b))
* two failed edits of one field restore the server value (TASK-184, [#444](https://github.com/WebRunnerDev/PlotOps/issues/444)) ([2c47554](https://github.com/WebRunnerDev/PlotOps/commit/2c47554fb2c7cc7a18b24ae857bc96e07ab18d19))

## [1.4.0](https://github.com/WebRunnerDev/PlotOps/compare/v1.3.1...v1.4.0) (2026-12-02)


### Features

* refresh GitHub App user tokens, keep provider tokens out of localStorage (TASK-180) ([6b78a15](https://github.com/WebRunnerDev/PlotOps/commit/6b78a150a0c1f3b5aa084538db45bdb023b1e724))
* the database writes Activity and Notification fan-out ([#422](https://github.com/WebRunnerDev/PlotOps/issues/422)) ([bc657ad](https://github.com/WebRunnerDev/PlotOps/commit/bc657ad63cc9e8ce3d46c91d55ad32672b073723))
* the database writes Activity and Notification fan-out ([#422](https://github.com/WebRunnerDev/PlotOps/issues/422)) ([d9b267a](https://github.com/WebRunnerDev/PlotOps/commit/d9b267aa4dd721cbf873915de888512ae59382c7))


### Bug Fixes

* a Label on an archived Task can be deleted or moved ([#420](https://github.com/WebRunnerDev/PlotOps/issues/420)) ([0db383a](https://github.com/WebRunnerDev/PlotOps/commit/0db383a0d4d9c048032f20c1f181be874f4b2602))
* a Label on an archived Task can be deleted or moved ([#420](https://github.com/WebRunnerDev/PlotOps/issues/420)) ([3a01d55](https://github.com/WebRunnerDev/PlotOps/commit/3a01d55d91359d6038523febc8551d2429a4f997))
* a Sprint's state changes only through the lifecycle RPCs ([#442](https://github.com/WebRunnerDev/PlotOps/issues/442) DB-10) ([0b6770b](https://github.com/WebRunnerDev/PlotOps/commit/0b6770b3283d6a433478768d64c1431cc4ea636f))
* a Task cannot join a Sprint while it is being closed ([#442](https://github.com/WebRunnerDev/PlotOps/issues/442) DB-9) ([a940cba](https://github.com/WebRunnerDev/PlotOps/commit/a940cba8db14ffaf42b1befd8d2d3d689be09d8c))
* a Task stays in its Project, Comments and Activity carry it ([#442](https://github.com/WebRunnerDev/PlotOps/issues/442) DB-7, DB-12) ([447135f](https://github.com/WebRunnerDev/PlotOps/commit/447135f87a4ecfd45fe926f59b932de31b31d537))
* a user joins a Team or takes it over only with their consent (BUG-167) ([d6601be](https://github.com/WebRunnerDev/PlotOps/commit/d6601be57eaf73982d75b2c0c67f84f74afe2790))
* a user outside the Team cannot confirm an Invite or write Activity (BUG-181) ([b6ac99a](https://github.com/WebRunnerDev/PlotOps/commit/b6ac99ac3c273bede3925e808f8026d1fd187962))
* an Assignee or Author must be a participant of the Task's Project (BUG-171) ([2072b15](https://github.com/WebRunnerDev/PlotOps/commit/2072b15a6c0225c38647da0d4a1a403bb6bfa738))
* check Edge Function secrets on release, say invite email is off ([#415](https://github.com/WebRunnerDev/PlotOps/issues/415)) ([4653229](https://github.com/WebRunnerDev/PlotOps/commit/4653229db31d9206b38804277d55514ec857b78f))
* check Edge Function secrets on release, say invite email is off ([#415](https://github.com/WebRunnerDev/PlotOps/issues/415)) ([9185c5c](https://github.com/WebRunnerDev/PlotOps/commit/9185c5ce77cae9717a9b00a2921bfa9d85600d9a))
* close the team_members UPDATE path and re-check Task people on a move (BUG-167, BUG-171) ([fe31f25](https://github.com/WebRunnerDev/PlotOps/commit/fe31f25183de2748c947c7e4c7b63bddc3a41ad5))
* Contributors can add a Subtask to a Parent in a Sprint ([#421](https://github.com/WebRunnerDev/PlotOps/issues/421)) ([8d5b903](https://github.com/WebRunnerDev/PlotOps/commit/8d5b903fd1b7f8177a39e6ec8748bfb2f432b8c9))
* Contributors can add a Subtask to a Parent in a Sprint ([#421](https://github.com/WebRunnerDev/PlotOps/issues/421)) ([ce414d0](https://github.com/WebRunnerDev/PlotOps/commit/ce414d0199e2e7ed8708ceb13d3c6f06ca1817e9))
* deploy Edge Functions and the MCP worker on release ([#414](https://github.com/WebRunnerDev/PlotOps/issues/414)) ([1f3a8d4](https://github.com/WebRunnerDev/PlotOps/commit/1f3a8d4ba072ec253b8dd4e8bca753c19f6604f0))
* deploy Edge Functions and the MCP worker on release ([#414](https://github.com/WebRunnerDev/PlotOps/issues/414)) ([4393536](https://github.com/WebRunnerDev/PlotOps/commit/4393536cead1171c08d5227f1b41bf04e4b3a5a7))
* GitHub token per browser session, CSP enforced with reports (TASK-169) ([4432edc](https://github.com/WebRunnerDev/PlotOps/commit/4432edc29092b4c7e2141bfe1ce7ea8395c66f95))
* index sprint_events.task_id and task_comments.parent_id ([#442](https://github.com/WebRunnerDev/PlotOps/issues/442) DB-11) ([b3165d1](https://github.com/WebRunnerDev/PlotOps/commit/b3165d1cd08472c635dc982fc9eedcf5d81aa50c))
* move every Task off a deleted column; FK task status to its Board's columns ([#418](https://github.com/WebRunnerDev/PlotOps/issues/418)) ([b6847d7](https://github.com/WebRunnerDev/PlotOps/commit/b6847d70ea154f6d1b8ed07e59df8efb5d6cd01b))
* move every Task off a deleted column; FK task status to its Board's columns ([#418](https://github.com/WebRunnerDev/PlotOps/issues/418)) ([3ac12b8](https://github.com/WebRunnerDev/PlotOps/commit/3ac12b8a73e53a0e00809107676d6a87576d5762))
* restoring an archived Task keeps the requested status ([#419](https://github.com/WebRunnerDev/PlotOps/issues/419)) ([6fa561e](https://github.com/WebRunnerDev/PlotOps/commit/6fa561eb0da56e240af46c702415d719793511d0))
* restoring an archived Task keeps the requested status ([#419](https://github.com/WebRunnerDev/PlotOps/issues/419)) ([66e6862](https://github.com/WebRunnerDev/PlotOps/commit/66e686279774122044e9c50fadcdb1d440adab40))
* task-media is a private bucket, images load via signed URLs (BUG-170) ([aa098a2](https://github.com/WebRunnerDev/PlotOps/commit/aa098a22b776e2708c49d4f0e7fb760030095569))
* the keys that place a row under its parent cannot change (BUG-168) ([ebf64fd](https://github.com/WebRunnerDev/PlotOps/commit/ebf64fd74f1ae0c32af8051c2e26a19be18cf337))
* the new Owner keeps their Watches after an ownership transfer ([#442](https://github.com/WebRunnerDev/PlotOps/issues/442) DB-6) ([7b4ce57](https://github.com/WebRunnerDev/PlotOps/commit/7b4ce579f17ee6f9a2bf26597dea0a483c845962))
* type-check Edge Functions and type their DB clients ([#438](https://github.com/WebRunnerDev/PlotOps/issues/438)) ([3914fca](https://github.com/WebRunnerDev/PlotOps/commit/3914fca2b61f95fdefe57cf2a576e2bbd9269adc))
* type-check Edge Functions and type their DB clients ([#438](https://github.com/WebRunnerDev/PlotOps/issues/438)) ([670ef53](https://github.com/WebRunnerDev/PlotOps/commit/670ef533cb5a638954116a69e0fd1182d57321ef))

## [1.3.1](https://github.com/WebRunnerDev/PlotOps/compare/v1.3.0...v1.3.1) (2026-11-26)


### Bug Fixes

* **auth:** clear the query cache when the signed-in identity changes ([#413](https://github.com/WebRunnerDev/PlotOps/issues/413)) ([766639d](https://github.com/WebRunnerDev/PlotOps/commit/766639ded8defa0dd7bab9194637a8d0491a916d))
* **auth:** clear the query cache when the signed-in identity changes ([#413](https://github.com/WebRunnerDev/PlotOps/issues/413)) ([da7e757](https://github.com/WebRunnerDev/PlotOps/commit/da7e757de4e45c74c43e1cfd2233b1187440f8c9))
* link a repository only after GitHub confirms the user's access (BUG-163) ([c2ef3f4](https://github.com/WebRunnerDev/PlotOps/commit/c2ef3f48a4de3aed7fe0181e4c098ff15025bd8d))
* log description edits in Task Activity (BUG-174) ([2de1879](https://github.com/WebRunnerDev/PlotOps/commit/2de1879ce5a8fe1fef990708a12758427729edc0))
* **teams:** require a claimed pending invite to confirm (BUG-164) ([41c6414](https://github.com/WebRunnerDev/PlotOps/commit/41c64147aa6cb060aaeac8822dd10c7ee33c05fd))

## [1.3.0](https://github.com/WebRunnerDev/PlotOps/compare/v1.2.0...v1.3.0) (2026-11-25)


### Features

* **charts:** add Bklit area and scatter charts, follow app language in chart dates (STORY-160) ([7af3a4f](https://github.com/WebRunnerDev/PlotOps/commit/7af3a4f62688857bf4bedcb49f3322669fb8decc))
* **flow:** Bklit charts for Cumulative flow and Cycle time (STORY-160) ([096367b](https://github.com/WebRunnerDev/PlotOps/commit/096367b845af4c4d67575fc62d06ef23f7e0f451))


### Bug Fixes

* **sprints:** consistent sections, skeletons and scrollbars on the Sprints pages (STORY-160) ([b9258ed](https://github.com/WebRunnerDev/PlotOps/commit/b9258ed9dd266d17b5a459fcf99a16974f6119d4))

## [1.2.0](https://github.com/WebRunnerDev/PlotOps/compare/v1.1.1...v1.2.0) (2026-11-24)


### Features

* **flow:** Cumulative flow and Cycle time on the Sprints page Flow tab (STORY-160) ([b790788](https://github.com/WebRunnerDev/PlotOps/commit/b790788e298371549138640267695a65ddbdc57e))
* **sprints:** clearer Complete sprint dialog and live sprint report (TASK-158) ([59e206b](https://github.com/WebRunnerDev/PlotOps/commit/59e206b9229f64e6889d306169d6ffaa00034591))
* **sprints:** lean planning Backlog with live progress and inline estimates (TASK-158) ([2a5d244](https://github.com/WebRunnerDev/PlotOps/commit/2a5d244dfeb03cd9d98230803b1f9b40569d452d))
* **sprints:** Sprints page with sprint health, velocity and per-sprint report URLs (TASK-158) ([338faac](https://github.com/WebRunnerDev/PlotOps/commit/338faac258e8403cb5f55c3ccd10abaa267ce040))


### Bug Fixes

* **tasks:** keep the current page when opening a Task from Sprints pages (STORY-160) ([183d164](https://github.com/WebRunnerDev/PlotOps/commit/183d164dec94edfe954ee4fae27d9d10ca9a5c8c))

## [1.1.1](https://github.com/WebRunnerDev/PlotOps/compare/v1.1.0...v1.1.1) (2026-11-23)


### Performance Improvements

* **tasks:** one board refetch per burst; 30 s default staleTime ([b917777](https://github.com/WebRunnerDev/PlotOps/commit/b917777c8972b1d34ea952a1873f3bddbb0045d1))
* **tasks:** one board refetch per burst; 30 s default staleTime ([04df61f](https://github.com/WebRunnerDev/PlotOps/commit/04df61fb041fb28f791e3de8b7b0b0866649d1e4))

## [1.1.0](https://github.com/WebRunnerDev/PlotOps/compare/v1.0.0...v1.1.0) (2026-11-23)


### Features

* **about:** expand about page with features grid and stack section ([bf92f1a](https://github.com/WebRunnerDev/PlotOps/commit/bf92f1acbbf19922c2381531a13705c8216fb0e9))
* add column status to task tables and improve UI elements ([f4762bb](https://github.com/WebRunnerDev/PlotOps/commit/f4762bb9c848e2dc3eace03f072727d1f119c947))
* add initial design specification for PlotOps project ([6a41d11](https://github.com/WebRunnerDev/PlotOps/commit/6a41d11a16e079dc4a184381fc4b075204c2b2ed))
* **auth:** integrate Turnstile CAPTCHA for invite and password recovery flows ([6ec585a](https://github.com/WebRunnerDev/PlotOps/commit/6ec585a0dec19bc001845efc7e58bb4a91a6c71b))
* **auth:** terminal-style auth panels with tighter marketing copy ([2e15df5](https://github.com/WebRunnerDev/PlotOps/commit/2e15df5aceff6461ce7df7664e6158a8e2e9d4fe))
* **boards:** Base branch per Repository in the Create board dialog ([#359](https://github.com/WebRunnerDev/PlotOps/issues/359)) ([a0cc8ed](https://github.com/WebRunnerDev/PlotOps/commit/a0cc8ed88c306d38ee936254b4daeaa3cb7fca2d))
* **boards:** Base branch per Repository in the Create board dialog ([#359](https://github.com/WebRunnerDev/PlotOps/issues/359)) ([b437209](https://github.com/WebRunnerDev/PlotOps/commit/b437209bda13dc5fa0a0b3e90b005070bb6160e0))
* **boards:** gate git mapping behind Development Board flag ([34bcc8b](https://github.com/WebRunnerDev/PlotOps/commit/34bcc8b54e21324d72d737deb510a2c068e32e6d))
* **boards:** merge target setting in Board settings and Guest Mode ([#319](https://github.com/WebRunnerDev/PlotOps/issues/319)) ([aeabaa4](https://github.com/WebRunnerDev/PlotOps/commit/aeabaa49d198d314153252134d19315d91951458))
* **boot-screen:** implement boot screen with loading and error states ([4235b6e](https://github.com/WebRunnerDev/PlotOps/commit/4235b6ed69618521b1f9c74b2913a0723ecc9fdd))
* **charts:** add Bklit-style visx chart component library ([8c328ce](https://github.com/WebRunnerDev/PlotOps/commit/8c328ced2feba7d6e8d8571767ef2c130e6589f8))
* **ci-cd:** copy and download job logs from the run dialog ([cdac19a](https://github.com/WebRunnerDev/PlotOps/commit/cdac19a950b6ac409c3eef99cbedf9feb4d02cf8))
* **ci-cd:** per-job logs in the run dialog ([72c805f](https://github.com/WebRunnerDev/PlotOps/commit/72c805fa4e0c48911455eac16905ba6c9a651edd))
* **ci-cd:** per-job logs with copy/download; fix drawer PR actions ([62109a7](https://github.com/WebRunnerDev/PlotOps/commit/62109a71235288b1beb4da635b9869351ad81c81))
* **ci-cd:** repo-wide build stats and virtualized run list ([00d7f0c](https://github.com/WebRunnerDev/PlotOps/commit/00d7f0c90be62137c814fa2ea3da8cd46d04a1d1))
* **ci-cd:** structured job log console in the run dialog ([9ba6abd](https://github.com/WebRunnerDev/PlotOps/commit/9ba6abd10e335dedf15511b3739561e32e1320cf))
* **command-palette:** Recent group on empty query ([#325](https://github.com/WebRunnerDev/PlotOps/issues/325)) ([ea7bf08](https://github.com/WebRunnerDev/PlotOps/commit/ea7bf08bb53aea1c76918ca5361ff3a036ef024c))
* configurable merge target column per Development Board ([#319](https://github.com/WebRunnerDev/PlotOps/issues/319)) ([aaad216](https://github.com/WebRunnerDev/PlotOps/commit/aaad2169af485036b1bf198fb65dcd298f4a8037))
* **db:** auto-enroll Watcher on Comment create ([ee1d943](https://github.com/WebRunnerDev/PlotOps/commit/ee1d9436b8246d68dd8548d268103e2727abeff1))
* **db:** make board base_branch nullable and add is_development ([676e79b](https://github.com/WebRunnerDev/PlotOps/commit/676e79b2c63ee0dd48e210b16589c156fdbfe062))
* **db:** per-board merge target column for github-webhook ([#319](https://github.com/WebRunnerDev/PlotOps/issues/319)) ([423eb49](https://github.com/WebRunnerDev/PlotOps/commit/423eb49ee4a488e8db060a39df99fc10d7b35dd6))
* **db:** seed Auth e2e users Team Project and Task ([3c49bb7](https://github.com/WebRunnerDev/PlotOps/commit/3c49bb7390e73b3082b268774cb4a5b55e9cab78))
* **destinations:** shared Destinations registry drives settings side nav ([#323](https://github.com/WebRunnerDev/PlotOps/issues/323)) ([b94a97c](https://github.com/WebRunnerDev/PlotOps/commit/b94a97c2ff9de0a335052a4a1191c3e63face955))
* **e2e:** add Auth Playwright harness helpers and smoke ([dafb835](https://github.com/WebRunnerDev/PlotOps/commit/dafb835e6908612591deffe0c0a00aa45fe08382))
* **e2e:** add Guest Watch Playwright helpers and stable selectors ([ea0f36d](https://github.com/WebRunnerDev/PlotOps/commit/ea0f36d2213c75e84a5337e943ab526454bf3e34))
* **filters:** add toggle label for filters and implement active filter count in toolbar ([4d718b9](https://github.com/WebRunnerDev/PlotOps/commit/4d718b999a827dd8f8c51ffd171c3bd54c889b4b))
* **git-links:** auto-link by task key — branches, PR title/body, backfill, remember unlinks ([#351](https://github.com/WebRunnerDev/PlotOps/issues/351)) ([072f688](https://github.com/WebRunnerDev/PlotOps/commit/072f68811e76245539adaa6b527ab51267b2d427))
* **git-links:** auto-link by task key — branches, PR title/body, backfill, remembered unlinks ([#351](https://github.com/WebRunnerDev/PlotOps/issues/351)) ([2584f7d](https://github.com/WebRunnerDev/PlotOps/commit/2584f7df6de930a4886a7ba06e93c2adafd8cdfb))
* **git-links:** several Git links per Task per Repository — ADR 0036 ([#352](https://github.com/WebRunnerDev/PlotOps/issues/352)) ([08d8917](https://github.com/WebRunnerDev/PlotOps/commit/08d8917fae35123e0fa1dc330259dbd8e4ebcffe))
* **git-links:** several Git links per Task per Repository — ADR 0036 ([#352](https://github.com/WebRunnerDev/PlotOps/issues/352)) ([e441524](https://github.com/WebRunnerDev/PlotOps/commit/e4415246e47111b24b6666fb17f4becc5e0ef49c))
* **git:** approve linked PR from task panel ([#235](https://github.com/WebRunnerDev/PlotOps/issues/235)) ([30f6710](https://github.com/WebRunnerDev/PlotOps/commit/30f67101490b88c95ff263cce896111e0f3fa59a))
* **git:** close linked open PR from task panel ([#234](https://github.com/WebRunnerDev/PlotOps/issues/234)) ([1315c69](https://github.com/WebRunnerDev/PlotOps/commit/1315c6973049ef6e65fc9e7325f2d20c4086b2be))
* **git:** enhance PR approval process with confirmation dialog and error handling ([2aee6bb](https://github.com/WebRunnerDev/PlotOps/commit/2aee6bba47b9c856c5d2cff4b6b3a3da7b553ec3))
* **github-webhook:** enhance pull request close sync logic ([715ccaa](https://github.com/WebRunnerDev/PlotOps/commit/715ccaa530be233770b4e9289c0232c70855d2a2))
* **github-webhook:** move merged Task to the Board merge target ([#319](https://github.com/WebRunnerDev/PlotOps/issues/319)) ([c097a4d](https://github.com/WebRunnerDev/PlotOps/commit/c097a4d96f2b7aa3dfcefd2ba93f87838fba6932))
* **git:** reopen closed unmerged PR from task panel ([#236](https://github.com/WebRunnerDev/PlotOps/issues/236)) ([4963c8f](https://github.com/WebRunnerDev/PlotOps/commit/4963c8f54590056bd26f76b31d3352c8949c728f))
* **git:** request review on linked open PR from task panel ([#237](https://github.com/WebRunnerDev/PlotOps/issues/237)) ([813d68f](https://github.com/WebRunnerDev/PlotOps/commit/813d68f366efa9bc5a3b96b86daa1e1ceee412ae))
* **git:** request review on linked open PR from task panel ([#237](https://github.com/WebRunnerDev/PlotOps/issues/237)) ([1aaf6c3](https://github.com/WebRunnerDev/PlotOps/commit/1aaf6c361e9ae592f420ae1d84be70aa5b3178b5))
* implement GitHub webhook handler for pull request events ([2e98381](https://github.com/WebRunnerDev/PlotOps/commit/2e98381b1515d0dca840984d8a065bdf632d220f))
* implement settings section parsing and navigation functionality ([e78ce4c](https://github.com/WebRunnerDev/PlotOps/commit/e78ce4c7c74ed19986e8bf081ccb5efbecdb1867))
* introduce Epic and Story task types, update database schema and UI components ([cf197c9](https://github.com/WebRunnerDev/PlotOps/commit/cf197c954c6a48c3d3c38c8efe0f9c2ab3d81e07))
* **invite:** enhance invitation process with new modes and improved localization ([af58016](https://github.com/WebRunnerDev/PlotOps/commit/af580164a484dc28916f398e58ef7dda65a23449))
* **kanban:** replace input with textarea for task title and adjust handling ([4b9b997](https://github.com/WebRunnerDev/PlotOps/commit/4b9b997646bc3436843778fa45665dd88e167285))
* **mcp:** local JWT verification, CF rate limiting, action-log retention ([084cd73](https://github.com/WebRunnerDev/PlotOps/commit/084cd733c3765cd48f7a1868d921b3303f2016c5))
* **mcp:** local JWT verification, CF rate limiting, log retention ([3805bc4](https://github.com/WebRunnerDev/PlotOps/commit/3805bc4cc325cb490d5222246213b273d6c13cbf))
* **mcp:** remote Streamable HTTP server with OAuth 2.1 ([b422cc4](https://github.com/WebRunnerDev/PlotOps/commit/b422cc4ed32963698ccdd18019b768e891837e9f))
* **mcp:** return task-keyed git naming from task tools ([e8cd445](https://github.com/WebRunnerDev/PlotOps/commit/e8cd44531f5baed7fae70e1f49250bc03afbecfc))
* **mcp:** team members, structured task relations, rich-text hints ([c37e948](https://github.com/WebRunnerDev/PlotOps/commit/c37e948627fac924ea40506d473ac3fa73393b7b))
* **mcp:** team members, structured task relations, rich-text hints ([4f0d2bc](https://github.com/WebRunnerDev/PlotOps/commit/4f0d2bc2ebdcdb2d6e7568477ab61f01c754877a))
* **multi-repo:** «Web + API» demo Project in Guest Mode ([#333](https://github.com/WebRunnerDev/PlotOps/issues/333)) ([b7abe50](https://github.com/WebRunnerDev/PlotOps/commit/b7abe500ba7d9ec4ad5aef7f8ec32e0027cd96cf))
* **multi-repo:** Create Project with several Repositories at once ([#330](https://github.com/WebRunnerDev/PlotOps/issues/330)) ([5360eb1](https://github.com/WebRunnerDev/PlotOps/commit/5360eb11b60f8adcaa48556ba786fcdd20afaa3e))
* **multi-repo:** Git links per Repository in the drawer and aggregate PR badge ([#331](https://github.com/WebRunnerDev/PlotOps/issues/331)) ([da87d47](https://github.com/WebRunnerDev/PlotOps/commit/da87d47658dd5ae3935d6e186d4e5436c6ee00d3))
* **multi-repo:** introduce support for multiple repositories per project with updated task and board handling ([9e97b83](https://github.com/WebRunnerDev/PlotOps/commit/9e97b83fa7cd804f8ece874c9e70a5a27b2812e5))
* **multi-repo:** name multi-repo Projects, list every Repository, per-Repository base branches ([937f213](https://github.com/WebRunnerDev/PlotOps/commit/937f213f3fe7ef0e186209fb1da6d647ed450f82))
* **multi-repo:** name multi-repo Projects, list every Repository, per-Repository base branches ([c22d9ca](https://github.com/WebRunnerDev/PlotOps/commit/c22d9ca2ff3abf44dae4d720756690f9541e1a00))
* **multi-repo:** one CI/CD feed across every Repository of the Project ([#332](https://github.com/WebRunnerDev/PlotOps/issues/332)) ([8f6aa4a](https://github.com/WebRunnerDev/PlotOps/commit/8f6aa4af716d0d85c82d4a130938d0fb82462481))
* **multi-repo:** Project Settings → Repositories and Base branch per Repository ([#329](https://github.com/WebRunnerDev/PlotOps/issues/329)) ([78de575](https://github.com/WebRunnerDev/PlotOps/commit/78de575459cbe9684458f1bed4262fcadbcd740f))
* **multi-repo:** webhook matches by Repository and waits for all PRs to merge ([#328](https://github.com/WebRunnerDev/PlotOps/issues/328)) ([962ed79](https://github.com/WebRunnerDev/PlotOps/commit/962ed797ecbc5c82096aeaece0071220f1d0bbb6))
* **nav:** subtler section-slide transitions for project tabs ([b9750f6](https://github.com/WebRunnerDev/PlotOps/commit/b9750f671c31e43438c0453320aff34a1335238b))
* notifications Actor + Task Peek, CI log console, MCP git naming ([a4a7876](https://github.com/WebRunnerDev/PlotOps/commit/a4a78768a37f8a9bbe0f754c360c4dd7eebd5fab))
* **notifications:** seed Jira-like Guest inbox kinds and kind search ([6702ab5](https://github.com/WebRunnerDev/PlotOps/commit/6702ab531f900279477b67a32b9b5b4b99630250))
* **notifications:** show the Actor and open Tasks in Task Peek ([5158414](https://github.com/WebRunnerDev/PlotOps/commit/5158414500c34db555c8b81551f7af1c88f7149d))
* **notifications:** widen kinds for Jira-like Watcher events ([70d528d](https://github.com/WebRunnerDev/PlotOps/commit/70d528d523724e4aa5c2e2cbd18889ee51a176bb))
* PlotOps MCP server (OAuth 2.1 Worker) ([7ea95b6](https://github.com/WebRunnerDev/PlotOps/commit/7ea95b64c67d4ef1bfd23b66717180fab93b576a))
* **projects:** fix RLS policy to allow team admins to add projects ([3c65eec](https://github.com/WebRunnerDev/PlotOps/commit/3c65eec1be8920ea46235c619fd01fe7e0540942))
* **projects:** fix RLS policy to allow team admins to add projects ([1fa2026](https://github.com/WebRunnerDev/PlotOps/commit/1fa202650ab15b917d776b69e7db8ae3f3d8cf28))
* **projects:** rename a Project from Project settings ([#358](https://github.com/WebRunnerDev/PlotOps/issues/358)) ([eb4487d](https://github.com/WebRunnerDev/PlotOps/commit/eb4487d0617374222f32d8002b65f5421014929d))
* **projects:** rename a Project from Project settings ([#358](https://github.com/WebRunnerDev/PlotOps/issues/358)) ([0ac77ea](https://github.com/WebRunnerDev/PlotOps/commit/0ac77eac4a3c31bdb4fcb2eb4ce68de2bcb6da60))
* refactor send team invite function ([2e98381](https://github.com/WebRunnerDev/PlotOps/commit/2e98381b1515d0dca840984d8a065bdf632d220f))
* **security:** add security headers and CSP via public/_headers ([#277](https://github.com/WebRunnerDev/PlotOps/issues/277)) ([1126c11](https://github.com/WebRunnerDev/PlotOps/commit/1126c114c7c9f31a4d39d392ef042f51f1176265))
* **security:** security headers and CSP via public/_headers ([#277](https://github.com/WebRunnerDev/PlotOps/issues/277)) ([29a8cb3](https://github.com/WebRunnerDev/PlotOps/commit/29a8cb348251e62d2a8ae889f959523da6d12799))
* **seo:** enhance app shell SEO with localized labels and new page structure ([6ed820d](https://github.com/WebRunnerDev/PlotOps/commit/6ed820df050fa151fcb311c26668c7051d78f4ae))
* **seo:** reset document title in authenticated app shell ([f9c4340](https://github.com/WebRunnerDev/PlotOps/commit/f9c4340737ecf79ea8be73ef498b67b8f5c5ae31))
* **settings:** craft settings pages and gate git branch fields ([238b7f5](https://github.com/WebRunnerDev/PlotOps/commit/238b7f5468ff855b7965dd567fc8c1c5321d5183))
* **sprints:** Active carryover and multi live strips ([287a6d9](https://github.com/WebRunnerDev/PlotOps/commit/287a6d9a40ffcc55a1ad84d9a05e6bcd3b6ba3a6))
* **sprints:** allow multiple Active Sprints per Board ([428cc23](https://github.com/WebRunnerDev/PlotOps/commit/428cc23614fc35ca22026c53ca1c96dfc6b4ed68))
* **sprints:** clarify burndown pace and insights chart layout ([36e973d](https://github.com/WebRunnerDev/PlotOps/commit/36e973d5ad01c304496ca2f9c95024478471d10e))
* **sprints:** craft backlog planning hero with live sprint strip ([1464123](https://github.com/WebRunnerDev/PlotOps/commit/146412343129a097c3c1dba176e4af8d193c5277))
* **sprints:** enhance sprint closing dialog with carryover options and summary details ([#232](https://github.com/WebRunnerDev/PlotOps/issues/232)) ([d38b79f](https://github.com/WebRunnerDev/PlotOps/commit/d38b79f4345c09aacbc41d9cf43a7fe342e0e5bd))
* **sprints:** extend burndown and KPI series for burnup and velocity charts ([1daa960](https://github.com/WebRunnerDev/PlotOps/commit/1daa9604f62a5dbe5ecee56103bd3b96b17835a4))
* **sprints:** implement functionality to move completed tasks between Backlog and Closed Sprint ([1cb3809](https://github.com/WebRunnerDev/PlotOps/commit/1cb3809ccf53c052b6a0a89183bba095701e8832))
* **sprints:** jump between Active Sprint sections on the backlog ([a76461e](https://github.com/WebRunnerDev/PlotOps/commit/a76461e88ac26e8da5f5b86e3c906c0972ec5d8c))
* **sprints:** Kanban Active union filter and create picker ([dd32a52](https://github.com/WebRunnerDev/PlotOps/commit/dd32a52a2bd76b1db4e971d40f9da449b91acf8f))
* **sprints:** replace sprint charts with Bklit Line, Bar, and Ring ([841f589](https://github.com/WebRunnerDev/PlotOps/commit/841f5892af5c0e1dacb3bc79839bd5e03384ccb7))
* **ssg:** add spa.html fallback and pre-React auth session mask ([519f355](https://github.com/WebRunnerDev/PlotOps/commit/519f3556eed3811df1f5d35baabb46dd73709475))
* **tasks:** add drawer placement helpers and persisted preferences ([ae059a6](https://github.com/WebRunnerDev/PlotOps/commit/ae059a6f427383ca47be9fe32953281b910a41e5))
* **tasks:** add task drawer settings on the settings page ([1bd9938](https://github.com/WebRunnerDev/PlotOps/commit/1bd99388846224d12d3d654c5ce8b5badec2fb17))
* **tasks:** collapse long descriptions in the task drawer ([96d5b5f](https://github.com/WebRunnerDev/PlotOps/commit/96d5b5f60430d04cdffa636b91b1f838cf16ca2b))
* **tasks:** copy viewed comments as rich text ([0921539](https://github.com/WebRunnerDev/PlotOps/commit/0921539d7f6ad6364b99a433361d4a024aa5b728))
* **tasks:** enhance drawer resizing with Alt+Scroll functionality ([44936e7](https://github.com/WebRunnerDev/PlotOps/commit/44936e77b845eb55dbb0e05cbe2d20ad64a4c3cb))
* **tasks:** honor open-after-create preference when creating tasks ([74e81be](https://github.com/WebRunnerDev/PlotOps/commit/74e81be259f40406e9d4a8dfdc500744a5f87295))
* **tasks:** let users choose Copy all clipboard fields ([646d577](https://github.com/WebRunnerDev/PlotOps/commit/646d577cbda0a3d7f55bbe7369c0fe84b1a1fa86))
* **tasks:** pick sprint when moving a task to another board ([e25c676](https://github.com/WebRunnerDev/PlotOps/commit/e25c67600c35d55177ab412fbad60fdde59c7dc1))
* **tasks:** read Team Tasks across a Team's Projects ([#271](https://github.com/WebRunnerDev/PlotOps/issues/271)) ([2e7b557](https://github.com/WebRunnerDev/PlotOps/commit/2e7b5575ad71b34d27d2e5617c9d6cde27015147))
* **tasks:** redesign drawer GitHub block — one row per Git link, action menus, undo unlink ([#350](https://github.com/WebRunnerDev/PlotOps/issues/350)) ([3c922da](https://github.com/WebRunnerDev/PlotOps/commit/3c922daedd8897aabcf3e3e341cca9f15d2cb116))
* **tasks:** redesign drawer GitHub block ([#350](https://github.com/WebRunnerDev/PlotOps/issues/350)) ([ab4c1c6](https://github.com/WebRunnerDev/PlotOps/commit/ab4c1c64a7828fcc158649a51949644fdc9c3ed6))
* **tasks:** resize task drawers with wheel on edge handle and header ([67ae454](https://github.com/WebRunnerDev/PlotOps/commit/67ae4547eaf6007c9f932bd7305ac1532ca59b71))
* **tasks:** support side placement and swap animation in task drawer ([f3e996f](https://github.com/WebRunnerDev/PlotOps/commit/f3e996fb4e8cc414fa46cf223dd987df778ca24e))
* **tasks:** Task Peek drawer that opens a Task off its Board ([5076ef1](https://github.com/WebRunnerDev/PlotOps/commit/5076ef1ce0e40e1a699ba0195cd8b2de413f6428))
* **tasks:** track in-drawer task swaps for remount animations ([d5a807a](https://github.com/WebRunnerDev/PlotOps/commit/d5a807a8a804032c1aa944b86966cd18df95fef9))
* **team-tasks:** Team Tasks list at /teams/$teamId/tasks ([#271](https://github.com/WebRunnerDev/PlotOps/issues/271)) ([02b8c30](https://github.com/WebRunnerDev/PlotOps/commit/02b8c3070c8f3ccb26f96d2797df4728e3f316aa))
* **teams,command-palette:** entry points to Team Tasks ([#271](https://github.com/WebRunnerDev/PlotOps/issues/271)) ([d754cca](https://github.com/WebRunnerDev/PlotOps/commit/d754cca2bd87b95968c80e013e76c8c2d54d083c))
* **tests:** add tests for Turnstile token verification and client IP extraction ([6ec585a](https://github.com/WebRunnerDev/PlotOps/commit/6ec585a0dec19bc001845efc7e58bb4a91a6c71b))
* **top-bar:** project switcher in the breadcrumb ([46cdf32](https://github.com/WebRunnerDev/PlotOps/commit/46cdf32e3c8505b7ebc7188acabea771dba96abb))
* **top-bar:** project switcher in the breadcrumb ([#270](https://github.com/WebRunnerDev/PlotOps/issues/270)) ([ddf71fa](https://github.com/WebRunnerDev/PlotOps/commit/ddf71fab19adac048999682057df0b2e333f7853))
* **turnstile:** implement server-side verification for Turnstile tokens ([6ec585a](https://github.com/WebRunnerDev/PlotOps/commit/6ec585a0dec19bc001845efc7e58bb4a91a6c71b))
* **ui:** add CollapsibleClamp for long expandable content ([5ceb05b](https://github.com/WebRunnerDev/PlotOps/commit/5ceb05bb3a62ff849d7b7c0c0db3dbc4e320f844))
* **watch:** enroll Watcher on Comment create ([f6d774c](https://github.com/WebRunnerDev/PlotOps/commit/f6d774c1dada958901b351bd2aedacfac2f8b573))
* **watch:** manage Watchers UI in Task drawer ([5a1c34c](https://github.com/WebRunnerDev/PlotOps/commit/5a1c34cf34ccdef963b433f3bd576d527da8c888))
* **watch:** notify previous Assignee and Watchers on clear ([8082708](https://github.com/WebRunnerDev/PlotOps/commit/808270806109287d845920e69daab7d43cc4fd83))
* **watch:** notify Watchers on Comment create with Mention dedupe ([18ab174](https://github.com/WebRunnerDev/PlotOps/commit/18ab17439430f507ecb76d064436cb26f4e49c9c))
* **watch:** notify Watchers on title and description changes ([9483d56](https://github.com/WebRunnerDev/PlotOps/commit/9483d569f2521a24aa7230bbabdf2655df87a212))
* **watch:** role-gated manage Watchers API and RLS ([fd9d997](https://github.com/WebRunnerDev/PlotOps/commit/fd9d997b5abe52f1f90d7657f2b4c4f311d7cba6))
* **watch:** sticky enrollment without auto-Unwatch on stake loss ([73b9768](https://github.com/WebRunnerDev/PlotOps/commit/73b97688c7a86880295910f06e95fa106964a72c))
* What's new page and automatic releases ([#389](https://github.com/WebRunnerDev/PlotOps/issues/389)) ([f150538](https://github.com/WebRunnerDev/PlotOps/commit/f15053882a489187dd1907c32f2e953df2771042))


### Bug Fixes

* **app:** overlay boot screen until auth entry redirect completes ([a05e0d1](https://github.com/WebRunnerDev/PlotOps/commit/a05e0d1d770584ffeafd4e9a7830916de1db842b))
* **auth:** confirm persisted session before finishing boot ([14bed0a](https://github.com/WebRunnerDev/PlotOps/commit/14bed0adcf85432fe92409829582df74a00af2aa))
* **auth:** refresh Turnstile before signup confirmation resend ([#292](https://github.com/WebRunnerDev/PlotOps/issues/292)) ([c83a682](https://github.com/WebRunnerDev/PlotOps/commit/c83a682d96f30046d53a69d9f0e8aec7bcbfa569))
* **auth:** stop multi-tab sign-outs and per-navigation Auth round trips ([c7623c0](https://github.com/WebRunnerDev/PlotOps/commit/c7623c08f1d1cfa6d3dafdf03e6a5e7c576f468c))
* **auth:** stop multi-tab sign-outs and per-navigation Auth round trips ([a547224](https://github.com/WebRunnerDev/PlotOps/commit/a54722438f1b5d502777976cf1d619b7e6f01168))
* **charts:** align Properties type exports and bundle visx for SSG ([8e942cd](https://github.com/WebRunnerDev/PlotOps/commit/8e942cd6e87cea125fb25204d3df16d1bc5e4d04))
* **db:** allow cascade delete of system custom fields with project ([62a9725](https://github.com/WebRunnerDev/PlotOps/commit/62a972528fc6e63f3e69a0d9bc5a76a2a85ea1c1))
* **deps:** patch high/critical advisories in production deps ([#281](https://github.com/WebRunnerDev/PlotOps/issues/281)) ([a721972](https://github.com/WebRunnerDev/PlotOps/commit/a721972ee74e3e6c94c90f54dbbc1a99d5970aee))
* **deps:** pin @emnapi/core and runtime for Cloudflare npm ci ([c3bbf61](https://github.com/WebRunnerDev/PlotOps/commit/c3bbf61fb853e2a92546d399d1de3a573e0939c9))
* **editor:** block-select overlapping tables and dismiss stuck selection bubble ([5122501](https://github.com/WebRunnerDev/PlotOps/commit/5122501a73b702be110303732b391c6a7ad0cdfb))
* **editor:** hide formatting bubble on read-only rich text ([4df6412](https://github.com/WebRunnerDev/PlotOps/commit/4df6412b208a27dab44721387185e2c741783a25))
* **git:** don't report success when merging an already-merged PR ([d2af037](https://github.com/WebRunnerDev/PlotOps/commit/d2af03703756a7e5279754f5837c0130abf5cdb0))
* **git:** drive drawer PR actions from GitHub's live PR state ([6f11a83](https://github.com/WebRunnerDev/PlotOps/commit/6f11a83c38d6d862123c19519134474e9a2705aa))
* **i18n:** replace designer placeholder copy and fill missing keys ([e6c54ca](https://github.com/WebRunnerDev/PlotOps/commit/e6c54ca3e59f0835860daa8aa4c69117f1aa93a5))
* **i18n:** replace designer placeholder copy and fill missing keys ([8b60156](https://github.com/WebRunnerDev/PlotOps/commit/8b6015653f8565c86c7c26cb968d6d93765161a9))
* **i18n:** replace designer placeholder copy and fill missing keys ([d2f65c4](https://github.com/WebRunnerDev/PlotOps/commit/d2f65c4448433bd9ff0f6035acf1b7a0301f70d7))
* **layout:** clip overflow-x so TopBar stays sticky ([3555159](https://github.com/WebRunnerDev/PlotOps/commit/3555159a80b95f1a32194fc9590719ccde8d535a))
* **mcp:** adapt tools and tasks GRANT check to the multi-repo schema ([#337](https://github.com/WebRunnerDev/PlotOps/issues/337)) ([ed70e60](https://github.com/WebRunnerDev/PlotOps/commit/ed70e60d882502f267de2b64f556451e5b78a25c))
* **mcp:** advertise resource_metadata in WWW-Authenticate ([f583b84](https://github.com/WebRunnerDev/PlotOps/commit/f583b84d8aa78eb956164900724bf84ae49f68e4))
* **notifications:** open add-watcher Combobox upward to avoid clipping ([06d3610](https://github.com/WebRunnerDev/PlotOps/commit/06d36103078635af0b5460a189eb01555e2a0437))
* **notifications:** preserve project filter when opening inbox from board ([e575fdc](https://github.com/WebRunnerDev/PlotOps/commit/e575fdc00e97336d59ca9b28c5ade90a86efa697))
* **oauth:** accept opaque Supabase authorization ids on consent ([f90f82f](https://github.com/WebRunnerDev/PlotOps/commit/f90f82f6ae033fb9026c8f87998ebb132d79dbbf))
* **oauth:** accept opaque Supabase authorization ids on consent ([3c1a19e](https://github.com/WebRunnerDev/PlotOps/commit/3c1a19ee05ed86e1bffb9836572a0672d5851aec))
* **oauth:** allow app-scheme callbacks on MCP consent ([d4b63e7](https://github.com/WebRunnerDev/PlotOps/commit/d4b63e7e2371e5f98da6ff2edb974480ee049453))
* **oauth:** allow app-scheme callbacks on MCP consent ([06b331f](https://github.com/WebRunnerDev/PlotOps/commit/06b331f32c2b97ea290a404e7f68b3db6873f0f8))
* **pages:** stop spa.html redirect loop on Cloudflare ([#259](https://github.com/WebRunnerDev/PlotOps/issues/259)) ([f8e02a2](https://github.com/WebRunnerDev/PlotOps/commit/f8e02a26428420701449137109a835a51abadb68))
* **projects:** keep empty collaborator suggest step usable ([7e82b72](https://github.com/WebRunnerDev/PlotOps/commit/7e82b7273ac222888a28702b36fe7bc868e37f19))
* **projects:** Project is private while any linked Repository is ([#360](https://github.com/WebRunnerDev/PlotOps/issues/360)) ([dd85969](https://github.com/WebRunnerDev/PlotOps/commit/dd859699058466fa726a352140cc8f05195ae977))
* **projects:** Project is private while any linked Repository is ([#360](https://github.com/WebRunnerDev/PlotOps/issues/360)) ([a97f7fc](https://github.com/WebRunnerDev/PlotOps/commit/a97f7fcd6f984f79d67d5527175f68dcd9bf42c2))
* **security:** resolve open CodeQL alerts ([#281](https://github.com/WebRunnerDev/PlotOps/issues/281)) ([3b96b86](https://github.com/WebRunnerDev/PlotOps/commit/3b96b86a0538189725332de9e35b4fda56a68ff5))
* **security:** revoke TRUNCATE on public tables and scope task-media writes ([#280](https://github.com/WebRunnerDev/PlotOps/issues/280)) ([2731c1d](https://github.com/WebRunnerDev/PlotOps/commit/2731c1d932c60bbab5c6e1f66515d3b203cb1464))
* **sprints:** enlarge sprint report move-tasks control ([40725a5](https://github.com/WebRunnerDev/PlotOps/commit/40725a5438eab383943924c021177cfe032bad79))
* **tasks:** clear Done-refusal toast latch on empty drag commit ([a4aa0c7](https://github.com/WebRunnerDev/PlotOps/commit/a4aa0c7e7920fb62f1a85e083f37219d77c3d982))
* **tasks:** ensure selectedTaskId is defined before comparing with urlTaskId to prevent unnecessary updates ([b12a4b6](https://github.com/WebRunnerDev/PlotOps/commit/b12a4b62c4b64e880ccc935e85d9d6c6c0fcb161))
* **tasks:** push URL when selection changes while query is stale ([9f2f8ae](https://github.com/WebRunnerDev/PlotOps/commit/9f2f8ae68c32ab40abe2bfabbc4d420e42433213))
* **tasks:** truncate long board names in task drawer controls ([c082de2](https://github.com/WebRunnerDev/PlotOps/commit/c082de29fa5a45906fb53c4d70304b5c2ff70343))
* **tasks:** update idle timer reference type in useCapturedWheelSession ([31d0f7b](https://github.com/WebRunnerDev/PlotOps/commit/31d0f7b170c06b59a12441d40917bf5ab4b847a6))
* **ui:** let custom text-* utilities override shadcn font-size defaults ([6915dc3](https://github.com/WebRunnerDev/PlotOps/commit/6915dc3ece2514ce676a9402b01f8e8193bacbe6))
* **ui:** overlay CollapsibleClamp expand on the fade ([c4a9adb](https://github.com/WebRunnerDev/PlotOps/commit/c4a9adb9e6a2f983fa1546ba994f2d6ffa9fe881))
* **ui:** widen main content shell and normalize page padding ([085701f](https://github.com/WebRunnerDev/PlotOps/commit/085701f3937d9f8943b9dc683e77d9593f039329))
* **watch:** refresh Watchers UI when Author or Assignee changes ([7742a33](https://github.com/WebRunnerDev/PlotOps/commit/7742a3319be76305b18ec1ae8e949a1c26ee3162))


### Performance Improvements

* **bundle:** lazy-load the rich-text editor and PR diff dialog ([#384](https://github.com/WebRunnerDev/PlotOps/issues/384)) ([2cfe473](https://github.com/WebRunnerDev/PlotOps/commit/2cfe4733e079773921ee9e59964f2251ae6e9595))

## [1.0.0](https://github.com/WebRunnerDev/PlotOps/releases/tag/v1.0.0) (2026-09-02)

First stable release. Notes: [docs/releases/v1.0.0.md](docs/releases/v1.0.0.md).
