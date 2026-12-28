# Changelog

Meaningful changes to this repo, newest first. Not every commit is listed
individually where several form one logical change — see `git log` for the
full commit-level history.

## Unreleased

- **Broken, missing and misnamed content is answered for what it is.**
  - A list file that was never published reads as "none of this kind is published", as the player reads it. It used to end in "could not be read".
  - A file every item needs (rules, segments, themes, pages) that answers an error is a possible cause, with what the player goes without.
  - An item called by the wrong kind ("the Start the tour tooltip", which is a launcher) is found and checked, and the answer says so.
  - Steps are counted in the order the player shows them, also when the file lists them in another.
  - An auto-trigger rule that starts another workflow, or one that is not published, is named.
- **More ordinary sentences start the right thing.**
  - Other words for an item ("the pulsing dot", "the i icon next to the field", "the message box at login") are read as that item.
  - Requests about people and rights, usage figures, certificates, exports and who changed what get their "Not checked here" card.
  - Without an AI key, a how-to question on such a topic also gets the card when Ask Dapty has no answer.
  - A message with one problem to check and one that no page shows ("the usage numbers are off, and the widget is not showing") gets the check and a "Not checked here" note. The second part used to be dropped.
  - "Issue with Apty, please check" is answered with a question. It used to start the widget check.
  - Words of a sentence about a validation are no longer taken for its name. The answer could say that no validation of that name is published.
- **A pasted text with thousands of spaces no longer freezes the side panel.**
- **A slow content file no longer leaves an empty wait.** The live checklist starts after a second and shows which file is being read.
- **A page closed while the check reads it** is reported as closed. The answer used to blame Chrome's site access setting.
- **The answer starts with the cause.** Then come the fix, who can do it, and the evidence.
  - Of several causes, the one that keeps all of Apty off the page comes first, and the answer says the others cannot be seen until it is fixed.
  - A question about one item now also finds that no environment covers the page (5.x). It used to say "no cause in the files".
  - A 4.x tooltip, launcher, validation or announcement is answered from its own checks. The first line used to call it out of scope.
- **"The button in the step does nothing"** follows the button to what it opens, and says when that is not published, or not shown to this user or on this page.
- **"No issue found" says what to do next.** It lists the areas that were checked and are fine, what was not decided and why, and the most likely remaining step for this symptom.
- **When the Agent cannot read something, it says why and what to do**: a page Chrome keeps extensions off, a site your policy blocks, the browser's error page, site access that is not granted, no page open, or a content host this computer cannot reach.
  - 4.x: a content host the Agent could not reach was given as the reason the widget is missing. It is no longer called a cause.
- **Follow-ups keep the last question.** "What about the other tooltip?", "same for the launcher", "it also shows twice", "and on this page?" and "I published it, check again" are answered for the item, kind and problem of the last question, and the answer shows the question in full. A name typed after "Which item?" picks that item.
- **Two problems in one message are both answered.** The Agent checks one and offers each other one as a button. A missing widget comes first, because nothing else shows without it.
- **"Hidden behind our header" is checked on the page.** When something of the page covers the widget, a balloon, an icon or an announcement, the Agent finds Apty's boxes on the page and says which element lies over them.
  - It tells apart a dialog, popover or full-screen element in the browser's top layer, which is above every z-index, an element with a higher z-index, and an overlay you can see through that takes the clicks.
  - 4.x: it says when Max Z-Index in Admin is what keeps Apty below the page.
  - When nothing of Apty is drawn at that moment, it says so and asks to run the checks again with the covered content open.
- **4.x: the page's own CSS changing Apty's balloons** is answered with how many of the page's style rules match what Apty draws, and what they set.
- **A question about how Apty looks is answered from the published themes.** It used to end in "No issue found" with no theme read.
  - 5.x: a theme that is not published (the default one is drawn in its place), content still on Apty's built-in theme, or on another theme than the one you changed, a font the player does not have, no custom CSS in the theme in use, a text or background colour the player replaces, and which colour the buttons take on this Client.
  - 4.x: a theme that is not published (nothing is drawn in its place), no default theme, content on another theme, no custom CSS, custom CSS that also changes your page, and custom CSS that misses the validation icon before Client 4.29.11.
  - The colours and font as published are listed, to compare with what you expect.
  - Themes that could not be read are said to be not checked.
- **The 5.x check for a missing default theme works.** It looked for the setting in the wrong place in app-data.json, so it never ran. A widget question gets it too: without that theme the player does not start.

- **Known defects of older Clients are named, with the release that fixes them.** Each needs the older release and content that meets the defect; when the Client's version is not known, nothing is said.
  - 5.x: a rule that compares numbers (before 5.2.5) or a page variable that is not set (before 5.2.4) and comes out the wrong way on this page; a balloon or a validation message away from its element; a highlight left on top of the page's dialog; disabled languages still offered; "Done" always in English; YouTube, Vimeo and uploaded videos that do not play.
  - 4.x, as possible causes: a launcher clicked again takes its step away; one stored value switches every segment off; changes in a shadow root, a frame the player has not entered, a step passed over in a frame, an item drawn too far right in a scrolled frame.
- **Rules that compare numbers are decided the way the installed Client decides them.** The Agent used the older Client's way for every version, so it could call a rule false that is true on Client 5.2.5.

- **More questions that no page can answer get their "Not checked here" card**: signing in to Studio or Admin, work that does not save there, roles and invitations, analytics that differ or are late, single sign-on, publishing, exports, change history, and an on-premises install's servers.
  - The card comes from where the problem is and what goes wrong there. "The launcher we made in Studio does not show" is still a check.
  - Each card says who can fix it. The analytics card can also check whether this page blocks what the player sends.
  - "Studio can't pick this element" still runs the page check, now with the Studio advice closed below it.
  - A message that names such a place but no failure gets the picker, opened on that topic.

- **What a move from 4.x to 5.x leaves behind is named**, whether or not the question says "migration":
  - Stated: nothing published for the tenant on this content host; a workflow in the list whose steps file is not published; a step the player rejects, also when the question is that the workflow does not open; a visibility rule that is not published; a tooltip, launcher or validation with no selector.
  - A rule that was set to Hide on 4.x. 5.x shows an item only while its rule is true, so such an item is hidden everywhere else, or shows exactly where it should not.
  - Possible: floating steps with no stored position, drawn in the middle; application scripts left as drafts, and the rules that need what they set; an element script that looks in the parent page.
- **A page key only another item's rule reads is no longer given as the cause** of the item you asked about.

- **A question about the widget checks everything about the widget.** It used to look at the environment and the segments only.
  - The same run now also looks for the player on the page and in the page's build, a second player, a content policy that blocks the script (Injected mode), two environments that match the page, the theme and custom CSS, and the 4.x sign-in that holds the player back.
  - When the widget's own checks are fine and the page has the cause, the cause is the headline.
- **Facts that can be the cause are named as possible**, only for the problem they can cause:
  - 4.x: a validation that lets the save through before Client 4.29.17, a workflow or knowledge content that is only under a tag, a link that opens in a new tab, onboarding items that are not published, activities that are off, a language picker with nothing in it.
  - 5.x: an announcement no button ends, a page in a language the application lacks.
  - Both: a validation with no validator.
  - A 4.x announcement seen by the wrong people: whoever opens its link gets it, whatever its segments say.

- **"It shows too much" has an answer.** Every check asked what stops an item, so "everyone can see our tooltip" ended in "No issue found". Now:
  - Shown to too many people or on too many pages: the cause is stated when no visibility rule and no segment limits the item. When one does, the rule or segment to look at is named as possible. On 4.x the answer also says that segments do not limit a person who is in none of them.
  - Still shown after its end: whether the item has an end date, and that the 5.x player ends nothing on a date.
  - Starts at every visit: the auto-trigger's frequency, or that the workflow has no auto-trigger, so something else opens it.
  - A script that runs again and again: the 5.x scripts set to run on DOM change, or the 4.x rules that have a script.
- **More ways of saying it start a check**, with no AI key too: "everything shows twice", "the steps are all centred", "our theme colours are gone", and most sentences that say what is wrong without the word the patterns knew. The result says how the sentence was read. A sentence that names no kind of content still gets the picker.
- A workflow that is "not in the widget" is no longer said to fail because its auto-start already ran: that was never what was asked.

- **A problem said to have come with the migration gets its check.** "After migrating to 5.x the Owner help tooltip is not showing" used to end in "Not checked here". It now runs the same check as without the migration words, with the migration advice closed below the result. A question about what the migration itself left out is still handed off.
- Every "Not checked here" card has **Check it anyway**: the question gets its check, or the two-click picker, and never the same card again.
- **A published item is never called unpublished because of how the question was typed.**
  - "The Owner help tooltip does not show up" now finds "Owner help". Before, words of the sentence could end up in the name, and the check reported a tooltip nobody has as not published.
  - "Not published" is said only of a name you gave as one: in quotes, after "called", or by its id. Anything else that is not found is asked for: **Which item?**, with the nearest published names to click, a search box for a long list, and "It's not in this list".
  - When only one item of the kind is published, that one is checked and the result says so.
  - The AI's own checks follow the same rule: a name it read wrongly gets the question back, not a verdict.
  - On 4.x, an empty tooltip, launcher, validation, announcement, knowledge content or onboarding file is now the stated cause; the check used to end with nothing found.
- **The last answer is kept.** A chat is saved as soon as its answer finishes, not a second later, so reloading the panel right after an answer no longer loses it.
- **Rollout and enterprise readiness.** What an SE sees:
  - Under every check result: "Was this verdict right?". The votes are counted on your device, by rule and version, with no text; **Copy verdict report** in Options → General → Feedback copies the table, and a thumbs down offers a report of that one verdict.
  - Options → General → **What I can and cannot check**, taken from the checks this version has. Topics handled elsewhere are listed, but the chat does not recognize each of them yet.
  - "This check is paused; collect: …" when Apty has switched a wrong check off by policy (`disabledRules`), without a new version.
  - Where the organization provides the AI key (`allowPersonalKeys: false`), Settings and the chat say so, and a key you typed before is no longer used.
  - A 4.x launcher, tooltip or knowledge item is no longer reported as "not in flow.json": its name is not looked for among the workflows.
  - A 4.x onboarding task is no longer reported as a workflow that is not published.
  - For Apty: `npm run golden` asks the Agent's own answer path 121 support questions on made-up tenants and fails on one confident wrong answer; a deployment guide for IT, an upkeep plan and a readiness record.
- **A problem in any wording gets an answer, with or without an AI key**:
  - More wordings go straight to their check: seen by the wrong people, on some pages only, late, repeating, no balloon, skipped steps, stopping on a page change, an old Client, two widgets, one environment showing another's content, scripts and validators that are always true or false.
  - An item is found by its name anywhere in the message, in any case and with a typo. When the nearest name was used, the result says so.
  - Topics the Agent cannot check from a web page (mobile, Desktop Widget, Desktop Studio, SSO, PDF export, analytics data and others) get a fixed answer: why, what to collect and the KB page ids. No check runs and nothing is requested.
  - A message nothing recognises gets a two-click picker (what it is about, what is wrong) in place of the "add a key" card. "Ask in my own words with AI" there still leads to the model.
  - With a key, one small request may choose the route first; the answer says what it was read as and offers to change it. Admins can keep item names out of it with `classifierSendsNames`.
  - "What does flow.json mean" and "what should I copy" are answered per version with no model.
  - "It does not start on this page" for a 5.x workflow now also looks for the page it starts on.

- **Wrong verdicts, corrected against the players' code (audit of 2026-12-25)**:
  - A 5.x item with no name in the user's language but with an English one is no longer a failure: the player shows English, and the check says so. It fails only when both are missing.
  - The Injected loader's two console messages are two findings: no environment matches the address (LOG-03a), and app-urls.json could not be read (LOG-03b, look at the network, a proxy or the page's CSP).
  - 4.x announcements follow the Client's version: from 4.29.17 one that a segment lists is hidden until one of its segments is active, and from 4.29.10 a goal alert is no longer kept to users at risk. The version comes from the page in Injected mode and from the installed Client in Extension mode, which needs the optional permission the card now offers. When it is not known, the row says what each version does.
  - A 5.x script that calls the 4.x API (`letzNavApi`, `LetsNav`) is reported (SCR-25), as is a custom validator that reads `context`: 5.x has neither.
  - A step in a cross-origin frame that the 4.x Client was not built for is no longer called reachable; the row says where in Admin to add the frame's address.
  - Ask Dapty: ai-service's fixed apology no longer counts as an answer, a self-hosted tenant is told its AI assistant is always off, and the origin check accepts http as well as https.
  - One rule with an invalid pattern no longer makes every other rule fail, from player 5.2.5; before it, the player does lose them all, and the check says which applies.
  - With 4.x publishing off, a tooltip, launcher or validation missing from the published files is a lead, not a failure.
  - The support bundle asks for the files each version really publishes.
  - Next steps corrected: a new 4.x application address needs "Rebuild & Push", not a publish; a workflow that already auto-started is tested in a private window; the players' own logs are switched on first (5.x log level, 4.x from 4.29.12).
- **Checks follow the Client's release**: a row whose answer changed between releases says what the Client on the page does, or what each release does when its version is not known.
  - 4.x, up to rc-4.29.20: the page's CSP nonce (4.29.5), hidden frames (4.29.5), Sval for injected scripts (4.29.6), host access (4.29.7, optional from 4.29.17), Ignore DOM events (4.29.5 and 4.29.11), window variables and the injected segment script's window (4.29.11), route changes (4.29.14), a run in a new tab and disable sets off screen (4.29.17). A 4.x Client's blocked load now cites the 4.x card.
  - 5.x, up to rc-5.2.5: the new panel has no reminders, always has Checklists, shows Resources only with the AI assistant off, and its closed button is always the Need Help pill; the user's file is retried and never saved over while it cannot be read; a weekly announcement shows on the days chosen in Studio, where before 5.2.5 it shows a day late.
- **What the player itself says, and where it runs**:
  - 5.x: with the widget's dev-mode panel open, its "Connected segments" and "Connected rules" are read. Where they differ from the Agent's results, the answer says what the player decided.
  - 4.x: the elements the player marked on the page are read, so a tooltip, launcher, validation or running step it has attached is a fact and not a guess.
  - A 4.x and a 5.x player on one page, and an Injected 5.x player that is only in a frame, are findings that name the deployment to change.
  - When the message names another environment of the application, its segments, rules, announcements and segment script are compared with those of the page's environment. Nothing more is requested when none is named.
  - 4.x steps show every way they move on and their highlight. A 5.x announcement no button can end is reported. The step wait shown is the application's own from 5.2.4.
  - "It shows on first load but not after I navigate" is answered for tooltips, launchers, announcements and validations, not only workflows.
- **Each rule cites its own KB card where one is known**; the rest cite their version's workflow card. `docs/development/kb-cards.json` lists them (ids and dates only), `npm run audit:kb-cards` checks it in preflight and CI, and `tooling/scripts/kb-refresh.mjs` is run by hand to find changed cards.
- **The coverage audit compares every cited range with the release customers run**, and fails when the lines differ and the rule neither splits by release nor says why it stays the same.
- **Fixed: "Read Apty's published files for the page" off now stops every read.** With the switch off, a question that needs the user (such as a workflow that does not start by itself), or a case with given IDs, still read files from the content host, the user's own history file included.

## 0.2.3 — 2026-12-18

- **A publish made during a case is no longer missed (live 4.x check, 2026-12-18)**: a case kept every content file it read, and the host's "not published" answers, until the case closed or Re-check, so after publishing a change in Studio the same chat answered from the old copy (for a flow hidden from the widget after an earlier question: "not published") until the extension was reloaded. A copy, or a not-published answer, is now reused for one minute (one check run's reads); after that the next question asks the host again, conditionally, so an unchanged file costs a 304.
- **5.x split steps by player release**: from player 5.2.5 (apty-dap rc-5.2.5, bc82576a) a split checks its rule for the split's own `waitForSplit` seconds (rounded up, at least 5, at most 60) instead of always 5 times; the step check says which applies, or both when the player's release is not known.
- **The coverage manifest follows the current 5.x player**: the 10 cited ranges that moved or changed after a2d73e67 cite their lines at apty-dap 17b89ffd (eight moved, a "Done" label inside the focus-lock range, the split step's new wait), and `audit:apty-drift` passes at apty-dap HEAD.
- **Scripts, from the player-code audit**:
  - SCR-06/5x: a DOM_CHANGE or APPLICATION_LOAD script that reads a page global in Extension mode is reported, as application scripts run in the isolated world and reach page globals only through `apty.getWindowVar`.
  - SCR-23/5x (new): a 5.x rule, click, announcement or application script that waits 5 s or more (a literal `setTimeout`) is read as null by the player, which stops waiting after 5 s; a candidate, as it is read from the text.
  - SCR-08/5x: a rule script's element lookup that finds nothing in the top frame is "?", not a lead, as the player runs rule scripts in every frame and counts any frame's match.
  - SCR-08/4x: an isolated injected 4.x player runs the segment script in its own frame, so its lookups are "?" instead of being checked against the page.

## 0.2.2 — 2026-12-18

- **A 4.x and a 5.x Client on one machine (live 4.x check, 2026-12-18)**: an SE with both Clients installed has both players on every page. The Agent now checks the one whose tenant has an application that matches the page, for the intake (no "Apty version" question, the version and tenant are filled in from the page) and for the published-name lookup, so "‹name› not visible in widget" with no kind finds the 4.x workflow and runs its check instead of the widget check. When both or neither Client's application matches the page, it says so and names each tenant with its version. Before, the case asked for the version, and the name lookup read the 5.x tenant's files and fell back to the widget check.
- **Custom scripts and rules, checked against the 4.x and 5.x players' code**:
  - LD4-D-41 counts a feature flag as partial only when the 4.x player reads it and it has no `status`; value flags with a numeric status (`publishingEnvironments`, `contentLength`, `contentLengthConfig`) are no longer reported.
  - A 4.x segment's storage or window-variable condition with "not equals" or "is not in list" holds when the page has not set the value, as the player keeps the key with no value; the row says so instead of "never matches", and the other relations say "not set at the time of this check". The 4.x segment evaluator does the same.
  - "The segment script returns nothing" (SCR-04/4x) is a failure only when a segment or a Custom user ID reads its result; with rules only it is "?", and with neither it is information.
  - SCR-11/4x: an isolated injected 4.x player keeps the segment script's result in its own frame, so a key the page does not show is "?", not "missing".
  - SCR-14/5x: an application script that returns a list is merged by the 5.x player as numbered keys; the finding says that instead of "not merged".

## 0.2.1 — 2026-12-17

- **Chrome Web Store readiness (2026-12-17)**, so Apty's SEs can install the Agent from a private store listing:
  - The Web Store package is its own build (`tooling/scripts/build-store-package.mjs`, `APTY_STORE_BUILD=1`) that runs no code from outside the package: it has no `run_console_command` tool, no `execute_skill_script` tool, and no Skill execution switch, and it never runs skill scripts whatever was stored. The script fails if either tool is still defined in that build. CI runs it on every pull request, and the release workflow and the dry run package the store zip from it. The unpacked and enterprise zip keeps both features.
  - The side panel and Options header say "Apty Agent", the extension's name, instead of "Apty Live Debugging".
  - The five store screenshots are taken again, from the store build.
  - `docs/store/WEB_STORE_LISTING.md` answers "No" to remote code, justifies `webRequest`, says how to host the privacy policy, how to keep the listing private to Apty accounts, and what to do once the store assigns the listing's ID. The pilot guide says how to install from the store.

- **Pilot-readiness fixes (2026-12-15)**, from an end-to-end review before the SE pilot:
  - A name that only part of one published name contains ("Export" for "Export a report") is still checked under that published name, and the card and the transcript now say so: "No tooltip is named “Export”: this checks “Export a report”, the only one whose name contains it."
  - A 5.x `segment.json` or `rule.json` that is an empty list is read as holding no segment or rule, not as unread: the content, widget, Ask Dapty and 4.x checks and the rules question no longer say "segment.json could not be read". An empty workflow steps file means no entry points. When `segment.json` cannot be read, the rules question says the segment rules are not known.
  - A content file that answers with an HTTP error is reported by its status code even when its body is an HTML or XML error page, instead of "not valid JSON".
  - A content file that answers 200 with a body that is not a list is reported as rejected by the player (SCH-02), so the player has none of its items, instead of "not published here". On 4.x with publishing off, `flow.json` is not where the player takes its flows, so it is not blamed.
  - A word in an item's quoted name or in a named page ("the Settings page", "“Clicks report”") no longer stops the message from running a check.
  - The debugger session the side panel attaches is detached when the panel closes, and a stale session the Agent left behind is replaced; a tab another debugger (DevTools) holds is never taken.
  - `PRIVACY.md` says that a rules check reads the window paths, storage keys and cookies the published rules name, and how their values are masked. The pilot install, update and problem-report guide with the known limitations is `docs/release/PILOT_INSTALL.md`.

- **Live-test fixes (2026-12-14)**, from four checks on a 5.x tenant:
  - A 5.x content file that is an empty list (`launcher.json` answered HTTP 200 with `[]`) is the environment's published list: the check says no item of that kind is published here, so the one named is not, instead of "Could not read Apty's data" and "read its status code and the Console". The element check says the same.
  - A question about a 5.x workflow's rules reads the workflow's own steps file and lists its entry-point rules; when the file cannot be read it says the entry-point rules are not known. Another workflow's steps file is never read as this one's.
  - A DOM_CHANGE application script's SCR-14 (result not a record) and SCR-08 (lookup finds nothing) findings stay in the Scripts rows as information when no rule and not the user ID read `window.aptyAugmentation`, instead of appearing under "Possible causes to check" in every case.
  - A question that only asks for an item's rules shows the rules, with no "No cause in the files" verdict and no possible causes to check.
  - After "not published here" the next step is "After publishing it to this environment, reload the problem page and check again".
- **DOM Readiness DR1 (2026-12-13)**, behind the org policy flag `domReadinessV2` (off by default; with it off DOM Health and DOM Config behave as before, the legacy kernels included):
  - **19 DOM Health and DOM Config fixes (Part B)**: application-safe mode scores ordinary `<nav>` sites; a click resolves to exactly one element and safety is checked on it; crawl-limit leftovers count in coverage; replays find frames again by frame key; `inaccessibleElements` is counted; page-level confidence caps reach the application score; a frame missing from one round is not volatility; absent elements are not broken; the score says which selection profile it assumed (`legacy-b10`); the fingerprint has no `nth-child`; DOM Config never exports a `name`-value rule or `maxZIndex`, keeps verified-stable values, debounces on the bursts it proposes to ignore, minimises the kept capture (a value with one unsafe piece masks every letter), finds ignored roots in the one budgeted walk, and keeps Apty's attribute priority preset.
  - **Foundations (Part F)**: element evidence with position-free, salted correlation keys; run types R0–R5 and `repeat`, a fresh document proven by a changed `timeOrigin` and a navigate or reload; one dynamic-value module; the 5.x config compiler and merge, matching apty-dap's engine on all 1188 committed vectors in Chromium.
  - **Verifier and DOM Config v2 (Part V)**: each candidate rule is captured and replayed on two fresh loads of every state and kept only when it rescues elements and harms none (review when it rescues three times what it harms); export v2 writes accepted and ticked rules with `effectiveConfig`; the Baseline is the application type's 5.x preset (all eleven seeded in apty-dap) with an imported tenant config merged over it, chosen in DOM Config or in DOM Health's readiness section and shared by both; "Check for drift" replays the kept selections on a new release.
  - **Verify sweep on click-only and hand-added states**: a state only a click reaches is verified by loading its nearest URL-addressable ancestor fresh and replaying the crawl's recorded click path, with the crawl's own checks (one element per path, frames found by key, never a destructive-looking control), each arrival confirmed by state fingerprint; a page added by hand is verified when its URL, loaded fresh, shows the state captured. A state that cannot be reached again stays not verified with its reason (`click-path-failed`, `state-not-confirmed`, `needs-se-steps`, `no-path`), shown on the Verify page; drift replays the same paths. A rule that changed nothing while none of its own pages could be verified is not verified instead of rejected.
  - **DOM Readiness score (Part S)**: six measured dimensions, gates G1–G5 shown before the number, confidence and an effort estimate, for the Baseline and the Configured config. Without a fresh-document run (the SE confirms one reload) the result is a Quick scan with no grade. The score carries `scoreModel: "dr1"` and is never compared with a legacy score.
  - **Calibration (Part K)**: an eight-framework corpus with two releases, a reproducible fit, the tenant data contract and the pilot runbook. The weights are synthetic and marked provisional: on the corpus the designed score's AUC is 0.56, so the number is not yet a predictor of breakage. Decisions D-DR1 to D-DR12 are proposed.
  - **Pilot record and report (K4)**: DOM Config's "Download pilot evidence" (verified rule ids, what the export includes, drift breaks per state hash; no URLs or text), `tooling/scripts/dom-readiness-pilot-record.mjs` to build one record per pilot application from it and the validation bundle, and `npm run report:dom-readiness-pilot`, which validates the records and decides D-DR11 (exit 0 pass, 1 fail, 2 not enough evidence). Criterion 2 attributes a drift break to every exported accepted rule that changed a selection in its state, so it errs towards failing.

- **Several Apty Clients of one version on a page (2026-12-11)**: an SE who supports several applications runs several 5.x (or 4.x) Clients, and each one's content script runs on every page. The case now checks the Client whose tenant has an application that matches the page's address, instead of the first one found: it reads each such Client's app-urls.json and takes the one that matches. When more than one matches it asks for the tenant ID (naming each tenant), and when none matches it names each tenant it tried. A typed tenant ID picks that tenant's Client and its content host (before, it read the first Client's host and got app-urls.json: 404). The intake card no longer asks "4.x or 5.x" when every Client is the same version, shows the tenant as matched from the page URL, and does not ask to confirm a tenant another Client on the page runs.
- **Assessment fixes (2026-12-10)**, from a review of 12 live test cases and the UI:
  - A floating workflow step has no element by design, so its missing element is shown as information, not "probably a publish defect".
  - The 5.x start-step check for "not playing from the widget" probes every possible start step when an entry point's rule is undecided, and looks again over 5 s before calling the element missing, as the player waits for it.
  - The case section no longer says "Issues found, please fix all of these" over leftover generic candidates once the card shows the item's own cause: its header is worked out from what remains, other issues are labelled as findings to check, and the item's cause is shown first.
  - "What are the rules of <name>" is titled as the item's rules with no support-bundle prompt; a question about what the content holds is offered the published-file tools, and the not-configured Client error points to them.
  - When no published workflow or flow matches the name asked for, the cause lists up to three close names (typos, word order, a word left out).
  - A file the tab's version never requests (5.x segment.json on a 4.x run) adds no "Not decided" Load row, and each "CSP not read" candidate names its script instead of repeating one line.
  - Installed Skills cards keep their actions inside the card and on one line at the bottom, with a left-aligned, clamped description.
  - The header, home screen and settings header use the orange Apty "a" instead of a generic waveform icon.
  - The browser toolbar icons are the Apty "a" at 16, 48 and 128 px instead of the purple 512 px AIPex icons. `validate:extension` now fails on a manifest icon that is not its declared size.
  - The Chrome Web Store icon and 440×280 promo tile are in `docs/store/assets/`.

## 0.2.0 — 2026-12-08

- **Hand-test fixes (2026-12-08, third round)**:
  - An Environment ID typed with no Application ID on a page where Apty runs keeps the page's application: the case reads that application's files from the typed environment, and an environment listed only under another application is refused on the intake card, which asks for that Application ID or to clear the Environment ID. Before, the application was taken from whichever app-urls.json entry listed the environment, so another application's environment silently read that application's app-data.json and 404 for every environment file; an environment several applications list now resolves to the page's.
  - An investigation that ended before its first step reads "Ended with the answer" with no step count (was "Ended with the answer · 0 of 9 steps", which read as nine planned steps none of which ran); one that took a step keeps its count, and the plan stays in the expanded panel.
  - A typed name that several items only contain ("code" for three tooltips whose names hold it) asks which one: the 5.x check lists the candidates, and the 4.x item row names the matching rows ("3 rows of tooltip.json match …: say which tooltip you mean"). A published name equal to the typed one still wins.
  - A tool whose result says to page with get_evidence_json (the Apty file, network and timeline reads) now comes with it, so a long result is no longer cut off at its preview. The pager is sent only once a body is recorded in the conversation (its `isEnabled`, which the SDK asks before each model call), so a turn that pages nothing keeps its request budget. The request-size scenarios and the provider schema check compare against the tools the SDK sends; no budget changed.
  - Ask AI anyway shows the model's headings, bold and code marks, and list markers in claims, as plain text.
  - resolve_apty_context refuses an ID the SE did not give in the conversation, the page did not show, and the case does not already use (`id_not_given`), so the model cannot pin a made-up application or environment.
  - When app-data.json loads but every environment file the case read is not published (404), the check names the environment ID as the cause (LD5-04, coverage W5-78), says whether it was given for the case or matched from the page, and asks to check it, instead of "workflow.json failed to load (HTTP 404)".

- **Hand-test fixes (2026-12-08, second round)**:
  - A name typed before the kind word with no "the" ("<name> workflow is not visible in widget") is the item checked, also when it opens like a how-to ("How to <name> workflow is not visible"); a name the content does not publish is checked as typed, so the answer says it is not published rather than listing every item.
  - "<name> workflow balloon is coming as a broken step" runs the step check of that workflow; "balloon", "bubble", "step" and "pop-up" are never taken as the name.
  - "Is there any visibility rule for <name> tooltip" checks that tooltip; "check if any custom script is being applied" and "is any custom javascript injected here" run the script check.
  - A question about an element's state ("why is the <name> button disabled / greyed out / not clickable") offers the model the element search, the selector check and the runtime diagnostics, and no action tool; a custom-script question offers the Apty files, the check and the Apty page logs.
  - A checklist row whose reason only repeats its label shows the sentence once (it read as two rows, e.g. a redacted screenTokenFunction).
  - Run checks waits until an ID the intake card said cannot be used is changed, so pressing it no longer posts the same card again.

- **Pilot-readiness fixes (2026-12-08)**:
  - "What is / what are the rules for <name>" runs that item's check on 4.x and 5.x for every kind, and asks which kind when two kinds publish the name. The answer lists each published rule (visibility, segment, entry point), each condition's type, operator and redacted value, and its result on the page: true, false, or not decided with the reason. A how-to with no published name still goes to the model.
  - With ask-first on, a named item reads no content file before Run checks; the intake card shows the kind from the words, or "Apty item (kind decided after Run checks)". A bare "why" with no Apty subject runs no name lookup.
  - With no AI key, lookups and named-item problem or rule questions are answered from the content; a let-through message nothing answers shows one "No AI key is set" notice, with no model call.
  - An investigation started with no step taken shows "Ended with the answer" once the turn ends, not "Starting investigation · 0 of N steps"; a status past the start keeps its label.
  - A conversation's remembered named items are forgotten when its case is closed or cleared; a withheld large-content value is counted once across both redaction passes; Preflight withholds the configured AI key from a provider error it shows and exports.

- **Live-case fix (2026-12-07): every kind of item, on 4.x and 5.x, as workflows were**:
  - The item a question names is looked up in the published content of every kind (workflows, tooltips, launchers, announcements, validations, checklists, knowledge content) before the wording picks the check, so "why <name> is not visible in the widget" checks that workflow and "<name> tooltip is not appearing" that tooltip; a name in two kinds asks which. Typos in kind words and "can't see" are understood.
  - Segment lookups ("which segments list…", "what is in segment…") answer for every kind; 4.x checklists, which no segment lists, say so.
  - A question the checks do not answer gives the model the tools that read Apty's published files.
  - A content file too large to redact whole (one tooltip.json with every item's rich text) is read with over-long values and each item's rich text withheld; a file that still cannot be read names its size and why.
  - A file the Agent did not read says "<file> was not read." and why, not "The request for <file> failed".

- **Owner CodeQL review of PR #138 (2026-12-07): security fixes**:
  - A smart-canvas template's markup (SCR-16/4x) is read in linear time: hostile markup could make the old tag regexes backtrack for minutes. The findings are the same.
  - The page's URL parameters, and the window paths, storage keys, cookie names and 4.x step IDs Apty content names, are kept in records with no prototype, so a name such as `__proto__` or `constructor` is an own key and can't change a record's prototype.
  - No local-only value (screen token, the 4.x session tracker flag) is put back through a `__proto__`, `constructor` or `prototype` key.
  - A model's answer is checked in linear time and at most 20 000 characters; a longer answer fails the check ("the answer goes on past what the check reads"), so unread text is never shown as checked.
  - The empty-HTML check strips tags until nothing changes (it reads every value as before), and the regex worker answers only its own well-formed messages.
  - After CodeQL's re-scan still flagged them, the URL parameters are gathered in a Map and the local-only put-back compares each key with `__proto__`, `constructor` and `prototype` where it reads it, forms CodeQL reads as safe. Behaviour is unchanged.
  - Dependencies: ws is at least 8.23.0 and cross-spawn at least 7.1.1, both within their major version (four advisories of 2026-12-01 to 04, reached through @openai/agents and the MCP SDK), in the workspace and the MCP bridge; minisearch, unused since the local KB was removed (C11), is gone.
  - The smart-canvas scan does its work once per run of white space instead of once per character, about twice as fast; the findings are the same.

- **Owner P4-Q3 (2026-12-07): copy a "Not in this version" card**: the card for a feature the page's version lacks (the widget's Ask Dapty chat or reminders on 4.x) now has a ⋯ menu with Copy answer alone, which copies its title and sentence, cleaned as Copy for support is. It has no source line, Why this answer or support bundle, as no check ran.

- **Owner review of D (2026-12-07): no 4.x tenant key leaves the panel**: Copy for support on a 4.x case held "Apty 4.x, tenant <key>", as a 4.x tenant key is an 8-character code no ID pattern catches. The checklist's Context row now reads "Apty <version>" in the copy, as in a saved chat, and the IDs a case used (tenant, application, environment, user, chat; 3 characters or more) are removed by value from Copy for support, the Ask Dapty evidence bundle, the support bundle, the Ask AI anyway prompt, the closed case's symptom and the feedback note (pilot CSV).

- **D (2026-12-07): the Ask Dapty evidence bundle names no tenant**: since the checklist stays with the result, the bundle exported from the Ask Dapty check card held the checklist's Context row ("Apty 5.x, tenant <id>") and the case's question. It now leaves both out, as it promises (no tenant, application, user or chat ID, no conversation text).

- **Owner P4-Q1, P4-Q2 (2026-12-07): two Ask Daptys, and 5.x logs**:
  - On a 4.x page, asking about the widget's AI chat now gets "The widget's Ask Dapty chat in Apty 4.x": "The released 4.x player has no AI chat in the widget (5.x has it: OpenedWidget.tsx:49), so no check ran." The same sentence is in the transcript (was "Apty 4.x has no Ask Dapty", which read as if the Agent's own Ask Dapty lookup were missing; it still runs beside every 4.x case).
  - Feedback on the Agent's own Ask Dapty answer ("Ask Dapty's answer above was wrong") no longer starts the widget-chat check, on either version.
  - The 5.x logs case now says "Start-up errors are logged only at debug level, so a clean console doesn't prove the widget started", as the 4.x one says a clean console proves nothing.
  - A logs or page case's source line names the case's version ("From a check · 5.x"); it could read "From a check" alone.

- **C15 push 4 (2026-12-07): version parity**: asking about Ask Dapty on a 4.x page now gets an "Ask Dapty in Apty 4.x" card ("Apty 4.x has no Ask Dapty"), as the 4.x player has no AI chat, with no checks, case or model call (was: the 4.x load checks, reported clear). The review doc has the parity table: every symptom on each version, full, partial (and why) or not in the version, with the player cited. The flow walk now checks on every case that no other version's check ran and that the version shows on the result and the kept checklist.

- **Owner push 3d answers (2026-12-07): how the 4.x flags failed, and flows with publishing off**:
  - A feature-flag.json the player cannot load either (HTTP 4xx, not JSON, an empty list) now means the player's defaults: "Feature flags: defaults apply" is an issue and the rows read as publishing off. A failure that may be the Agent's own (HTTP 5xx, a network error, a timeout, over 5 MB) makes it a candidate ("the Agent's read failed; the player's may not have"), and the publishing rows stay open.
  - With publishing off, a flow missing from flow.json (or an empty flow.json) is a candidate, not a definite cause: the 4.x player loads flow.json at start but reloads its flows from the Assist server after a language change. The texts that said the player never reads flow.json with publishing off are corrected.
  - With publishing off, a flow's steps file is shown as "Not used": the 4.x player gets the steps from the Assist server on every play, so an empty steps file is no longer reported as a cause; Get evidence (4.x) is the next check.

- **Owner push 3d (2026-12-07): unread 4.x flags are no evidence; 4.x save for later**:
  - When feature-flag.json could not be read, a 4.x row that depends on the publishing flag is an open candidate that says so ("The feature flags could not be read, so whether the player uses flow.json or the Assist server isn't known."), never a definite ✗ (was: the flow rows assumed publishing on, and the language and theme rows said publishing was off). A missing flow then offers Get evidence (4.x).
  - 4.x "save for later" (the widget's star) is checked: the favourites flag (off by default), a self-hosted player, a player running as its default user, and whether the named workflow or knowledge content is in the user's file. The file is only read.

- **Owner 3b answers (2026-12-06): 4.x not-published rows, no "manual paste", the kind kept**:
  - A 4.x tooltip, launcher, validation, announcement, knowledge content or onboarding task named in no row of its file now gets "No <kind> named “<name>” is published in this environment" (was no row), by the 4.x workflow check's name rule, only when that file was read. Knowledge content and onboarding are open candidates when the publishing flag is off or unread, as the 4.x player then reloads them from the Assist server.
  - "Use the manual paste path for 4.x." is gone: a check with no 4.x version says the item is not checked here and that the case's 4.x rows on the page check it; flows served by the Assist server say they are not checked, and why, and the card offers Get evidence (4.x).
  - Re-check after answering "Which kind of item is it?" reuses that answer (no second question, no intake under ask-first), and a reopened chat shows the version note ("In Apty 4.x this is called onboarding.") above the kept checklist.

- **C15 push 3b (2026-12-06): 4.x texts and no-data**: a 4.x case whose item file is empty-bodied, over 5 MB or otherwise unread now says "Could not read Apty's data" with the reason in words, as 5.x does (was "Not covered" with the player-load row only). Texts that called the checks "5.x only" now say what 4.x covers: the 4.x version gate points to the case's 4.x rows, the HAR page says a 4.x HAR is checked for workflows and the widget, and "A 4.x tenant's files can still be read" shows on 4.x sites only.
- **Owner 3b (2026-12-06): an unquoted message naming two kinds asks which**: "the Sales workflow basics checklist isn't showing" no longer guesses the workflow. With no quoted name and two different kind words, the intake card asks "Which kind of item is it?" with only the kinds found, before anything is read; the answer runs that kind's checks (a checklist on 4.x runs onboarding, with the note). One kind word, a repeated one, "the tooltip on the workflow step" and quoted names behave as before.
- **Owner C15 step 4 (U-7, 2026-12-06): one feature, two names**: 4.x "onboarding" and 5.x "checklists" are one feature (cited in `ALL-FEATURES-REVIEW.md` "C15 (U-7)"). Asking about onboarding on 5.x runs the checklist checks, and a checklist on 4.x runs the onboarding checks, each with "In Apty <version> this is called <name>." on the result and in Copy for support. A reminder on 4.x, which has none, gets a "Not in Apty 4.x" card naming recurring announcements as the closest feature (NOT VERIFIED), with no checks, case or model call. Also: the Connections page hides the Apty Client card while the policy keeps the Client record off (owner F1), and an older intake card shown again during a later turn holds no press (B7 follow-up).
- **Owner C14 (U-6, 2026-12-06): the flow walk, and four fixes it found**: every symptom on both versions walked through message, intake, kept checklist, result, Ask Dapty, Copy for support, Ask AI anyway, Re-check and reopen, all passing (`ALL-FEATURES-REVIEW.md` "C14 (U-6)"). Fixed:
  - one checked area reads "Checked 1 area" (was "1 areas"), in the checklist and the copy;
  - a file the Agent could not read says why in words, without the failure code ("too_large: …");
  - a page that no environment's URL matches says so, as the widget check's WNV-02 does;
  - when the Agent's own read of Apty's files fails, the next check is to fix that read, not "Fix the connection to the Apty Client".

- **Owner C13 (U-5, 2026-12-06): the Agent's UI is English only**: `zh.json`, the Chinese copy in the Troubleshooting and Redaction settings, browser-language detection and the Settings language picker are removed (the picker returns by itself when a second locale file exists). A language is now one file in `packages/ui/src/i18n/locales/`, found at build time. The default chat title is "New chat" (was Chinese). A stored language other than English falls back to English. What the SE types is still understood in Chinese where it was before; Apty widgets' language checks (S-LOCALE) are unchanged.

- **Owner C12 (U-4, 2026-12-06): UI nothing reaches is removed**: the Options "ElevenLabs Speech-to-Text" card (no host passed its adapter; voice input was removed earlier), the unused `@apty/ui` `FileExplorer` (the Options Skills tab keeps its own), `SettingsPage`'s ignored `initialSkill` prop, and 78 translation keys no code used. UI reached only by a fallback path (the Apty Client record, Get evidence, the HAR check page) is kept until the owner decides.

- **Owner C11-1 (2026-12-06): `kbToModel` is removed**: Ask Dapty's text is never sent to a model. A policy that still sets `kbToModel` is invalid with the reason `"kbToModel" was removed: Ask Dapty's text is never sent to a model`. Removed with it: Preflight's "Ask Dapty text to AI" row, the per-slot KB-text flag in Ask AI anyway, `kbEgressAllowed`, and the key in `managed-schema.json`.

- **Owner U-3 (2026-12-05): the local KB packs are removed; Ask Dapty is the only KB**:
  - Removed from the extension: KB pack import (Options → Settings → Knowledge base), signed packs, trusted keys and the demo signing key, automatic pack delivery (the `kb-pack-sync` alarm), pack freshness (the header's pack icon, the update banner), KB version chips, the first-run checklist's pack rows, and the Preflight rows "Knowledge base" and "KB delivery".
  - Removed from the side panel and the model: the `search_kb` tool, the "KB cards that match" card, the KB-card fallback after Ask Dapty gives up, the closest cards, the layer switcher, the "unknown setting" card, Wrong card and "This helped" marks, synonym proposals, the questions export for kb:eval, and the record of requests that carried KB card text.
  - When Ask Dapty gives up, errors or is not set up and the case found nothing, the result shows the checks' result and **Ask AI anyway**. Check rules still link to their KB card's Confluence page (**Open in Confluence**, and each cause's "KB card <id>" link); a case records the finding's KB card id. A model turn with no KB is labelled "not from the KB", and its ungrounded phrases are marked; a turn that explains the checks above is not phrase-checked (C11-4).
  - Policy keys removed: `trustedPackKeys`, `revokedPackKeyIds`, `allowUnsignedPacks`, `maxPackAgeDays`, `kbPackSources`, `kbPackCheckHours`, `allowManualPackImport`, `kbToMcp` and `auditRetentionDays`. A policy that still sets one fails closed as invalid: `"<key>" was removed with the local KB packs: Ask Dapty is the only KB`. `kbToModel` stays a valid key (C11-1; Preflight "Ask Dapty text to AI"), but no current path sends Ask Dapty's text to a model.
  - At start-up the background deletes the leftovers: the IndexedDB databases `apty-kb-db` and `apty-kb-egress-db`, the `kb-pack-sync` alarm and the `apty_kb_packs_changed` storage key.
  - Feedback keeps case outcomes and the pilot measures; the tracking sheet's columns are date, case id, Apty version, card shown, right card, outcome, note.
  - Tooling: `tooling/scripts/kb/` (kb:pack, kb:eval, kb:demo-pack, kb:keygen, kb:feedback-merge, kb:check-leaks, the publish gate) and the `kb-packs.yml` and `kb-pack-health.yml` workflows are removed. `npm run audit:kb-pack` stays: it still fails on pack files, the pack kind marker, card-title comments and any PEM private key, now with no exemption.
  - Docs: `docs/development/kb-rag.md` and `docs/release/KB_PACK_DELIVERY.md` are removed; ORG_POLICY, DATA_FLOW, PRIVACY, the security audit, the SE guide, the support runbook, the smoke test and the READMEs describe Ask Dapty as the only KB.

- **Version 0.2.0** (manifest, extension and root `package.json`): KB-RAG K25 to K27.

- **KB-RAG K27: fixes from the first real-pack test, stable scrolling, pilot readiness, enhancements** ([`FIXES-K27.md`](docs/tasks/kb-rag/FIXES-K27.md)):
  - **F1**: a tool budget every provider accepts. Route-based tool sets (a file question at most 8 tools, a symptom at most 12, the whole investigation set once one is asked for or started) and a 20-strict-tool cap for Anthropic; the Apty question's tool schemas went from 4,464 to 1,913 tokens.
  - **F2**: the model never invents Apty settings. A setting no card has is answered by the KB with the closest cards and no model call (Ask the AI anyway sends it with a fixed instruction); a model turn with no card is told not to describe settings, menus, prices or features, is labelled "Not from the KB or a check", and its menu paths are flagged.
  - **F3**: "Start here" pages are routing cards whatever their layers.
  - **F4**: a case belongs to one site: turns on another host open their own case; Site column, New case, customer-a/customer-b aliases; bundles never mix sites.
  - **F5**: lookup questions ("is workflow X in segment Y") get the Client file tools.
  - **F6**: each card shows its best of layers 1 to 3 unless the question asks about support; a layer switcher reaches every layer.
  - **F7**: the decision record holds exactly the cards shown; each site's Apty version is resolved from the Client's file names and shown as a chip.
  - **F8** to **F11**: a no-cause verdict shows its card's layers 1 and 2; a flicker or jump plan and one question per turn; "Why this answer" can be copied collapsed and is in copied and downloaded replies; dates on the timeline, routing and skipped counts on pack rows, no support bundle for an empty case.
  - **U1, U2**: long chats no longer scroll by themselves: Streamdown's 200 px guess for off-screen code blocks is overridden, resizes are instant, and a chat over 100 turns renders its newest 60 with Show earlier messages. Tested at 320, 400 and 480 px in both themes with a 300-turn chat.
  - **R1**: a captured body preview is redacted like any other tool result, in the mode it is read in; relative and non-http URLs in free text are masked like absolute ones. The K25 audit was redone ([`K25-AUDIT.md`](docs/tasks/kb-rag/K25-AUDIT.md)); `trustedPackKeys` is the pilot route for the KB owner's key.
  - **R2** to **R6**: documented commands without `pnpm -s` and with zsh forms; a first-run checklist in the side panel on an empty chat; pilot measures (first verdict time, counts by version and outcome, CSV) kept on the device; performance budgets in E2E; an Edge run script and axe in both themes on the new surfaces.
  - **R8**, **R9**: [`docs/se-guide.md`](docs/se-guide.md), [`docs/support-runbook.md`](docs/support-runbook.md), and the 4.x Client bridge's hand-patch review in [`4X-BRIDGE.md`](docs/integrations/apty/4X-BRIDGE.md).
  - **E5**: a KB card for a symptom a check covers offers Run the check; a confirmed cause offers Prepare support bundle and a Right/Wrong mark that the close form starts from.
  - **E6**: after a check or KB card, a model turn explains those results and asks one next question, never stating Apty facts the cards do not hold; card text still reaches the model only under an approving policy. An answer grounded in the cards is labelled "Explains the checks and KB cards above". With no request budget set, each provider has a default cap (Anthropic 150,000, Google 780,000, others 96,000 estimated tokens).
  - **E7**: Wrong card takes a picker that searches card titles; a "This helped" mark; a not-covered answer lists the closest cards, marked "may not match"; Feedback exports proposed synonyms (proposals only, with the question opt-in); the feedback CSV gains a `mark` column.
  - **E8**: one Get the evidence button picks Capture and reload (Injected mode) or a service-worker HAR with a drop zone (Extension mode) from what the page and the Client show, remembered per site on the device.
  - **E9**: the panel header shows each pack's freshness; a banner says when delivery stored the pack in use; Options shows each pack's self-check counts and failing ids; `kb:eval --self-check` and Options share one self-check.
  - **E10** (partial): the KB owner's approved terms are a signed pack setting (`kb:pack --approved-terms`, from an edited E7 export; an unedited proposals file is refused), and `kb:eval --compare-synonyms` reports Recall@3 and not-covered precision with and without them against the 0.90 gate. Dense vectors are not added; the gate waits on the owner's real-pack run.
  - **U1 follow-up**: the long-chat test measures the p95 scroll handler time (1.4 to 1.6 ms, limit 8 ms).

- **KB-RAG K26 D5 follow-up**: `kb-packs.yml` set `KB_WORK` from the `runner` context in the job's `env`, where GitHub does not allow it, so the workflow could not start; a first step now sets it. actionlint (with shellcheck) passes on every workflow.

- **KB-RAG K26: automatic pack delivery** ([`FIXES-K26.md`](docs/tasks/kb-rag/FIXES-K26.md); owner decisions D-DEL1 to D-DEL8, D-CHK1 to D-CHK3 and D-DOM1, all Proposed):
  - **D1**: policy keys `kbPackSources` (`"4.x"`, `"5.x"`, `"common"` to an `https://` URL), `kbPackCheckHours` (1 to 168, default 6) and `allowManualPackImport` (default false), in the parser, the managed schema and ORG_POLICY.md.
  - **D2**: the pack fetcher (`kb/kb-pack-sync.ts`): for each sourced version, a GET with the SE's session, `no-cache` and conditional headers, a 60-second timeout, refused past 25 MB (declared or streamed) or when not JSON or plain text; the body goes through the manual import's path (checksum, signature, trust, expiry) plus D-DEL6 (its own version, newer by `builtAt`). Each version's check is kept under `sync:<version>` (times, validators, outcome, status, sha256; no body, path or query), one row per request goes to the send record (time, version, origin, status, outcome), one sync at a time, and a failing version backs off from 5 minutes, doubling, up to `kbPackCheckHours`. Every outcome code has a message in English and Chinese.
  - **D3**: the background runs the fetcher 30 seconds after the browser starts or the extension is installed, on the `kb-pack-sync` alarm every `kbPackCheckHours` (recreated when the policy changes, removed with the last source), and on a Check now message from the extension's own pages. With no source there is no alarm and no request.
  - **D4**: what the SE sees. Options → Knowledge base shows a delivered version as "Delivered by your organization" with its host, last check, last update and the latest outcome, hides Import, Replace and Remove for it unless `allowManualPackImport` is true (an import of that version is refused with `policy_managed`), and has Check now. Preflight's "KB packs up to date" is green, amber or red per delivered version with the reason, and has Check now. The chat's KB line adds why the last update failed when no pack is usable for a delivered version.
  - **D5**: `.github/workflows/kb-packs.yml`, daily at 01:30 UTC and by hand: per version, build with the space and root from `tooling/scripts/kb/sources.json`, sign with the CI key (`KB_CI_SIGNING_KEY`, written to a 0600 file and deleted), gate (`publish-gate.mjs`, which reads the last published pack and the customer-name list into memory with the publish token, never to a file: version, signature, self-check, customer names, card drop over 10% unless a manual run overrides it with a reason, the D-KB8 gate where `tooling/scripts/kb/questions/<version>.json` exists), PUT with the publish token and read back by sha256 (`publish-pack.mjs`). The builder's output (card titles) never reaches the log; the job summary holds counts, ids and hashes. `KB_PUBLISH_DRY_RUN=1` builds demo packs and uploads nothing. A failed run keeps the pack 7 days only on a private repository.
  - **D6**: `docs/release/KB_PACK_DELIVERY.md` (removed with the KB packs, U-3), for IT and the KB owner: the CI key, the pack host and its token, the policy, the first run, revoking a key, and what an SE sees when something is wrong; smoke-test rows 26 to 29.
  - **D7**: tests. Unit: every outcome code, the 304 path, the backoff, the lock, a refused pack leaving the stored one loaded, D-DEL5 in Options, the alarm with and without a source, Preflight's states, the KB line, the publish gate and transfer. E2E (`kb-delivery.e2e.test.mjs`, Chromium, E2E policy build only): first fetch, a newer pack answering with no reload, an older pack refused, a 403 in Options, Preflight and the chat, no alarm and no request without a source.

- **KB-RAG K26 Part C: DOM Config gaps**:
  - **C1 (D-DOM1)**: the held DOM Config capture is kept on the device (`apty-dom-config-db`), as the panel holds it, for the policy's `domConfigRetentionDays` (default 30, 1 to 365); the page offers Resume capture or Discard capture, and Clear results deletes it. An E2E (`dom-config-kept.e2e.test.mjs`) relaunches Chromium on the same profile and resumes the capture; the harness's `launchBrowser` takes a `profileDir` for it.
  - **C2**: DOM Config's deep crawl visits a nav anchor by its URL instead of clicking it, so no `[state-N]` duplicate or state-mismatch revisit comes from a navigation it did not wait for. Audit Application unchanged.
  - **C3**: the three open questions (max z-index ceiling, unconfirmed noise entries, Apty's persistence across restarts) stay open: apty-dap was not available; `dom-config.md` says how to finish.
  - **C4**: a DOM Config run held while a case is open goes into the case (run id, pages, rules, warnings, the Apty export's sha256 and file); the support bundle has a `domConfig` block, with the settings file only when the SE ticks it.

- **KB-RAG K26 Part T: tooltip, launcher and validation checks** (partial): [`docs/development/item-display-rules.md`](docs/development/item-display-rules.md) (what the 5.x player rules must still be read for) and [`docs/kb-drafts/README.md`](docs/kb-drafts/README.md) (the published tooltip cards by id, the drafts still needed). apty-dap was not available, so no check pack or routing change was made.

- **KB-RAG K26 Part E: 4.x element checks** (partial): [`docs/development/4x-element-rules.md`](docs/development/4x-element-rules.md) records what E0 must read in apty-assist `player3.0` and how to finish; the code was not available, so no 4.x element or readiness rule was added and the 5.x packs are unchanged.

- **KB-RAG K25: what the first real packs asked for, signed packs, and cases** ([`FIXES-K25.md`](docs/tasks/kb-rag/FIXES-K25.md)):
  - **A1**: tool schemas every provider accepts. Anthropic's strict tool use refuses `minimum`, `maximum` and the other limits its JSON Schema subset does not support; a provider middleware now removes them and states each limit in the property's description (`provider-schema.ts`). Tools still validate their input with their own Zod schema.
  - **A2**: every KB decision is visible: a typed outcome per search, one quiet line above the model's reply when no card answered (not covered with its numbers, no pack for the version, an error code), the same reason on the setup card without a key, and "Why this answer" on every turn (route, version, packs, outcome; no card text, no question).
  - **A3**: `kb:eval --self-check` and the builder's self-check totals; a 110-card synthetic pack; two scoring causes fixed (a title of common words, a stub extending a full card's title).
  - **A6**: honest reasons: `no_strong_term` when coverage reaches the minimum but only common words matched.
  - **A5**: the builder names `other_format` pages with their headings, prints progress on stderr, and cuts off a stalled request after 30 seconds.
  - **A4**: "not in this version" cards: a page saying "No 4.x equivalent" becomes an absent card; a question only it covers gets "This does not exist in Apty 4.x." with the reason and link, never a nearby card.
  - **A7 (K23, D-SEC8 to D-SEC11)**: only signed, current KB packs are used. Schema 3 packs carry an ECDSA P-256 signature and an `expiresAt`; `pnpm kb:keygen`, `kb:pack --sign-key`, the published demo key; trust from the built-in keys and the policy (`trustedPackKeys`, `revokedPackKeyIds`, `allowUnsignedPacks`, `maxPackAgeDays`), checked at import and at every use; Options, Preflight and the panel say who signed a pack, when it expires and why one is not used.
  - **L1**: a case for every debugging session (`CASE-<yyyymmdd>-<4>`), kept on the device in `apty-cases-db` for the policy's `caseRetentionDays` (default 90); the context bar shows its id, reopening a chat continues it, Options → Cases lists it (D-CASE1).
  - **L2**: "Prepare support bundle" on the verdict's support step and the case: the fields each rule declares, filled or marked missing, Strict-redacted, reviewed before Copy or Download (D-CASE2).
  - **L3**: Close case (Resolved, Escalated, Not covered, Abandoned) and Wrong card; Options → Feedback exports a tracking sheet (CSV) and questions for `kb:eval`. Nothing is sent by the extension.
  - **Release note:** packs built before this release are unsigned and stop being used once it ships, unless a policy sets `allowUnsignedPacks`. The KB owner must run `pnpm kb:keygen`, send the public key, and rebuild and redistribute every pack, signed, before the release.

- **KB-RAG K24: application names and page places do not lower coverage** ([`FIXES-K24.md`](docs/tasks/kb-rag/FIXES-K24.md)):
  - **K24-1**: `CONTEXT_WORDS` in `kb/text.ts`: 27 customer applications and the page-location words, stemmed as the index stems them; browser and platform names left out. `NOT_A_SETTING` (the setting-name guard) is unchanged.
  - **K24-2**: coverage leaves out a context word the top card does not hold, once the question's other terms cover it on their own (the card holds one of them with idf ≥ `minIdf` exactly, and they reach `coverage.min`); a held one counts as before, and every other unknown word keeps its full weight. "DEMO balloon missing on the ServiceNow incident form" goes from not covered (0.17) to covered (0.49); off-topic questions, with or without an application name, stay not covered. The words left out are `contextIgnored` on the search result; `search_kb` does not send them to the model.
  - **K24-3**: a `names` category in both demo question sets and the synthetic CI set.
  - **K24-4**: the demo packs recalibrate to the same settings; `kb:eval --by-category` prints the share of unhinted questions whose first hit is layer 4 (4.x 4 of 31, 5.x 0 of 26).
- **KB-RAG K22: KB text leaves only to an approved destination** ([`FIXES-K22.md`](docs/tasks/kb-rag/FIXES-K22.md); owner decisions D-SEC1 to D-SEC7):
  - **S1**: an organization policy in Chrome's managed storage (`managed-schema.json`, named by the manifest's `storage.managed_schema`), parsed strictly; one that cannot be read or does not parse acts as the most restrictive policy.
  - **S2**: every settings reader gets the settings with the policy applied (`loadEffectiveSettings()`, `npm run audit:settings-readers`); Options shows a policy-set field read-only with "Set by your organization", and a write to it is ignored.
  - **S4**: KB card text is withheld from the model by default: `search_kb` is not offered, and a KB matches answer goes as "KB card text withheld by organization policy. Cards shown to the user: <ids>.", unless only demo packs are loaded or the policy sets `kbToModel: "approved"` for the destination. The KB matches card says whether its text is sent.
  - **S3**: a request to a provider, origin or model outside the policy's allow-lists is not sent (chat, custom models, the summary model, the connection test, Fetch models); the chat names what is allowed.
  - **S5**: redaction is never weaker than Standard while an Apty KB pack (not a demo pack) is loaded; a policy can require Strict.
  - **S6**: the MCP bridge gets no KB text unless the policy sets `kbToMcp`, and does not connect with `allowMcpBridge: false`.
  - **S7**: each model request that carried KB text is recorded on the device (ids, never text), shown in Data handling with Export; under a policy it cannot be cleared.
  - **S8**: Preflight rows for the organization policy, the AI destination and KB text to AI; [`docs/security/ORG_POLICY.md`](docs/security/ORG_POLICY.md).
  - The E2E fixture packs are demo packs (`fixture.atlassian.invalid`); E2E tests set a policy only through an E2E-only build, and `npm run build` fails if the production `dist/` holds that seam.
- **KB-RAG K21 F4: the 4.x check packs, checked against apty-assist code** (`player3.0` at `bbb4cbc`, player 4.30.0): rules rewritten where the code differs (environment and app-data shapes, the `regExpUrl` flag and an invalid regex stopping the search, `widgetConfig` audiences, app-data.json without `config.customConfig` as the new W4X-06, segments' conditions and flows' attached rules left to the browser, bare-array steps files, flows from the Assist server without the publishing flag); the version line names the commit and 4.x findings are "likely" again.
- **KB-RAG K10–K20: a RAG that answers from the cards, for 4.x and 5.x** ([`FIXES.md`](docs/tasks/kb-rag/FIXES.md); owner decisions D-KB6 to D-KB9):
  - **K13**: 4.x and 5.x are told apart by the files only one player reads; `app-urls.json` and `app-data.json` no longer mark a tenant as 5.x.
  - **K10**: a schema 2 pack decides "not covered" by a length-independent, idf-weighted coverage of the question by the top card, plus a setting-name guard (`unknown_setting` with the missing phrase); fuzzy matching only for unseen words of 6+ characters, prefixes from 4. `kb:eval --calibrate` grid-searches the coverage settings; `kb:pack --coverage-min --coverage-min-idf`. Schema 1 packs search exactly as before.
  - **K11**: the card's Symptom line is indexed; card-level title and symptom scores plus chunk scores with a ×1.3 layer hint (network words → layer 3, Console → 2, settings → 1, support → 4); a light stemmer, a generic Apty synonym vocabulary (`kb:pack --synonyms` adds the owner's), whole file names with normalized ids.
  - **K17**: stub ("not yet written") and routing ("Start here") cards are kept in the pack and classified by the builder; a question only a stub covers answers with the stub, never the nearest other card.
  - **K16**: the no-key KB matches card searches every message no check pack claims, except a bare how-to; new symptom words; a notice for a question in another script; `search_kb` offered with any Apty, network, DevTools, selector or symptom question, not a bare how-to (`apty-question` 7,866 tokens, budget 8,653).
  - **K12**: packs name their version (4.x, 5.x, common) and are stored one per version (the earlier pack moves to 5.x); the tab's version comes from a check's files or the user's "Apty version" choice; unknown searches all and labels each card; links use each card's own page; Options and Preflight list a row per version.
  - **K18**: answers are checked against the chunks their turn returned: unfound setting names are underlined and listed, an unreturned citation reads "unknown citation".
  - **K14**: 4.x check packs for the widget (`W4X`) and flows (`C4X`), from 4.x code, not runtime-verified.
  - **K15**: a 4.x tenant's files from the page's network capture (**Capture and reload** on the verdict card) or a HAR saved from the 4.x Client's service worker (six guided steps; the tab's page confirmed for a HAR with none); the 4.x Client bridge described in `docs/integrations/apty/4X-BRIDGE.md`.
  - **K20**: `pnpm kb:demo-pack` builds calibrated synthetic demo packs per version; the synthetic edge-case set passes every question for both.
  - **K19**: READMEs, `kb-rag.md`, troubleshooting, smoke test, privacy and security docs; E2E `E2E_HEADED=1` and `E2E_TRACE=<dir>` for debugging.
- **KB-RAG: the pack builder reads the RAG Answer Cards tree**: the cards in JA carry no `rag-card` label; they are the 125 pages titled "RAG Card: …" under RAG Answer Cards (page `1496711169`), in 17 groups titled "RAG Cards: …". `pnpm kb:pack` now reads that tree by default (`--root <pageId>`), keeps only the "RAG Card:" pages, and takes each group page's title, without its "RAG Cards:" prefix, as the card's group; `--label` still selects labelled pages instead. `--space`, `--root` and `--label` are checked before they reach the CQL query. D-KB4 is amended accordingly.
- **KB-RAG K9: documentation and security review**: `docs/development/kb-rag.md` (design, the pack's lifecycle: build, share, import, evaluate; what is not done), a reviewed entry in `docs/security/SECURITY_AUDIT.md` (internal card text in IndexedDB on SE machines, the public-repository guard, the pack as untrusted input, card text to the SE's AI provider, the builder's token), and the KB pack in `PRIVACY.md` and `docs/security/DATA_FLOW.md`. STATUS lists KB-RAG as working on synthetic cards, with the real pack, the real evaluation and K7 (dense vectors, not shipped) still open.
- **KB-RAG K8: retrieval evaluation**: `pnpm kb:eval --pack <file> --questions <file>` runs the extension's own search (`createKbIndex`) over a questions file (`[{ id, q, expectedPageIds, expectedLayer? }]`, an empty `expectedPageIds` meaning "should not be covered") and reports Recall@1, Recall@3, MRR, layer accuracy, "not covered" precision and recall, and each miss by question id with the expected and returned page ids, never question or card text. `--threshold` evaluates another threshold, and `--calibrate` suggests the one that sorts the most questions into covered and not covered, for `kb:pack --threshold`. A synthetic set (FIXTURE cards, built into a pack at test time) runs in CI. The real 40-question set stays outside the repository; no real numbers exist yet.
- **KB-RAG K6: a KB matches card when no check pack applies**: with a KB pack loaded, a message that reports a symptom ("doesn't", "not", "twice", "blank", "stopped", "fails" and the like, or 不/没有/无法/错误/失败) that no check pack claims is answered in the chat, with no model call and no AI key, by **KB cards that match**: the pack's top 3 cards, one chunk each, with a link to each card, the layer's text, its "Verified on" line and a Not verified badge. It reads as a `search_kb` call in the chat's history, so a follow-up to the model sees the same cards. A check pack's answer always wins; nothing above the pack's threshold, or a bare "how do I configure X" with no symptom (D-KB1), goes to the model as before. The model's own `search_kb` calls show the same card. English and Chinese.
- **KB-RAG K5: the KB card's text under each cause**: with a KB pack loaded, every check-pack cause that cites a card gets a **From the KB card** expander: the layer of that card the rule reads (`cardLayerOf`: settings causes layer 1, page and element causes layer 2, data and network causes layer 3), the card's "Verified on" line, and a **Not verified** badge on the expander when the layer says NOT VERIFIED. It reads the imported pack only, with no AI key and no model request, and renders the card text as text. With no pack, or a pack without the card, the card shows the link as before. The Ask Dapty card's causes cite no card, so it shows none; its evidence bundle is unchanged and never holds card text. English and Chinese.
- **KB-RAG K4: `search_kb` grounds follow-up answers in the KB cards**: a new tool, `search_kb` (`query` up to 300 characters, `topK` 1 to 5, optional `layers`; the model cannot name a pack, URL or page), searches the pack imported in Options and returns `ok`, `not_covered` or `no_pack` with whole chunks only, at most 4,000 characters of text, each with its `kb://<pageId>#L<layer>` citation, the card's "Verified on" line and its NOT VERIFIED mark. It goes through the result-privacy wrapper like every tool; Strict and Standard keep exactly that citation shape whole (`kb://<digits>#L<1-4>`), and every other value is masked as before. It is offered, with a new prompt section ("answer Apty product questions only from search_kb results, cite each claim, carry NOT VERIFIED, say when the KB does not cover it, never invent a setting name"), with a check pack's symptom or a product follow-up ("how do I", "setting", "in Studio", "send support"), not with every Apty question, so a 10-turn investigation still fits an 8,000-token budget. An answer's citations render as links to the card ("KB card 101, layer 1"). New request scenario `kb-followup` (budget 10,056). English and Chinese.
- **KB-RAG K3: import the KB pack in Options**: Settings → General → **Knowledge base** (`#knowledge-base`) imports a `.kbpack.json` file, shows the loaded pack's space, card count, build and import dates and retrieval mode, warns when it was built more than 30 days ago, and removes it after a confirmation. A refused file is named (too large, not JSON, not a KB pack, an unsupported schema version, malformed, or a checksum that does not match) and the loaded pack is kept. The pack lives in the extension's IndexedDB (`apty-kb-db`), not `chrome.storage.local`, behind `createKbPackStore` in `@apty/browser-runtime`; `@apty/ui` gets it through a `knowledgeBase` adapter. Preflight gains a Knowledge base row: loaded (pass), older than 30 days (warning) or not loaded, a new "Info" status that is not a fault. English and Chinese.
- **KB-RAG K2: pack schema and search core in `@apty/agent-core`**: `parseKbPack(text, { sha256 })` treats an imported pack as untrusted input and names what is wrong: `too_large` (over 25 MB, checked before parsing, or over 5,000 chunks), `not_json`, `wrong_kind`, `wrong_schema_version`, `invalid` (shape, a chunk naming no card or the wrong layer, a card URL off Confluence, vectors that do not match) and `checksum_mismatch` (sha256 over the same canonical JSON as the builder, Web Crypto injected). `createKbIndex(pack)` searches with MiniSearch (MIT, no dependencies): BM25 over title (boost 3), heading (1.5) and text, prefix and light fuzzy matching, the "Layer N:" prefix, layer descriptions shared by most cards, "Verified on" and "Send support" lines and NOT VERIFIED marks left out of the index; results are unique by page and layer, ties go to the lower page id then layer, and a top score below the pack's calibrated threshold is `not_covered`. With a pack's vectors and a query vector the keyword and dense rankings are fused by reciprocal rank (k = 60). `cardChunks(pageId)` reads a card directly.
- **KB-RAG K1: the KB pack builder**: `pnpm kb:pack` (`tooling/scripts/kb/build-kb-pack.mjs`), run by the KB owner with `CONFLUENCE_EMAIL` and `CONFLUENCE_TOKEN` in the environment, finds the cards by CQL (`space`, `label`, default JA and `rag-card`), reads each body in storage format and its parent's title as the card's group, and writes one chunk per layer with the "Verified on" line and NOT VERIFIED marks, sorted by page id, with a sha256 over the canonical JSON. A card that does not have exactly layers 1 to 4, or has a layer over 1,000 characters, is reported and skipped. It follows `_links.next`, waits for `Retry-After` on 429 (3 retries), names a scoped token when CQL is refused, and refuses to write inside the repository (default `~/apty-kb/`, mode 600). `--customer-names <file>` fails the build naming page ids only; `--diff <old pack>` lists added, changed and removed cards; `--threshold` stores the score K8 calibrates. It prints ids, titles and counts, never card text or the token.
- **KB retrieval (KB-RAG), K0: decisions and the guard that keeps KB packs out of the repository**: the owner accepted D-KB1 to D-KB5 (`docs/tasks/kb-rag/decisions.md`): the Agent may retrieve RAG Answer Cards for a finding or a symptom, amending "No RAG layer, ever" for that only, and the KB reaches SEs as a local pack they import, never through this public repository. `.gitignore` ignores `*.kbpack.json` and `kb-pack*/`, and `npm run audit:kb-pack` fails CI, the release workflow and the release dry run on those names or on any file carrying the pack's kind marker, the extension's dist included; it names paths only, never their text. The owner prompt is `docs/tasks/kb-rag/MASTER.md`; nothing of the feature itself is built yet.
- **DOM Health and DOM Config: a page read just after it loads is no longer marked unreadable**: the frame responder is a content-script loader that imports the responder module asynchronously, so for a moment after a load (longer on a busy machine) a frame has no listener. A frame that did not answer was injected and asked again at once, which met the same gap, so the top frame read as "could not be inspected". The crawl then flagged a reload as a state mismatch, and click replay refused to restore from the seed. After injecting, the Agent now asks again every 100 ms for up to 2 s until the responder answers. This fixes the flaky `dom-config-crawl` "safe mode" and DOM Health "click-only application" E2E tests.
- **Ask Dapty production readiness (W1-W9), where each stands**: all nine are merged: the evidence bundle (W1), the live-fixture suite (W2), the content CDN setting (W3), the default model (W4), the WNV-08 change (W5), the mcp-bridge test fix (W6), the test-recorder build (W7), the ID check and release checklist (W8) and audit items 10, N5 and 14 (W9). Blocked: W2's real captures, on the SE's live-tenant evidence; W8's Web Store ID, on the first store upload. The table is in `docs/STATUS.md`.
- **Ask Dapty: a home for live-tenant captures**: `fixtures/dapty-live/` (with a README on naming, conversion and the redaction checklist) and `dapty-live-fixtures.test.ts`, which runs the check on every case's redacted HAR and compares the verdict, rule ids, gates and suggestion rows with the card the SE observed. No live capture has arrived yet, so it has no cases.
- **A reproducible 5.x Client test-recorder build (test only)**: `tooling/scripts/build-client-test-recorder.mjs <client.zip> <out.zip> [--match …]` puts the compiled reference module and a fetch wrapper in front of a 5.x Client's background, so it records the chat call, the content files and stored-chat saves (not analytics) and answers the Agent; it allows the Agent's IDs, marks the build "(test recorder)" with a TEST-BUILD.txt, and refuses anything that is not a 5.x WXT build. Tested with a fake 5.x Client in a unit test and an E2E suite. See `docs/integrations/apty/TEST-RECORDER.md`.
- **Release readiness: the Agent's IDs in one place**: `npm run audit:extension-ids` (CI and the release workflow) checks that every Apty integration file listing the Agent's IDs lists the pinned ID and the Web Store ID and nothing else; until the store assigns its ID (`AGENT_WEB_STORE_ID`, null) each holds a placeholder and the check reports it as pending. It found `STUDIO.md` listing only the pinned ID; it now has the placeholder too. `docs/development/RELEASING.md` gains the ID steps and an Ask Dapty release checklist.
- **Default model (decision C6)**: a fresh install's provider form opens on Anthropic with `claude-sonnet-5-5`, still bring-your-own-key and off until a key is saved. A saved provider or model never changes: settings that already hold a key, model, host or model list but never named a provider keep the old default (settings migration v3). With **Summarize earlier turns** on, the summary request uses its own model id with the same provider and key, **Summary model** in Settings → AI → Request size: empty means `claude-haiku-5-5` on Anthropic and the chat model elsewhere. English and Chinese; see `docs/development/REQUEST_ANATOMY.md`.
- **Ask Dapty evidence bundle**: with Settings → Troubleshooting → Developer tools on, the Ask Dapty card has **Export evidence**, which saves (after review) the bundle the live-tenant test asks for: the Agent's version and commit, the result, timings, which source answered and why each earlier one did not (page calls, the Client ping, the record's connection failure, the CDN probe, the stored chat's state), and for each file and call read only its scope, status, size, keys and counts, with no conversation text, URL or id. `tooling/scripts/dapty-bundle-to-fixture.mjs` turns a bundle and a redacted HAR into a live-data fixture. DOM Health's validation bundle shares the review dialog. See `docs/development/ask-dapty.md`, "Evidence bundle".
- **Settings: Apty's content CDN can be turned off (decision C5)**: Settings → Apty Integration → "Apty Client: content CDN" (`aptyCdnFallback`, on by default, as merged). Off, no check probes the page for the Client's `player-config.json` or reads the CDN, for content files or the stored Ask Dapty chat; the Client is still found from the page and pinged, and the card shows the Client's own failure message. Finding the Client to ping it no longer fetches `player-config.json` at all. English and Chinese; data flow in `docs/security/DATA_FLOW.md`.
- **Audit items 10, N5 and 14, checked again against the player's source**:
  - **Language codes (14)**: the 5.x player compares the page's `lang` (before the first `-`) to each locale code exactly, with no alias (`locale.service.ts` `getActiveLanguage`). An item named only under `iw`, `in` or `nb` is now missing for `he`, `id` or `no` users (CNV-13), not an open item, and content in `he` does not pass for a page that says `lang="iw"`.
  - **A CSS selector the browser rejects (N5)**: the player retries it with jQuery (`element-identification` `select.ts`), so the selector check leaves it open as not run here, with the Console as the next check, instead of calling it broken (SEL-04). An XPath that does not parse is still SEL-04: XPath has no retry.
  - **The Chinese card (10)**: a test renders every check's card in Chinese and fails on an English sentence. The logs and page-readiness lines from the audit were already translated; the evidence lines of the visibility, widget and selector checks were English prose and are now `key = value` data, and the selector check's "Its element", "Disabled element N" and "Step N" are shown in the card's language.
- **Widget check: WNV-08 only where the regex URL flags can be on**: the 5.x player's `getFeatureFlags()` only ever returns its defaults, where `urlRegex` and `regExpUrl` are off, and nothing fetches a tenant's values (apty-dap `cdn.service.ts:933`, `feature-flags.ts`); the 4.x player fetches them per tenant. On files from a 5.x player (its own files observed, or read from the content CDN) the environment is decided with wildcard matching alone, so the card gives WNV-02, WNV-03 or a pass instead of the open WNV-08. WNV-08 stays for a 4.x player, or files that do not say which player read them (`pack-kit.ts` `playerVersionOf`).
- **Ask Dapty with no setup and no change on Apty's side**: the check now reads Apty from the page itself when the Apty Client reports nothing, which is every Client today in Extension mode.
  - The Client's extension ID comes from the `window-script.js` it injects into every page, so none has to be saved.
  - The content URL and tenant come from its web-accessible `player-config.json`, or `window.__APTY_PLAYER_CONFIG__` in Injected mode. The application and environment come from `app-urls.json`, as the player picks them.
  - The content files, and the user's newest stored chat with its suggestions' ids, are read from the public content CDN with no credentials, through the body deny list and redaction. The stored chat needs the user's ID on the page, as the application's `userIdentificationConfig` names it; an application that uses Apty's own ID falls back to the chat panel, and the card says why.
  - **Every other check reads the CDN the same way**: the widget, visibility and selector checks (a workflow's steps file included) fall back to the content CDN when the Client does not answer, and the card says "Content files read from Apty's content CDN". A Client ID found on the page is pinged once and used only if it answers, so the 5.x Client, which never answers, costs no timeout.
  - Design and sources: [`docs/development/ask-dapty.md`](docs/development/ask-dapty.md).
- **Selector check: screen-gated elements (N9)**: an element captured with a screen token is named as screen-gated when the application has a screen token function (SEL-14), as the player's `isOnCapturedScreen` gate does.
- **Widget check: the regex URL flags**: when the player's regex URL mode would pick another environment, or meets an invalid pattern, the environment gate is open (WNV-08) instead of asserting WNV-02/WNV-03.
- **Router (N1, N6)**: the SE's own authoring and Studio wording ("I can't find the button to publish a workflow", "is there a way to…", "stuck in draft") goes to the model.
- **Strict mode: a page in design mode**: a document whose root is editable (`designMode`) now has its typed content, its direct text and its chosen option withheld as well as its title. Withholding the title returned early and skipped the editable-content redaction, so the root's value reached snapshots in Strict.
- **Ask Dapty check (partial)**: when an end user asked the widget's AI assistant and got no answer, or suggestions that do not open, the side panel reads the conversation and checks it with no model call.
  - **Sources**, best first: the page's own chat calls (Injected mode; the answer while the tab is recorded from the card), the Widget's own conversations reported by the Client and its recorded calls (Extension mode), the widget's chat panel (names only), and a customer's HAR (the chat request, its answer and its Origin).
  - **Checks**, from apty-dap's widget and ai-service code: the chat turned off for the application (DAP-01), a failed chat call or an HTTP error (DAP-02, DAP-03), in Injected mode a page origin ai-service's CORS check rejects, including environment URLs with no scheme (DAP-04), Dapty's fixed "couldn't find information" reply (DAP-05), and each suggestion: opens, opens only if its visibility rule passes, not published here (DAP-06), several items with the name, or unchecked. An item hidden from the widget's list still opens from Dapty, and the card says so.
  - **Where**: in the chat ("Dapty suggested a workflow but nothing opens"), as `run_diagnosis` kind `dapty`, and on the HAR page ("The Ask Dapty chat"). English and Chinese.
  - **Privacy**: every turn is redacted before the check reads it; the card shows the last question collapsed and cut to 200 characters, the suggestion names and statuses, and no URL or id.
  - Design and sources: [`docs/development/ask-dapty.md`](docs/development/ask-dapty.md).
- **The audit item left open (12), and a test that failed under load**:
  - **URL patterns (12)**: matching still follows the player (unanchored, case-sensitive, no port normalising), so the verdict never disagrees with it. What changed is the reason given:
    - a pattern for the page's host written with capitals, or with `:443` or `:80`, can never match; it now gets WNV-03 with that reason, where it got WNV-02, "no pattern for this page's host";
    - an environment that matches only through an empty pattern, which matches every page, is an open item (WNV-04).
  - **XPath's first match (N4)** was already fixed on main (694a160).
  - **Still not changed**: language aliases (14) and jQuery selectors (N5) stay open items; confirming either needs the player's source or a tenant.
  - **Tests**: the packages' test suites run one package at a time. Run together, they made the DOM Health collector's 6-second budget test fail on every run on a 4-core machine; alone it takes about 3.5 seconds.
- **LLM plan Phase C: a size gate, a masking proof, and the data-flow docs**.
  - **Size gate (M1)**: `tooling/e2e/request-budgets.json` holds each named request's size plus 10%; a test fails when one grows past it.
  - **Masking proof (M2)**: one page with PHI-like strings in every place Strict masks, read by all nine reading tools. It found three leaks in Strict, now fixed:
    - the page title at the top of `search_elements`;
    - the text of a contenteditable region;
    - the tab title in the devtools results.
  - **Docs (M3)**: `docs/security/DATA_FLOW.md`, `docs/development/REQUEST_ANATOMY.md`, and PRIVACY.md on Anthropic's 5-minute prompt cache, the summary request, checks answered without the model and HAR files.
- **Fixes from the October audit of the checks (31 open on main, 4 in this branch)**: each was confirmed in the code, or reproduced, before it was fixed, and each fix has a test that failed first.
  - **Router**:
    - An item is named by the words nearest its kind ("the selector for the Save tooltip" names "Save").
    - "missing", "hidden" or "gone" followed by an object no longer reads as "not visible".
    - A request to investigate goes to the model.
    - How-to and ordinary messages ("How would I…", "is this page ready for the demo?") get no check.
    - "the widget doesn't load", "X fails at step N" and the Chinese "widget 没有显示" are routed, so the Home presets route the same in both languages.
  - **Privacy**:
    - An answer given without the model gets the URL policy every tool result gets.
    - A failed call's error text reaches the card and the transcript redacted, with no URL.
    - A HAR check says it read the HAR's files.
    - A locally answered turn keeps its attached chip in the session.
  - **No API key**: a message a check answers runs without an AI provider; anything else still asks for setup.
  - **Files**:
    - A newer 404 of a file wins over an older 200.
    - Only the newest environment's files are read, never a mix, and a HAR's summary names how many environments it holds.
  - **HAR page**:
    - The page is the one the Apty files loaded on, not a sign-in page the HAR starts on.
    - A file over 50 MB is refused before it is read.
    - Calls that brought no file are named as such.
    - A check that answers after another file was picked is dropped, and a failing check is named.
  - **Packs**:
    - The scan leaves segment blockers open when segment.json could not be read.
    - WNV-07 names a widget limited to specific segments with none chosen.
    - DOM-06 quotes the ambiguity when ambiguity alone raised it.
    - A name only under another code for the language (iw, in, nb) is left open, not called missing.
    - The Chinese card shows Chinese text where it showed the Client's English messages.
  - **Selector check**:
    - Only the frame the stored frame path leads to is counted.
    - A selector in jQuery syntax is left open as code the check does not run, not called broken.
  - **Tools**:
    - `run_diagnosis` is offered for selector and page questions.
    - Its schema is 15% smaller and says in words that `step` is a whole number of 1 or more and `language` two lowercase letters.
    - A file request after an investigation gets the file tools only.
  - **Request size**:
    - An image counts at a fixed estimate (1,600 tokens), not its base64 data as text, so a screenshot turn no longer fails under a request budget.
    - The summary request is one message per turn, so a budget can leave out the oldest.
    - Checks answered without the model are kept in summaries.
    - The summary is a user message, not a system one.
  - **Not changed**:
    - URL patterns keep the player's own matching: unanchored, case-sensitive, no port normalising.
    - XPath's first-match rule and the screen token stay as they are: neither is in this repo's player sources nor confirmed. (Both were addressed later: see the entry above.)
- **Summaries of earlier turns (LLM plan P5), off by default**: Settings → AI → Request size → **Summarize earlier turns**. When a chat grows long, the model summarizes its earlier turns, and later requests carry the summary instead.
  - **Masked like every request**: the summary request runs the same outbound filters: masking, the result caps, the request budget and the request report. It carries user and assistant messages only, never tool results.
  - **When**: after a turn whose last request was over three quarters of the request budget, or 20,000 tokens without one. The newest 4 messages and their tool calls stay whole. A chat of 8 items or fewer is never summarized.
  - **What stays**: the chat history shown in the panel is stored apart and stays whole. A failed summary leaves the chat whole too.
  - **Measured** with `npm run report:request-size`, on synthetic data: the 8-turn long chat goes from 10,513 to 9,216 tokens on every later request. The summary request itself is 135 tokens.
  - **Cost**: one more request per summary, and some detail of the earlier turns is lost.
  - **Fixed in the existing compressor**:
    - The agent dropped its `tokenWatermark` and `protectRecentMessages` options, so a split could part a tool call from its result.
    - A failed summary left the turn unsaved.
    - The same chat could be summarized twice in a row.
  - **Tests**:
    - In Chromium: no summary request while the setting is off. With it on, the summary request has the email masked and no tools, and the next turn carries the summary in place of the first turns.
    - The Options accessibility scans pass with the new switch.
  - **Not measured**: real summaries' sizes and what they keep, against a real provider.
- **Sticky tool selection (LLM plan P1)**: a short follow-up such as "ok go ahead" keeps the tools of the chat it continues. Before, it read as casual chat and was offered no tools, so the model could not carry on the investigation it had just proposed.
  - **What a turn gets**: its own message's tool groups plus those of the chat's last 3 turns that selected any. A turn that selects nothing is not remembered, so short replies do not push the investigation out.
  - **Per chat**: the memory is per chat, for the 50 most recently used. A new chat starts empty, so "hi" there still gets no tools.
  - **Fixed order**: tools come in the registry's order, not the order their keywords matched, so the same groups always send the same tool list.
  - **Measured** with `npm run report:request-size`: the follow-up scenario goes from 0 tools (2,784 tokens) to the 6 DOM Health tools it continues (4,585). Every other scenario is unchanged.
  - **Tests**: the request-limits Chromium test checks that "ok go ahead" after an investigation is offered that turn's tools and the debugging loop, and that the same words in a new chat get none.
- **Prompt caching for Anthropic (LLM plan P3)**: Anthropic requests mark the system prompt, which also covers the tools, and the newest message as cache breakpoints. The next step of a tool loop, or the next turn, can read the conversation so far from Anthropic's cache.
  - **Cost**: a cache write costs 1.25 times the input price and a read about a tenth, with a 5-minute lifetime. A prefix under the model's minimum is not cached and costs nothing extra.
  - **Other providers**: no markers. The fixed tool order and P2's byte-stable core keep the start of each request the same for their prefix caches.
  - **Tests**: a unit test checks the request body Anthropic gets: the breakpoints on the system prompt and on the last block of the newest message, including a tool result, and nowhere else.
  - **Not measured**: cache hits or savings against a real provider.
- **A smaller system prompt (LLM plan P2)**: the system prompt is now a byte-stable core plus sections of guidance keyed by tool. A call carries a section only when it offers one of that section's tools.
  - **The core**: identity and scope, the two-extension architecture, the evidence-first answer format, the untrusted-page rule and the tool-call format. It is 1,258 estimated tokens and is sent on every call, the same bytes first.
  - **The sections**: the debugging loop (with `start_investigation`), Client and Widget debugging, retrieving a resource, Studio debugging, and each tool-boundaries paragraph (with the tools it names).
  - **The text**: every line is the earlier prompt's, moved, not reworded. A test checks that every section line is sent exactly once when all its tools are offered.
  - **Mechanism**: the agent gains an optional `instructionsFor(tools)` that composes the prompt per call; the outbound filters and the request budget measure the composed prompt. A test fails if a section names a tool the registry does not have.
  - **Measured** with `npm run report:request-size`, as sent:

    | Scenario | Before | After |
    |---|---|---|
    | Casual message | 3,810 | 1,259 |
    | File request | 6,344 | 4,574 |
    | DOM health | 5,505 | 3,063 |
    | 10-turn investigation | 11,264 | 10,613 |

  - **Request budget**: at an 8,000 budget, the 10-turn investigation now fits (7,873) instead of stopping.
  - **Tests**: the request-limits Chromium test now checks the core alone on a turn with no tools and the debugging loop only with the investigation tools. Its budget scenario uses larger messages, because the smaller prompt left the old ones under budget; all its assertions are unchanged.
  - **Not measured**: savings against a real provider.
- **HAR file check: only Apty's own files are read**: a HAR holds every call the page made. A file of an Apty name from another host or path, such as a `segment.json` of an analytics service, could replace the Client's and change the verdict. Reproduced: a newer third-party `segment.json` hid the CNV-07 cause of a fixture workflow.
  - Only calls under a `tenant-<id>` path segment count now, in both the check and the summary. Both 4.x and 5.x keep their files there in the captures seen.
  - The real 5.x capture gives the same result as before: 15 workflows, 12 hidden.
- **Item names in a check's transcript**: double quote marks left at the ends of a name parsed from a message are dropped. The transcript JSON-quotes the name, so a quote inside it cannot close the quoting early.

- **HAR file check (partial)**: Menu › Check a HAR file runs the visibility and widget checks on a HAR a customer recorded, for when their Apty Client cannot be connected.
  - **Reading the file**: the file is read in the side panel only, kept in memory while the page is open, and never stored or sent. "Clear file" drops it.
  - **Summary**: the page lists the calls and the Apty content files the HAR holds, by name only. It names a HAR with no Apty files and says how to record one (Preserve log on; in Extension mode, from the Client's service worker). It also flags a 4.x capture, and a HAR with no page request, for which the widget check cannot match environments.
  - **Running a check**: pick what is missing (a content kind or the widget itself) and an optional name, then Check. The check runs `evidenceFromHar`, with the deny list and redaction, and the same packs as the chat, and shows the same card, with no model call.
  - **Ask about this result**: a new chat opens with the check's transcript as a chip, marked as coming from a HAR file. The file and its name are not in it, and nothing is sent until Send.
  - **Code**: `readHar` (size cap 50,000,000 characters), `summarizeHar` and `runHarCheck` live in `diagnosis/har-check.ts`. The HAR test builder moved to the shared diagnosis test utils.
  - **Strings**: English and Chinese.

- **Selector and page checks (wave 4, partial)**: a message that names a tooltip, launcher, validation or workflow and says Apty cannot find its element, or that it is on the wrong element, the selector stopped working, it is green in Studio but does not show, a step fails or it is missing after a reload, is answered with no model call.
  - **What it reads**: the item's stored element from its content file (`identificationType`, then `pickedSelector`, `cssSelector` or `xPath`, with `shadowRootSelectors` and `iframesPath`). It runs that selector in every frame of the conversation's tab the way the 5.x player does: the shadow hosts first, then the first rendered match, else the first match. This is DOM Health's port, `playSelection`, run by a new `test-apty-element` request in each frame's responder.
  - **What comes back**: counts and booleans only, never the selector, text or a URL.
  - **What it names** (JA cards):
    - an empty field of the active type, where a filled field of another type is ignored (1496286045)
    - a selector that does not parse (1496286045)
    - one that matches nothing (1496286045; 1496351578 for a step)
    - one that matches only inside a frame when its frame path is empty (1496612922), or at another frame depth than its path (1496973357)
    - one that matches only inside a shadow root it does not enter, or a host selector that finds no open root (1496973357)
    - several matches, of which Apty takes the first rendered (1496907796 for tooltips and launchers, 1496580223 otherwise)
    - a hidden match (1496286045)
    - a match outside the view (1496253303)
    - a generated-looking value (JA 1496875045): a cause when nothing matches, otherwise an open check to re-run after a reload.
  - **Not run**: jQuery and custom-script selectors are code, so they are left to the Console.
  - **On real data**: the real 5.x capture was checked locally and not committed. All 98 stored elements in tooltips, launchers, validations and the baseline journey have the field the check reads filled. Only the picker, CSS and XPath types appear, and 8 elements hold a generated-looking value.
  - **Workflows**: a workflow's steps are read from its own file (`workflow-<id>.json`, as the cards name it) once the Client has loaded it. A step that matches nothing is reported as information unless the message names it. The file name and shape are not verified on a real capture.
  - **Page check**: "Apty cannot select any elements on this page", "the element picker does not work here" or "is this page Apty-ready?" runs a page check. It reads DOM Health's audit of the tab and names each of DOM Health's own risks with its KB card: frames not inspected (1496973375), frames told apart only by position or address (1496286117), virtualized lists (1496678537), covered elements (1496351596), shared ids (1496580223) and elements no automatic selector resolves (1496286045). Open shadow roots are listed as information. Canvas content and closed shadow roots are listed as not checked.
  - **For the model**: `run_diagnosis` gains `problem: "element-not-found"` with an optional `step`, and kind `page`.
  - **Responder API**: `createDiagnosisResponder` now takes its sources as one object.
  - **Strings**: English and Chinese.

- **A logs check (wave 3, partial)**: a message that quotes a Console text the KB cards name, or asks about CSP, CORS, Apty's 404s or the errors in the logs, is answered with no model call. It reads the Apty Client's service-worker logs (a new `readLogs` names why they could not be read, where `getLogs` answers `[]` for both), the Client's own calls (file name and host only, never a URL) and the console the page-world bridge buffered in the conversation's tab, shared with `get_apty_page_logs` through `readTabConsole`. It names "No active application found" or "Error registering IoC" (JA 1496645690), "Error fetching data" or "Error parsing response" (JA 1496253321), "[Apty] No matching version found" or "Failed to load widget snippet" (JA 1496678479), a failed content request of the Client (JA 1496351651), a CSP block or a failed load from a host the Client uses (JA 1496612958, 1496678479), and whether any of the Client's calls returned 404 (JA 1496645781). Other errors are listed with their URLs replaced, never called a cause; a CSP block of another host stays open. Each source it could not read is named, and the card lists what it cannot see: Apty's page logs in Extension mode, and CORS blocks. A request to investigate that only mentions the console or the network ("investigate why the widget doesn't load: check the console error") stays with the model and its investigation tools. The model can run it as `run_diagnosis` with kind `logs`. English and Chinese strings.
- **The visibility checks cover the widget itself, the user's language and HAR files (wave 2, partial)**: a message that says the widget is missing, works in one environment only, or works on some pages only runs a new widget check with no model call, from the KB cards for a missing widget, Test versus Production, an environment URL that is too specific and `app-urls.json`. It matches the page in the conversation's tab against the environments' URL patterns (by order, `*` a wildcard, anywhere in the URL) and names a page no environment covers, a pattern whose path is too narrow for it, or a lower-order environment that wins; it reads the widget's selected segments and the option for other users from `app-data.json`, and leaves membership, rules and the page's CSS to the browser. A message that names a language ("…for French users") also checks that the item has a name in that language, where a regional entry such as fr-CA does not stand in for fr. The card shows no URL or pattern, names languages in the reader's language, and has its English and Chinese strings. Preflight gains "Files the visibility checks read", which names a body deny-list entry that hides them. `evidenceFromHar` reads a HAR file through the same deny list and redaction as the Client's calls; run on the real 5.x capture, the checks agree with the earlier independent count (12 of 15 workflows hidden). Not yet verified on a second capture with a known failing case.
- **Request size limits (Settings → AI → Request size)**: a **Request budget** keeps each request to the AI provider under a size you set, with no model call: earlier tool results become stubs, long earlier messages are shortened and the oldest turns are left out whole (the first message sent says how many) until the request fits. A message that still cannot fit stops with its own error ("larger than the request budget") and is not sent, instead of failing at the provider. An **Answer length cap** goes to the provider as `max_tokens`. Both are off unless set and apply from the next message. `npm run report:request-size` now prints the totals at an 8,000 and a 12,000 budget: at 8,000 an 8-turn chat goes from 11,164 to 7,996 estimated tokens, and a 10-step investigation stops, because the system prompt and its 15 tool schemas alone are 7,816. This is Phase B's P4 (the context budget); the model-written summaries of P5 are not offered.
- **"get segments.json" is answered without the model**: a message that only asks for one of the Apty Client's files ("get config.json", "show me themes.json from the apty client") runs the same privacy-wrapped `inspect_extension_network` tool the model would call, so the chat shows the same result and full-response viewer with no model request and no tokens. A message with anything more in it ("…and count the inactive ones", "why is segments.json empty?") still goes to the model. A turn the runtime answers itself (this one and the visibility check) is now kept in the session as a tool call and its result instead of assistant text, so a follow-up can page the same evidence with `get_evidence_json`, and the outbound redaction treats it like any other tool result.
- **Dependencies: qs 6.16.1 in the MCP bridge**: an advisory published on 29 October (GHSA-6pq8-jhm2-2vcw, moderate) covers qs up to 6.16.0, which express pulls in through `@modelcontextprotocol/sdk`, so `pnpm audit --prod --ignore-workspace` failed. The bridge's qs override floor moves from 6.16.0 to 6.16.1.
- **Fewer tokens per chat request**: a message that only fetches a file ("get config.json", "show segments.json") no longer brings the investigation tools' schemas with the Apty Client network tools; a "why", "debug" or "investigate" in the message still does. The system prompt's two blocks about the tool-call format, which said the same thing nine times, are one sentence.
- **The chat answers "my workflow is not visible in the widget" from the Client's files, with no AI model call (partial)**: `@apty/agent-core`'s `AptyAgentOptions.localResponder` can answer a turn itself; the turn is recorded as one tool call and its result in the session, so a follow-up goes to the model with the check in its history. `@apty/browser-runtime`'s `content-not-visible` check pack routes the message (seven content kinds, a name in quotes, after "called" or around the kind), reads the 5.x content files through the deny list and redaction, and runs the KB card's gates in order: the data, the content version (4.x is named, not checked), the environment, published (sourceId, exact name, then partial, with several matches asked about), hidden or nameless, segments (none, all turned off, rules missing, which rule the user must match), one-sided segment links, the widget's audience and the visibility rule. Each cause carries its rule id, evidence, fix and KB card; without a cause the card gives the next check and what the files cannot decide (the user's membership, runtime rules). Without a name it lists every item with a blocker. The model can run the same check as `run_diagnosis`. The side panel shows it as a card in both languages. Tested on synthetic 5.x and 4.x fixtures and in Chromium against the e2e fake Client; not yet run against the real Client.
- **A Client response body of up to 1,000,000 characters is served (was 200,000)**: the Client's `themes.json` (about 600,000 characters) was never kept, so the Agent could not read it (`too-large`). The Agent now accepts a body answer of up to 1,000,000 characters (`MAX_BODY_CHARS_ACCEPTED`) and the reference service worker keeps bodies up to the same size (`MAX_BODY_CHARS`); the two must change together. The 2,000,000-character total for all kept bodies and the redaction ceiling are unchanged. A Client still running the 200,000 limit keeps working, but still reports `too-large` for that file. The contract test covers a 700,000-character body kept, served and read through the panel.
- **The Widget reference exports `handleNetworkMessage` for hosts that already have an `onMessageExternal` listener**: the reference registered its own listener, while `CLIENT-PATCH.md` said not to add a second one, so a host following the README ended up with two listeners answering one message. The two network verbs are now one exported function the host calls at the end of its own listener, after its sender check and status and logs branches; the reference's listener calls the same function. `CLIENT-PATCH.md` and the README say to leave the reference's listener out in that case, and the contract test covers the function on its own.
- **DOM Health and DOM Config checked against Apty's own source**:
  both features now follow `lib-client-element-identification` and
  `lib-client-utilities` instead of a reconstruction of Studio build 63.
  - *DOM Health* now scores what the Apty 5.x player does. Each element
    gets the selector Studio would store (`match` + `optimize`, ported in
    `apty-selector.ts`), looked up as the player does: open each shadow
    host, then take the first rendered match, else the first.
  - *DOM Health, cross-state stability* replays that stored selection,
    not the DES path, which is a fallback the player keeps off.
  - *DOM Health, hit test* follows `ElementVisibilityService`:
    - cell-centre points in the element's own root;
    - Apty layers looked through;
    - points inside the element's parent pass;
    - 6 of 9 points to pass;
    - opacity counts as hidden.
  - *DOM Health, other fixes:*
    - elements in closed shadow roots are reported as inaccessible;
    - frame selectors are checked for position or `src` dependence;
    - the DES port gets per-token class ignores, `^=`/`$=` class parts,
      the current default ignore list, priority re-enabling overridable
      ignores and the source's `checkDirectElement` and container
      alignment.
  - *DOM Config, ignore conditions* are now written as Apty's DOM Settings
    editor stores them:
    - Attribute Name rows (`selection`) and Attribute Value rows naming
      their attribute, ORed;
    - `In` as a list and `Contains` escaped;
    - class patterns bounded by whitespace, with the stable tokens a class
      rule also drops reported.
  - *DOM Config, new proposals:*
    - Partial Selector conditions, kept parts reaching to the nearest
      changing number;
    - Ignore DOM events as element conditions for continuously changing
      elements that hold no control, from mutation sources the behavior
      probe now records;
    - an "Apty DOM config (JSON)" export in the shape of Apty's
      `domConfig`.
  - *DOM Config, settings:*
    - the debounce defaults to Apty's 100 ms;
    - the container score threshold is fixed at 75;
    - the attribute priority is shown against the application-type
      presets;
    - the assumptions and open questions the source answers are resolved.

- **A new chat's first investigation shows in the summary bar**: the first turn of a new chat ran before it had a session, so its run context was the unscoped `"pending"` id. The investigation and evidence that turn's tools recorded went to the shared unscoped bucket, which the summary bar stops reading once the session exists, and the chat was bound to a tab only on its second turn. When a run context is configured, `useChat` now creates the session before the first turn and resolves the run context with its id; a turn stopped or reset before it starts deletes that session. The accessibility e2e now requires the summary after a new chat's first tool call, and its investigation test no longer sends a greeting first.
- **UI redesign (one PR)**: the side panel and Options page move to one design system. WP1: the design's 18 colours are `--ds-*` tokens in both themes, and the semantic variables (background, card, primary, muted, border, input, ring, info, success, warning, destructive and new muted tints) point at them; a unit test keeps every text, control-border and status colour at its WCAG contrast. Inter 600 is bundled; monospace is the system stack; the type scale adds `text-small`, `text-title`, `text-display` and `text-score`; cards are 12 px round and dialogs 16 px. Button (40/44/32 px; new `primary` and `danger`), Badge (tone pills and `StatusBadge`, always an icon, dot or spinner plus the word), Alert, Input, Select, Textarea and Dialog are re-skinned on the tokens; Notice, OptionCard, ListRow, ProgressBar, ScoreRing, EmptyState and Skeleton are new. Dialogs now return focus to the button that opened them. `npm run audit:design-tokens` (a CI step, so `ci:local` has 24) fails on a hard-coded palette colour, hex or rgb literal, arbitrary or large text size, bold weight, uppercase or letter-spacing; WP2 took every one of those to zero in the side panel, Options and `@apty/ui` (the content script's host-page overlay, fake mouse and capture outline and the toolbar badge colour are exempt, as Chrome or the host page draws them). Section captions read in sentence case, and six Title Case labels became sentence case ("DOM health", "DOM config", "Automatic selection breakdown", "Manual selector dependency", "Cross-state selector replay"). Bold text is weight 600 and Inter 700 is no longer bundled. The syntax-highlighted code block gets its theme background again (its `hsl(var(...))` colours were invalid). Deleted, as the extension never renders them: `@apty/ui`'s default welcome screen with its UX-audit dialog, `LoginPrompt`, `ModelChangePrompt`, `UpdateBanner`, `ModeIndicator`, `ConfigurationGuide`, the chat theme presets and the compact and minimal tool displays. WP3: the side panel header is a Menu button, the app mark, the title "Apty Live Debugging" and a New chat icon; New chat asks before it stops a running reply, saves the chat at once and then clears it, and Alt+Left does the same (or goes back from a page). The menu is a drawer from the left (Esc closes it and focus returns to Menu) with New chat, the tools (DOM health, DOM config, Selector checker, Network inspector), the five most recent chats with their time and a delete action, View all, Connections and Settings; it replaces the header's settings and history buttons. A bar under the header names the page being inspected and whether it can be. DOM health and DOM config are full-panel pages with Back instead of cards above the composer, and the chat under an open page is inert. Home asks "What are we debugging?" with three investigations; See all adds the other two and DOM config. Typing / in the composer lists the tools, the investigations and the skills, filtered as you type and chosen with the arrows and Enter. `@apty/ui`'s Suggestion and ScrollArea components, which nothing used any more, and the `@radix-ui/react-scroll-area` dependency are removed. WP4: a "N to set up" badge in the bar under the header and on the menu's Connections row counts only what blocks: no AI provider, a configured Apty Client or Studio that does not answer, or a page the extension cannot inspect (a Client or Studio that was never set up is not counted), and hides at zero. The Connections page (from the menu or the badge) shows the AI provider, the Apty Client and Apty Studio, and whether this site can be inspected. Each peer has its status, an extension ID field checked with the existing rule, this panel's own ID to copy into the peer's allow-list, and a Connect button that checks and saves the ID the same way Options does. With no provider configured, the composer's model selector is a "Set up AI provider" chip, and a message sent anyway still shows, unsent, in a warning notice with Set up and Dismiss. The readiness pills on Home are removed. WP5: DOM health's checks run in a store outside the card, so leaving its page never cancels one, and the application audit can be stopped between pages, keeping what it reached, marked as stopped (`runApplicationDomHealthAudit` takes an `AbortSignal`; the Stop button comes with the DOM health page). The menu's DOM health and DOM config rows show their status: Not checked, the page while auditing, "61 · Fair" or Couldn't finish; Not generated, "Page 4 of 20" while capturing, Not exported, Exported or Couldn't finish. DOM config counts its results as exported only after Copy all or an export, until new results arrive. While a check or a capture runs, a bar under the header shows the tool, its progress and the elapsed time, with View. Grades read in sentence case ("Needs attention"), and the investigation, component and hypothesis status labels are translated (en and zh). WP6: DOM health is a page instead of a card. Before a check it asks what to check (this page or the whole application) and how to discover links, and offers "Check this page" or "Audit application". While it checks, it says to keep the tab open and, for the whole application only, offers "Stop check". The result shows the score in a ring with "out of 100", the grade and confidence, when and what was checked, and a coverage bar with the states or elements reached; when the score may still change, a note says to treat it as a first read. "Full breakdown" holds everything the card showed (metrics, risks, frames and exclusions, the DES steps, the per-page table and, with developer tools, the route probe); "Settings" holds what to check, link discovery and the threshold overrides in effect; the download icon is "Export validation bundle". "Ask about this result" starts a new chat the way New chat does (asking before it stops a running reply, and saving first), with an editable question in the composer and the validation bundle as a removable chip; nothing is sent until Send. `@apty/ui`'s `onNewChat` takes an optional draft (`ChatDraft`: text and chips) for this. The breakdown's labels read in sentence case, and the card and its 25 strings are removed. WP7: DOM config is a page instead of a card. Setup offers the scope as cards (safe whole-application capture marked Recommended), what it proposes, and "Advanced options" summarized from the current values (runs per page, page and time limits, the behavior probe); "Or capture by hand" opens Capture current state and Import runs. The scope's notice, the deep-mode confirmation and the question before replacing pages captured by hand stay. While it runs, the page shows "Capturing page 4 of 20" (kept between pages, which also fixes the job bar and menu, and their count, which was one ahead), the path, what it is doing now, the run and the time against the limit, the pages captured so far and "Stop capture". The results say whether they were exported, sum up the capture (pages, runs each, time, scope) and list the proposed settings and the details (Pages, Iframes, Coverage, Warnings), each opening the view the card's tabs held; "Export results" offers Markdown, JSON and Copy all, and "Run again" opens setup. "Ask about these" starts a new chat with the Markdown export, redacted as a tool result, as a removable chip; nothing is sent until Send. WP8: a failed answer is an error notice in the chat, after whatever had streamed: "Couldn't get an answer", one sentence for the cause (a refused key, a rate limit and when to retry, offline, an unreachable provider, an endpoint or model not found, a model without tool calling, a conversation too long for the model, a timeout, a cancelled request, the step limit, or anything else), the provider's message under Details with any key it echoed masked, Retry, and "Open AI provider settings" when that setting can fix it. A reopened chat keeps the notice, and Send stays Send after an error. Tool calls are cards with a status badge (pending, running, needs approval, approved, completed, error, denied) that open to their parameters and result in scrollable mono blocks, each with Copy. The user's words sit in a quiet bubble with their chips and attachments under it; answers keep headings small, indent lists, and scroll wide tables and code blocks inside the message (a wide table used to push the whole chat sideways). Every answer has compact Copy (and, on the last, Save as skill and Retry) with tooltips, and Copy shows a check for 1.5 s. While a turn runs, "Processing..." follows the last message and messages sent meanwhile show as "N queued" beside the composer. The approval prompt is a warning card with a mono countdown and its summary in a scrolling block, and several requests stack in a column capped at half the panel. The selection and monitor intervention cards are rebuilt from the design's cards, option cards (real radios and checkboxes) and notices, and the redaction-off banner is a warning notice. Deleted, as nothing rendered them: the intervention mode toggle, `@apty/ui`'s avatar (with the `@radix-ui/react-avatar` dependency) and the old loader. H1: the accessibility e2e file (402 s) and the DOM health application e2e file (161 s) are split by surface, and the accessibility one by theme too, so each file runs in its own browser well under the 180 s limit. WP9: the investigation summary above the composer is one 44 px row (its status with a dot or a spinner, "n of m steps" from the real plan, the diagnosis confidence and Expand) that opens to the plan, the components, the timeline and the diagnosis stacked in one panel, sized so the Send button and 96 px of the chat stay in view (also under the taller live-investigation banner); Esc closes it and returns to Expand. The confidence badges keep their weights (solid confirmed, tinted likely, outlined possible, dashed unknown, each with its icon) and read in sentence case. The plan is a numbered checklist whose state each row names for screen readers, with "1 of 8 steps done" and no progress bar. The timeline is a line of clusters, each with its time, its sources' icons (in place of emoji) and one "View details" holding its evidence, failures marked with an icon and a word; "Likely related incident" is an info badge, still only when the correlation says so. Component health is two rows with a status badge each and the probes under them. The selector analysis shows the recommended selector in mono with Copy, a three-segment meter with its word (never a number) and the live match count, other candidates as compact rows, and an iframe or Shadow DOM boundary as a notice. JSON keys, strings, numbers and nulls each have their own colour. `@apty/ui`'s code block, which nothing rendered any more, is removed with its `react-syntax-highlighter` dependency. WP10: deleting a chat from the menu asks first ("Delete this chat?", the title quoted up to 60 characters, Cancel focused); deleting the open chat still starts a new one. A chat records the hostname of the http(s) page it was first saved on (`siteHost`, never the URL; none for other pages or older chats), shown in the menu as an initial and the host beside the time. The recent chats show three placeholder rows while they load, "No conversation history" when there are none, and "Couldn't load recent chats." with Retry when the store can't be read (`getAllConversations` now rejects instead of returning nothing). On a page the extension can't inspect, DOM health (which said nothing before) and DOM config open with a warning notice giving the reason and the fix, and their start buttons are disabled and point at it; the bar says "This page" when the page has no hostname. A failed DOM health check offers "Check again". The panel shows its header, bar and Home in placeholder blocks while settings load, never a bare "Loading...". The error screen is a centred empty state with "Try again" (it resets the screen, as before) and Details showing only the error's message, with any key in it masked. The confirmations (stop investigation, turn redaction off, replace a skill, delete a file, delete stored data, revoke all approvals) share one `ConfirmDialog`: title and description, Cancel first with the initial focus, the danger action last, and no closing while a request runs; the export review is the wide size and the skill and file previews the preview size. WP11: Options has a header with the app mark, "Apty Live Debugging" and the "Settings" title, 44 px underline tabs named "General", "AI", "Skills" and "Connection" that stay at the top while the page scrolls and scroll sideways when they don't fit, and one 720 px column with 16 px between cards. Cards are 12 px round with 16 px padding (24 from 640 px up); switch rows put the label left and the switch right from 640 px up; keys, URLs and model IDs are mono. The save message is a notice (a status, or an alert for an error) with a named dismiss button, and its slide-in stops under reduced motion. Status badges in the MCP bridge and Apty Client cards carry an icon or spinner as well as the word. Deleting stored data, revoking all approvals and deleting a skill open a confirmation (a skill used the browser's own confirm box). Both themes follow the saved setting, and the page applies the theme it last showed before the setting loads, so it no longer flashes light. WP12: a keyboard-only e2e runs every flow (the menu and a tool, starting and stopping a capture, asking about a result, deleting a chat, the Options tabs) and checks the main controls' names; `npm run audit:design-tokens` no longer reads a baseline file and fails on any hard-coded colour or size; the Web Store screenshots are taken again from this build.
- **The migration of data written under AIPex names is removed (Part A)**: the extension is at 0.1.0, the Web Store listing does not exist, and the owner confirmed that no build was installed outside Apty developer machines, so there is nothing left to migrate. Removed: the `aipex_*` chrome.storage key renames (at start-up and on first read), the `aipex-conversations-db`, `aipex-screenshots-db`, `aipex-skills-fs` and `AIPexSkills` database moves, the `aipex-sessions` agent-session move and its fallbacks, the one-time import of the upstream's localStorage conversations, `aipex_last_capture_event` in "Delete everything", their tests, the legacy-storage e2e and the branding allow-list entries for those names. A developer machine that still holds data only under the old AIPex names starts empty; one that already ran a build from after R2 keeps its `apty-*` data.
- **`npm run lint:dependencies` (`knip --strict`) passes and blocks CI (Part B)**: step 23 of CI and `ci:local` now stops the build on a finding, instead of reporting 311. Deleted, as nothing in production reached them: the manual replay controller, the streaming state manager, the panel's old `filterNetworkCalls`, the upstream proxy's `createEmptyToolArgsFinalizer`, the unregistered `take_snapshot` tool with `capSnapshotText`, 12 unused types, constants and aliases, and 37 barrel re-exports nobody imported; the 18 tests that covered only that code went with it. 87 declarations only their own file uses are no longer exported. The 115 exports only tests import are tagged `@internal`, which knip's production mode skips. `react` and `react-dom` are now required peers of `@apty/ui` and `@apty/browser-runtime`, which import them; `ai` is a devDependency of `@apty/ui`, which imports only its types. `services/connection-test.ts` is now `connection-check.ts` and dom-snapshot's `health-hit-test.ts` is `health-hit-testing.ts`, because knip took both for tests. The explicit `any` baseline is 595.
- **Repo hygiene (C3)**: a script test fails if `CLAUDE.md` stops being the same as `AGENTS.md` (it is a symlink to it). The finished WP3, WP7, WP8 and WP9 specs moved to `docs/archive/tasks/`; `docs/tasks/README.md` says why the rest stay. `knip.json` marks the production entry files, so `npm run lint:dependencies` (`knip --strict`) analyzes the code instead of reporting every dependency unused; what it finds now is real and step 23 stays informational.
- **The rebrand from AIPex is finished (C1)**: `@apty/agent-core`'s `AIPex` class and `AIPexOptions` type are `AptyAgent` and `AptyAgentOptions` (no alias; the package is not published), and its console prefix is `[AptyAgent]`. The skills list moves from the `AIPexSkills` IndexedDB database to `apty-skills-db` on first use, like the other databases R2 moved. `apty-cli` reads `APTY_WS_URL` and `APTY_CONNECT_TIMEOUT`; `AIPEX_WS_URL` and `AIPEX_CONNECT_TIMEOUT` still work for one release, with a note on stderr. Chat screenshot links use `apty-screenshot.invalid` (the old host still resolves), the content script's snapshot message is `apty:collect-dom-snapshot`, the built-in skill-creator says it extends the Apty Agent (on a new install; an existing one keeps the description it stored), and `@apty/ui`'s unused `ContentScript` overlay (and its `aipex_open_omni`/`aipex_close_omni` actions) is removed. The branding check now fails on each of those old names.
- **DOM Config manual capture, import, page detail and three more tabs (step R4b)**: "Capture current state" adds a run of the tab in front exactly as it is (a modal, a form, a record) under a page name the SE types, without navigating, clicking or reloading, and says when the state was already captured under another name. "Import console script results" pastes or loads the console script's output as the runs of one page, keeps the valid runs and lists each failing one with what is missing; the script itself is one Copy away. Both add to the crawl's capture, or work without one, in the same report; a new crawl asks before it replaces them. Each page opens to its runs, what changed between them and a raw-profile download behind a page-data warning. New tabs: Iframes (application iframes needing handling first), Coverage (marks captured, not applicable or planned re-run the analysis and reach the Markdown) and Warnings (every warning, weak selectors, pages not ready with "Capture another run"). `PRIVACY.md` gains a DOM Config section and `docs/development/dom-config-runbook.md` is the SE runbook.
- **DOM Config card in the side panel (step R4a)**: a "Generate DOM config" tile on the start screen and a card after DOM Health run the whole capture from the panel: scope (this page, safe, or deep after a confirmation), runs per page, the behavior probe and limits; live progress per page with Stop; a report with the five settings tiles, every warning, the Ignore conditions laid out like Apty's builder with include and exclude per rule, and the Settings tab. Copy per value and per section, and Markdown and JSON export, contain only the included rules. DOM Config and DOM Health no longer navigate the same tab at once. Results stay in memory.
- **DOM Config captures a page once when the application links back to it with a cache-busting parameter**: starting on `/home`, a link to `/home?nocache=…` used to give a second `/home` page and spend one of `maxPages` on it. A state whose route identity matches a captured page apart from placeholder-valued query parameters is now listed `skipped`, "duplicate of …", and not counted. Literal query values (`?view=visits`) still make separate pages; Audit Application is unchanged.
- **DOM Config no longer reads a port as a record number**: `http://localhost:49321/frame.html` gave a record-specific `src Regex ^.*\d{5,}.*$` rule. Digits after the `:` of a `scheme://host:port` no longer count as a record number or a PII digit run; a record number in the same URL's path still does.
- **Dependencies: zod 4.6.7, undici 6.29.1, body-parser 2.4.0, fast-uri 4.2.3**: advisories published on 23–24 October made `pnpm audit --prod` fail. zod below 4.6.6 can exhaust memory validating oversized constrained collections (GHSA-mrhx-c7xc-m3w5, high; the workspace packages now require `^4.6.7`, the MCP bridge overrides it to `^4.6.6`); the undici 6 copy that `@ai-sdk/provider-utils` pins has two denial-of-service advisories (GHSA-xjj6-f33q-929c, GHSA-4qv8-2p9j-2685), fixed by a `@ai-sdk/provider-utils>undici` override that leaves openai's undici 7 alone; the MCP bridge's body-parser and fast-uri override floors move to the patched releases. THIRD_PARTY_NOTICES.txt follows.
- **DOM Config crawl (step R3)**: `runDomConfigCapture` crawls the application from the current page and captures each page or state two to four times, the second after a fresh visit (the URL loaded again, or the recorded clicks replayed from the start for a state a click reached), with the behavior probe, page and time limits, a stop signal and a return to the starting page. A fresh visit that shows another state is labeled `state-mismatch` and kept out of the rules. `captureCurrentState` adds a run of the tab exactly as it is, for modals and forms, without navigating. The crawl is Audit Application's: its traversal moved into a shared driver (`application-crawl.ts`) that takes the per-state work as a visitor, with the audit's behavior and tests unchanged.
- **Audit Application no longer fails a restoration because a frame answered late**: right after the seed URL was reloaded (or a recorded click replayed), the first read of the page could miss a frame that had not answered yet. The two fingerprints then compared `uncertain`, the restoration was failed as if the screen were different, and the branch was reported `not-discovered`. The state is now read once more after the DOM settles when that happens, before the seed check, each replayed hop, a direct URL load and the capture before a click. It made the click-only DOM Health e2e fail intermittently.
- **DOM Config writes one rule per condition list**: when a pattern such as `^ui-id-\d+$` was both seen changing between runs and found by shape, the engine wrote it twice, once per kind of evidence. It now writes it once, under the stronger evidence, with the values of both.
- **DOM Config collector and behavior probe (step R2)**: every frame of a tab, cross-origin frames included, is profiled by its own content script in the DOM analysis console script's JSON shape, with Apty's own markup, password managers and overlay vendors left out, the element behind each high z-index, each frame's real `src`, open and closed shadow roots, and bounded values. A three-second probe after the page settles measures mutation bursts for the debounce. Element fingerprints are not collected; `docs/development/dom-config.md` says why.
- **Withholding a URL path no longer takes seconds on a long run without an `@`**: the path policy found emails with a global regex that rescanned such a run from every character, about 14 s on a 100,000-character path. It now scans the path once and replaces the same emails; a test compares it with the regex on 5,000 generated paths.
- **DOM Config engine (step R1)**: `buildDomConfigReport` turns several DOM analysis runs per page into Apty DOM Settings values (ignore conditions, attribute priority, Shadow DOM, debounce, max z-index, ignore DOM events), each labeled measured, derived or default and each rule with its evidence. It validates the console script's JSON, reports what Apty's reconstructed defaults already ignore, never writes page data that is not identifier-shaped into a rule, and gives the same output for the same input. The noise list shared with DOM Health gains the confirmed Apty, password-manager and extension markers. See `docs/development/dom-config.md`.

- **Redacting a URL with many sensitive query parameters no longer takes seconds**: `redactUrl` re-serialized the whole query once for every sensitive parameter name, so 5,000 of them took about 6 s and 10,000 about 28 s. The query is now rebuilt once, with the same output, and parameter names are checked for a credential word with a scan instead of a regular expression built for each parameter.
- **The credential-word key/value pass no longer takes up to a second on long runs of credential words**: `token=…`, `api_key: …` and the like were found with a regex that, from every start in a run such as `token-token-…`, tried every place the credential word could sit in the key, about 0.5–1 s per call on 100,000 characters. They are now found by looking back from each `:` or `=`, in linear time and with the same matches; tests compare the scan with the regex it replaces.
- **Redacting text no longer takes seconds on long runs of letters and separators**: emails, URL userinfo and JWT-shaped strings were found with regexes that rescanned a run such as `a-a-a-…` from every word boundary in it, about 18 s per call on 100,000 characters. They are now found by scanning from each `@`, `://` or `.`, in linear time and with the same matches; tests compare the scans with those regexes.
- **An object or array under a hyphenated credential key in cut-off JSON text is masked whole in Strict and Standard**: the key scan for text that is not one JSON value now matches hyphenated names such as `X-Api-Key`, `x-auth-token` and `Proxy-Authorization`, so `{"X-Api-Key": {"v":"…"}` no longer keeps everything after a masked `{`. String values are masked as before and Off is unchanged. Where masking the value whole would cut short a match a later pass makes across it (a PEM block split across members), the result is the one from before, so it never shows more than it did.
- **More header and client credential names as JSON keys are masked in Strict and Standard**: the exact key list now includes `x_csrf_token`, `x_xsrf_token`, `x_session_id`, `x_amz_security_token`, `client_secret`, `authorization_token`, `private_token` and `x_access_token` (any case or punctuation), so a tool result such as `{"X-CSRF-Token":"…"}` or `{"clientSecret":"…"}` no longer reaches the model unmasked. Off is unchanged, and keys that only contain a credential word, such as `token_count` or `session_start_time`, are still not masked by name.
- **`X-Api-Key`, `X-Auth-Token` and `Proxy-Authorization` as JSON keys are masked in Strict and Standard**: the exact key list now includes `x_api_key`, `x_auth_token` and `proxy_authorization` (any case or punctuation), so a tool result such as `{"X-Api-Key":"…"}` no longer reaches the model unmasked. Off is unchanged.
- **PRIVACY.md's redaction table matches what reaches the model**: header lines and credential words in text are masked in Off too, JSON keys are matched by an exact list (now in the doc), and `redaction-table.test.ts` pins every row's Off column.
- **Client JSON bodies over 100,000 characters can be read** (the real
  Client's `rules.json` is 109,410): such a body is redacted value by
  value with the same redactor, up to 2,000,000 characters, instead of
  being withheld. It is still withheld when it is not JSON, holds one value
  over 100,000 characters, or has a match that would run from one value into
  the next; a test compares the result with whole-text redaction and fails on
  any secret the whole-text pass hides and this one shows.
- **Network calls read as unique requests, end to end**: the Settings
  panel and the chat's `list_extension_network_resources` group the Client's
  calls by method + URL without query ("32 unique requests (105 calls)"),
  with a count, a failed marker and a per-request history.
  `inspect_extension_network` and **View body** read the newest call that
  has a body, and say when it is an older one. The reference service worker
  keeps bodies per request (latest success and latest failure) under a
  total budget instead of for the last 10 calls, reports `hasBody` per call
  and a `reason` when a body is missing (both optional). See
  `docs/integrations/apty/CLIENT-PATCH.md`.
- **Redaction keeps a JSON body JSON**: a JSON object or array is redacted
  value by value with the same passes. A key the key/value pass treats as
  sensitive (`auth`, `session…`, `…token…`) now loses its whole value
  whatever its type, where a number came out as a bare `<REDACTED>` and an
  object or array lost only its first character; a string ending in
  `token=` no longer masks the values after it. Text that is not JSON, and
  JSON where a PEM block or URL userinfo match runs from one value into the
  next, are redacted as one text as before.
- A medical record number written in text (`MRN 4815162342`, `?mrn=…`) is
  masked in Strict and Standard; before, only an `mrn` key was.
- The chat tools redact the Apty Client's error text where they build their
  result; the outbound sanitizer already masked it before the model.
- `check-tag-on-main.test.mjs` no longer writes into the repository being
  pushed when the pre-push hook runs it from a linked worktree.
- **Groq chat works again**: Groq rejects a `strict: true` tool whose
  parameters have no properties (`connect_apty_client` and the other
  no-argument tools). For Groq hosts only, those tools are now sent without
  `strict`; tools with parameters and every other provider are unchanged.
- **Widget network calls** (Settings → Apty Integration → Apty Client): load
  the calls the Apty Client reports, filter them by text and by
  failed/4xx/5xx, read a response body, and download either as JSON, with no
  AI model involved. URLs get the chat tools' URL policy, bodies the body
  deny list and redaction, and every failure says what to change. The panel
  and `inspect_extension_network` share one path from a call to its body.
- The Widget team's reference service worker answers
  `list-observed-resources` and `get-resource-body`, recording the Widget's
  own requests through `observedFetch`; a contract test keeps it in step
  with the Agent's schemas. The Widget team still has to adopt it.
- Decided against an Agent-side `webRequest` recorder: a spike showed Chrome
  does not show one extension's requests to another.
- Widget network calls panel: a relative Client URL such as
  `/api/users/4815162342.json?dob=…` is masked under the current redaction
  mode (Strict hides the record number and query values, Standard the query
  values), and an unparsable URL shows empty, never raw. An older body answer
  can no longer replace a newer one, and a reload drops a body still
  loading. The list download records its filter text, status class and
  "shown N of M".
- A Client list longer than 1,000 calls is read instead of rejected as
  malformed: up to 5,000 are accepted and the newest 1,000 kept.
- The reference `observedFetch` no longer slows the Widget's own fetch: it
  returns the Response as soon as `fetch` does, reads the body afterwards
  from a clone (stopping at 200,000 characters; a longer body is not served
  and the Agent hears `found: false`), never throws a recording error into
  the Widget, records a relative URL as `fetch` resolves it in a service
  worker, and writes to session storage once the calls pause. Checked by the
  contract test with a mocked `chrome`, not against the real Widget.
- An Apty Client body longer than redaction can cover whole (100,000
  characters) is no longer redacted in part and stored cut off: it is neither
  shown nor stored, and `inspect_extension_network`, the Widget network calls
  panel and `get_evidence_json` say it was too large to redact safely. The
  body is now redacted once, after it is decoded, so a secret's placeholder
  no longer pushes a body at the limit over it, and base64 longer than the
  limit is no longer cut before decoding. Checked with unit tests and a
  mocked `chrome`, not against the real Client or Widget.
- URL masking fails closed: a URL that can't be parsed is shown as empty,
  never as its raw text; a relative URL, a `file:` URL and any string under a
  URL key (or a whole value shaped like a URL under any key) are masked like
  absolute ones; `file:`, `chrome:` and `chrome-extension:` URLs keep a real
  origin instead of `null`, and a local file's title is dropped in Strict.
  Prose and console text are unchanged. Checked with unit tests and a mocked
  `chrome`, not in a real browser.

## 0.1.0 — 2026-10-16

The first release of Apty Agent. Everything below shipped in 0.1.0; the
subsections keep the order in which the work landed, newest first.

### Production readiness (security, privacy and release)

- Model output can never load a remote image or media: Streamdown blocks
  remote `<img>`/`<video>`/`srcset`/CSS `url()`, and the extension-page CSP
  allows images and media only from `'self'`, `data:` and `blob:`.
- OpenAI requests send `store: false`.
- Deleting a conversation, the history cleanup and "Delete everything" also
  delete the agent's own session history; the last captured element is no
  longer stored.
- Every tool result, attached context and MCP reply goes through the URL and
  page-title policy of the redaction mode.
- The approval gate is tighter: console commands are never remembered,
  typing and clicking have separate grants, CSS values are checked, tab
  switching and closing are gated, DOM Health application-deep runs ask
  first, and form fills and skill runs show what they will do.
- The MCP bridge and the extension authenticate each other (HMAC
  challenge–response, signed calls) and the daemon publishes an allow-list
  of tools; grants are per requester.
- LLM rate limits and 5xx errors that happen before any output are retried;
  truncated JSON with a sensitive key is redacted to the end; page hooks fail
  closed; session snapshots no longer overwrite each other; the service worker
  catches unhandled rejections; offline errors say so.
- Unused dependencies and about 4,500 lines of dead code were removed, and
  `pnpm audit --prod` is clean with nothing ignored.

### Remaining audit gaps and production readiness

**Bugs**
- `get_apty_page_logs` now captures console output written while a page is
  still loading: the console bridge is bundled self-contained, so Chrome
  injects it before the page's own scripts instead of loading it through an
  async `import()`.
- The "agent is working" border shows on the page again, and pages no
  longer log "Access to storage is not allowed": the side panel messages
  the tab instead of the content script reading extension storage.
- An approval answered after an MCP call had timed out could still run the
  action. MCP-originated requests now expire after 40 s, leaving the action
  about 20 s before the bridge's 60 s timeout; the prompt shows who asked and the time left.
- Settings → General switches (response bodies, deny-list, verbose
  logging, skill execution) were never stored unless the user also saved
  the AI tab; they now save when flipped.
- A skill tag linked to a page that doesn't exist (`src/pages/options`).
- The welcome screen cut off its top in a short side panel.

**Security**
- The MCP daemon token travels in the WebSocket handshake
  (`apty-token.<token>` subprotocol) and a `?token=` URL is refused.
- Skills can no longer import packages from a CDN (remote code); the
  third-party model-list fetch and the unused host-access config are gone.
- CI runs CodeQL, a TruffleHog secret scan and a coverage gate on the
  security-critical modules; `npm run preflight` checks without rewriting
  files (`npm run fix` does that).

**UI**
- A readiness check on the welcome screen shows the model, the Apty Client
  connection and whether the page can be inspected, with links straight to
  the setting that fixes each one.
- Options tabs and sections have URLs (`?tab=connection#apty-client`):
  reload, Back and links work.
- Typing a provider's first API key turns it on; Save stays in view on the
  AI tab; every switch has an accessible name.

**Observability**
- All debug output goes through the leveled logger instead of being
  stripped at build time. Production builds log warnings and errors;
  Settings → General → Troubleshooting → Verbose logging turns debug logs on.

**Release and docs**
- Releases include a Web Store package without the manifest `key`.
- New: `PRIVACY.md`, `docs/TROUBLESHOOTING.md`,
  `docs/store/WEB_STORE_LISTING.md`, and a short `docs/STATUS.md` (the old
  round-by-round log is `docs/development/STATUS_HISTORY.md`).

### Fixes from the 2026-10-08 repository audit

**Security**
- Risky actions (running JavaScript, filling fields, typing, uploads,
  downloads) now wait for a click on Allow or Deny in the side panel. The
  model can no longer approve its own action: `confirm_risky_action` is
  gone. "Allow on this site" grants are per tool and origin, expire after
  15 minutes, and can be revoked on the options page.

**Privacy**
- Page response bodies are only captured when enabled under Settings →
  Data handling, with a host/URL deny-list.
- Stored conversations and screenshots are deleted after 7 days without
  use; the options page can delete them immediately.
- Debug console output is stripped from production builds (since replaced
  by the leveled logger; see the section above).

**DOM Health**
- Frames are answered by a React-free responder in every frame; a frame
  with no live responder (for example after an extension reload) gets it
  injected and is asked again. The UI mounts in the top frame only.
- Closed shadow roots are inspected through
  `chrome.dom.openOrClosedShadowRoot`; the stability wait covers every
  frame and shadow tree; the Agent's own UI is no longer counted.

**Apty Client**
- Connection failures name the cause (not allow-listed, bridge missing,
  timeout, malformed answer) and this Agent's ID; the options page runs
  the real handshake and offers Test connection.
- Full response bodies can be viewed, copied and downloaded from the tool
  result; evidence and investigations survive a side-panel reload or a
  service-worker restart.

**Found and fixed by the real-browser tests**
- The Options page's MCP bridge Connect button was always rejected as an
  "Unauthorized sender": privileged messages are now trusted by the
  sender's chrome-extension:// URL, not by the absence of a tab.
- The agent could not connect to the Apty Client unless the optional
  "Manage extensions" permission was granted.
- Custom tool views (the full-response viewer) never showed for tool calls
  folded into "thinking details".
- Bookmarks and history context logged errors when their optional
  permissions were not granted.

**Engineering**
- CI had stopped running any checks: `pnpm/action-setup` failed because
  the workflow and `packageManager` both named a pnpm version. The
  workflow now takes it from `packageManager`.
- Real-browser tests (`npm run test:e2e`, 23 tests) drive the real side
  panel and agent loop against a scripted model, fake Apty Client
  extensions and the real MCP daemon in Chromium, in CI; a tag-triggered
  release workflow builds, tests, zips and checksums the extension.
- `AIPex` defaults to 30 turns instead of 2000.

### Apty Client resource inspection: fixed the transport, verified against real Chrome

**Fixed — critical, verified against a real Chrome build, not just mocks**
- The Apty Client Service Worker network inspection feature below (V1) was
  built and unit-tested entirely against a mocked `chrome.debugger` API that
  always succeeded. Built a real two-extension Chromium test harness this
  session (Puppeteer + the pre-installed Chromium, not part of the repo) and
  found that `chrome.debugger.attach({targetId: <another extension's
  Service Worker>})` unconditionally fails in real Chrome with "Cannot
  access a chrome-extension:// URL of different extension" — a hard
  security boundary with no permission/flag workaround, confirmed by a
  sanity check that the identical API call against a plain tab in the same
  harness succeeds immediately. This means the entire V1 design below could
  never have retrieved a real Apty Client resource in production.
  `resolveServiceWorkerTarget`'s target-type filter had a second, smaller
  real-Chrome-only bug on top of that: `chrome.debugger.getTargets()`
  reports an MV3 service worker as `type: "worker"`, not
  `"service_worker"`, in this Chrome build.
- **Rearchitected the transport to cross-extension messaging**
  (`chrome.runtime.sendMessage(extensionId, ...)`) — the only mechanism
  Chrome actually allows for one extension to ask another for data. This
  requires the Apty Client to cooperate (allowlist this extension under
  `externally_connectable`, implement the `apty-debug-agent:*` message
  contract) — the same honest-stub pattern `service-worker-diagnostics.ts`
  already used for status/logs; extended that provider with
  `listResources()`/`getResourceBody()` (new `apty-debug-agent:list-observed-resources`
  / `apty-debug-agent:get-resource-body` message types) instead of building
  a second messaging mechanism, and rewired
  `extension-network-inspector.ts`'s public API (`connectExtensionClient`,
  `inspectResource`, `listObservedResources`, `listServiceWorkerLogs`) to
  use it, keeping the pure matching/redaction/evidence logic
  (`matchResources`, MIME/redaction handling) unchanged. All chrome.debugger
  session/cleanup-listener code for this feature was removed — there is no
  persistent session with a stateless messaging transport.
- Re-verified the corrected design against the same real two-extension
  Chromium harness: connect → list resources → retrieve the actual
  `segments.json` body (real content, not fabricated) → generic fragment
  match (`"segment"`) also resolves it → honest `not_observed` for a
  resource never requested → real Service Worker logs retrieved. All
  passed.
- Also fixed: Groq's model list included `mixtral-8x7b-32768`, which Groq
  has decommissioned — replaced with the current `openai/gpt-oss-20b` /
  `openai/gpt-oss-120b`, added `get_extension_service_worker_logs` (task
  item: Service Worker log capability), surfaced sanitized real connection-test
  errors instead of a generic "Connection failed" (`describeConnectionTestError`
  in `browser-ext/src/lib/ai-provider.ts`), renamed the manifest's
  `open-aipex` command to `open-apty-agent` and fixed remaining user-visible
  "AIPex" text in the MCP bridge panel.

### Apty Client extension Service Worker network inspection (V1)

**Added**
- Resource-agnostic Apty Client Service Worker Network inspection — the
  first end-to-end proof that the agent can retrieve real Apty Client
  runtime data from the browser
  (`packages/browser-runtime/src/apty/extension-network-inspector.ts`).
  Given an Apty Client Chrome extension ID, resolves its active Service
  Worker debugger target (`chrome.debugger.getTargets()` filtered to
  `type: "service_worker"` under that extension's origin), attaches via
  `chrome.debugger`'s `{ targetId }` debuggee (not `{ tabId }` —
  `cdp-commander.ts`/`debugger-manager.ts` are tab-only, so this module
  talks to `chrome.debugger` directly for the small set of target-scoped
  attach/sendCommand/detach operations it needs), enables `Network`, and
  accumulates requests per-conversation (bounded at
  `MAX_CAPTURED_RESOURCES = 1000`, oldest evicted first) exactly like
  `network-capture-session.ts` does for tabs.
  - No resource name is ever hardcoded. `matchResources()` ranks an exact
    filename match over a path/URL suffix match over a substring
    fragment match, most-recent-first on ties — the model decides *what*
    it's looking for (`segments.json`, `app.json`, `flow.json`, a natural-
    language description it turns into a query), the browser runtime
    deterministically decides *which observed request* matches.
  - `inspectResource()` retrieves the actual body via
    `Network.getResponseBody`, decodes base64/UTF-8 only for textual
    MIME types (binary bodies are reported, never decoded/dumped),
    redacts it with the existing `redactSensitiveText()`, and records it
    as `DiagnosticEvidence` (`source: "service-worker"`, `type:
    "network-response"`, `scope: "shared"`) — the full redacted body
    lives in evidence even when the tool's own response is a preview
    (capped at `MAX_INLINE_BODY_CHARS = 8000`).
  - Every failure mode is explicit, never fabricated: `not_connected`,
    `not_observed` (capture is not retroactive — traffic before
    connecting is invisible), `failed`, `http_error`, `pending`, and
    `body_unavailable` each return a structured, human-readable reason
    instead of inventing a response.
  - Forced cleanup mirrors `network-capture-session.ts`: lazily-registered
    `chrome.debugger.onDetach` / `chrome.management.onUninstalled` /
    `onDisabled` listeners tear down a conversation's session (listener +
    map entry) if the Service Worker detaches or the extension goes away
    outside an explicit `disconnect_apty_client` call.
  - 5 new tools (`packages/browser-runtime/src/tools/extension-network.ts`,
    registered in `tools/index.ts`: 54 → 59) and matching schemas added to
    `apps/mcp-bridge/src/tool-schemas.ts`: `connect_apty_client` (idempotent;
    falls back to the configured `clientExtensionId`, see `apty/config.ts`),
    `disconnect_apty_client`, `get_apty_client_connection_status`,
    `inspect_extension_network` (auto-connects if needed — the primary
    "Get segments.json" chat flow doesn't require a separate connect
    step), and `list_extension_network_resources` (answers "what
    resources did the Apty Client load?").
  - Options UI: a new "Apty Client Extension" panel
    (`apps/browser-extension/src/pages/options/apty-client-panel.tsx`,
    wired into the existing "connection" tab alongside the MCP bridge
    panel) lets the user configure the extension ID once via
    `setAptyIntegrationConfig` — the panel itself only persists the ID and
    validates it resolves to a real, enabled extension via
    `chrome.management.get` (callable from any extension page); the
    actual debugger attach/capture happens lazily in whichever context
    runs the chat tools, per `AptyIntegrationConfig`'s existing
    lazy-read-at-call-time pattern. Addresses
    `docs/development/PROJECT_PROGRESS.md`'s previously-open "Options UI panel for
    `AptyIntegrationConfig`" item.
- 36 new tests (`extension-network-inspector.test.ts`): extension ID
  validation, Service Worker target resolution (invalid id/extension not
  found/disabled/no matching target), connect/disconnect lifecycle
  (idempotent reconnect, switching extensions, attach failure, forced
  cleanup on external detach/uninstall), resource matching (exact/path/
  fragment, deterministic tie-breaking, no false positives), and
  `inspectResource` across every status (`ok` for two different resource
  names with no code change between them, `not_observed`, `failed`,
  `http_error`, `pending`, `body_unavailable`, redaction, binary bodies
  not decoded).

**Deliberately not done (out of scope for this milestone, per the
resource-agnostic-retrieval product brief)**: no fake
`window.__APTY_CLIENT__`-style contract, no RAG, no new evidence/
investigation architecture (reuses `evidence-store.ts`/`redact.ts`
as-is), no attempt at a mass AIPex→Apty internal-package rename (see
`docs/development/PROJECT_PROGRESS.md` item 10 — still judged not worth the churn/
regression risk this session; the user-facing product surface already
says "Apty Live Debugging" throughout, per `browser-chat-header.tsx`/
`debugging-welcome-screen.tsx` from earlier sessions).

### Investigation-aware network capture session

**Added**
- Investigation-aware network capture
  (`packages/browser-runtime/src/apty/network-capture-session.ts`):
  closes the P1.6 gap fresh, directly on `main` — a corrected
  reimplementation of what PR #11 ("Add investigation-aware network
  capture session") attempted, fixing both defects that review found (see
  "Reviewed" below). Per-conversation (`Map<conversationId,
  ActiveCapture>`) session: `startNetworkCapture(conversationId, tabId)`
  attaches the debugger and accumulates requests in the background
  without blocking; `stopNetworkCapture(conversationId, {onlyErrors?})`
  detaches and returns everything captured, recording failed/4xx/5xx
  requests as evidence tagged with the conversation's active
  investigation id as `correlationId`; `getNetworkCaptureStatus(conversationId)`
  checks progress without stopping. A 15s heartbeat re-calls
  `debuggerManager.safeAttachDebugger()` (a no-op beyond resetting its own
  30s idle-auto-detach timer on an already-attached tab) so a capture can
  outlive that window. All headers redacted via the existing
  `redactHeaders()`.
  - **Fix #1 (the leak PR #11 had)**: registers `chrome.tabs.onRemoved`/
    `chrome.debugger.onDetach` listeners once, lazily, at module load
    (mirroring `debugger-manager.ts`'s own one-time `initialize()`
    pattern) that call `forceCleanupForTab()` — clears the heartbeat
    interval, removes the `chrome.debugger.onEvent` listener, deletes the
    conversation's map entry, and records any already-captured
    failed/4xx/5xx requests as evidence before discarding state, all
    without attempting further CDP calls. Exported for tests as
    `__simulateForcedCleanupForTab`.
  - **Fix #2 (the unbounded map PR #11 had)**: added
    `MAX_CAPTURED_REQUESTS = 2000` (exported), oldest-evicted-first when
    exceeded, mirroring `evidence-store.ts`'s 500-per-conversation cap
    pattern. The session/status object now carries a `truncated: boolean`
    field so callers know when the cap was hit and the returned set is
    incomplete.
  - The 3 new tool wrappers (`packages/browser-runtime/src/tools/network-capture.ts`:
    `start_network_capture`, `stop_network_capture` with an `onlyErrors`
    param, `get_network_capture_status`) call `recordToolCall()`
    (`investigation-orchestrator.ts`) so network-capture calls count
    toward the orchestrator's tool-call budget/loop-detection ledger — PR
    #11 predated the orchestrator and didn't have this.
  - Registered in `tools/index.ts` (tool registry: 51 → 54 tools);
    schemas added to `apps/mcp-bridge/src/tool-schemas.ts` (also now 54,
    matching browser-runtime).
- 17 new tests: `network-capture-session.test.ts` (13 — including firing a
  simulated `chrome.tabs.onRemoved` mid-capture and asserting the
  heartbeat stops and the conversation can start a new capture
  afterward; firing a simulated `chrome.debugger.onDetach` and asserting
  already-captured failures are still recorded as evidence; and a
  cap-eviction test firing 2001 synthetic requests and asserting the
  oldest is evicted and `truncated` becomes `true`), plus
  `tools/network-capture.test.ts` (4).

**Note**
- This supersedes PR #11 (branch `claude/busy-fermat-xyu2po`), which
  remains open/unmerged and should not be merged — `main` now has a
  corrected implementation. See `DECISIONS.md` for why this was
  implemented fresh on `main` rather than by pushing fixes onto that
  branch.

Verified: `npm run preflight` (format, lint, typecheck, test) and
`npm run build` pass clean across the workspace; `mcp-bridge` builds and
typechecks clean separately. Test totals: `browser-runtime` 331 (was
314), workspace total 851 (was 834).

### Autonomous investigation orchestrator, MCP bridge tool-registry fix

**Added**
- P0 autonomous investigation orchestrator
  (`packages/browser-runtime/src/apty/investigation-orchestrator.ts`):
  closes the gap the previous session's own gap matrix flagged as
  NOT_IMPLEMENTED (P0.3) — `investigation-planner.ts` only produced a
  static advisory checklist the model was free to ignore, with nothing
  tracking which diagnostic tools had actually run or enforcing any
  budget/loop limit. `recordToolCall(conversationId, tool, args)` is a
  per-conversation tool-call ledger (200-entry cap), called as a side
  effect from every diagnostic tool, mirroring the existing
  `recordEvidence` pattern. `getBudgetStatus()` computes a 25-tool-call /
  15-minute-wall-clock budget plus duplicate-call (loop) detection (same
  tool+an order-independent argument signature called ≥3 times).
  `decideNextAction(session, evidence)` deterministically returns exactly
  one of `call_tool` (next unattempted plan-step tool), `verify` (a
  `"supported"` hypothesis awaiting verification), `analyze` (evidence/
  open hypotheses need reasoning, not more tools), or `stop` (reason:
  `confirmed` / `loop_detected` / `budget_exceeded` / `blocked` /
  `evidence_exhausted`) — guardrails always take precedence over plan
  progression. Exposed to the model via a new
  `get_next_investigation_action` tool (`tools/investigation.ts`;
  investigation tools now number 9, up from 8). Instrumented all 8
  existing diagnostic tools to call `recordToolCall`: `get_apty_page_logs`,
  `get_apty_widget_diagnostics`, `get_apty_client_diagnostics`,
  `get_apty_studio_diagnostics`, `get_apty_service_worker_diagnostics`
  (`tools/apty.ts`), `get_network_diagnostics`, `get_runtime_diagnostics`
  (`tools/devtools.ts`), and `analyze_element_selectors`
  (`tools/selector.ts`, which also gained a `context` parameter on its
  `execute` it previously lacked). This is a "recommend + guardrail"
  layer the model consults each turn, not a standalone execution engine —
  see `DECISIONS.md` for why, given this codebase's actual LLM-driven
  one-call-at-a-time tool execution via `@openai/agents`.
- 18 new/expanded tests: `investigation-orchestrator.test.ts` (16, new,
  covering ledger capping, order-independent loop signatures, every
  `decideNextAction` branch, and guardrail precedence), plus 2 new tests
  in `tools/investigation.test.ts` for `get_next_investigation_action`.

**Fixed**
- `apps/mcp-bridge/src/tool-schemas.ts` (the MCP bridge's static JSON-schema
  mirror, with zero dependency on the extension runtime) was missing 9
  tools that were already registered in
  `packages/browser-runtime/src/tools/index.ts`: all 8
  investigation-lifecycle tools (`start_investigation`,
  `get_investigation_plan`, `update_investigation`,
  `record_verification_attempt`, `stop_investigation`,
  `get_investigation_status`, `get_investigation_timeline`,
  `clear_investigation_evidence`) and `analyze_element_selectors` — MCP
  clients connecting through the bridge (Cursor, Claude Code, etc.) could
  not reach the investigation or selector-diagnostics layer at all. Added
  all 9 missing schemas plus `get_next_investigation_action` (10 total).
- A stale doc comment in `tools/index.ts` claiming "Total: 34 tools" when
  the actual registered count was 50 (51 with the new tool) — replaced
  with an itemized per-category breakdown and a note to recompute rather
  than trust the comment, since it had already gone stale once.

**Reviewed**
- PR #11 ("Add investigation-aware network capture session", the P1.6
  item from the master-prompt gap matrix): implementation is solid
  (correct per-conversation isolation, proper header redaction,
  substantive tests), but two real defects CI didn't catch — no
  `chrome.tabs.onRemoved`/`chrome.debugger.onDetach` cleanup, so a closed
  or detached tab mid-capture leaks a running heartbeat interval and
  permanently blocks that conversation from starting a new capture; and
  the in-memory captured-request map has no size cap, unlike the evidence
  store's 500-item ceiling. Posted a review requesting both fixes before
  merge — **not merged**; investigation-aware network capture remains
  unmerged/TODO on `main`, which still only has the old fixed-window
  `get_network_diagnostics`.

### Console/runtime event classification

**Added**
- Console/runtime event classification
  (`packages/browser-runtime/src/apty/log-classification.ts`):
  `classifyLogEntry()` buckets every entry `get_apty_page_logs`
  (`tools/apty.ts`) and `get_runtime_diagnostics` (`tools/devtools.ts`)
  return into `csp-violation` / `cors-error` / `unhandled-rejection` /
  `js-exception` / `network-resource-error` / `deprecation-warning` /
  `apty-error` / `console-error` / `console-warning` / `info`, using
  already-redacted text plus a structured hint where one exists (CDP
  `Log.entryAdded`'s own `entry.source` is now captured and passed
  through for `get_runtime_diagnostics`). Both tools now return a
  `categoryCounts` tally alongside the entry/event list.
  `summarizeLogCategories()` is the shared tally helper. Closes the
  "Console/runtime event classification" gap (P1.7) from the previous
  session's gap matrix.
- 14 new/expanded tests: `log-classification.test.ts` (12 cases, new,
  covering every category plus precedence rules — e.g. a `TypeError`
  message that happens to mention "Apty" still classifies as
  `js-exception`, not `apty-error`), plus one integration test each in
  `apty.test.ts` and `devtools.test.ts` confirming the new fields appear
  on real tool output.

**Reviewed**
- `docs/security/SECURITY_AUDIT.md` finding #10: classification is pure pattern-matching
  over already-redacted text/metadata — no new permission, no new data
  read, no redaction-ordering risk.

### Unified Apty component model, investigation planner, structured hypotheses, verification guard, debugger-manager fix

**Added**
- Corrected the Apty product model the investigation engine reasons about:
  `AptyComponentKind` (`packages/browser-runtime/src/apty/investigation-session.ts`)
  is now `"apty-client-widget-player" | "apty-studio"` — Apty ships two
  extensions, not four separate "Client"/"Widget"/"Studio"/"Service
  Worker" components. `component-health.ts` (browser-ext) now renders
  exactly two grouped rows with per-probe drill-down instead of four.
- Deterministic investigation planner (`apty/investigation-planner.ts`):
  `planInvestigation(userProblem)` matches known problem patterns
  (tooltip not showing, Studio can't select an element, works in Studio
  but not production, workflow not triggering, widget not loading) to an
  ordered checklist with suggested tools per step, falling back to a
  generic plan otherwise. `start_investigation` generates and stores it;
  new `get_investigation_plan` tool surfaces it;
  `update_investigation`'s `completedPlanStepId`/`skippedPlanStepId`
  track progress. New `PlanChecklist` UI component renders it as a
  fourth tab in the investigation summary bar.
- Structured hypotheses: `Hypothesis { id, statement, status, confidence,
  supportingEvidenceIds, contradictingEvidenceIds, createdAt, updatedAt }`
  replaces bare strings. `update_investigation`'s new `updateHypothesis`
  field moves one through open→testing→supported/rejected/confirmed/
  inconclusive, citing evidence ids. `DiagnosisCard` renders each with a
  status badge.
- Real verification loop: `record_verification_attempt` accepts an
  optional `hypothesisId` and auto-updates that hypothesis's status.
  `updateInvestigation()` now **enforces** — server-side, not just via
  prompt instruction — that `confidence: "confirmed"` is downgraded to
  `"likely"` unless a confirmed verification attempt already exists;
  `update_investigation` surfaces the downgrade as a `warning`.
- System prompt rewritten: a new "APTY PRODUCT ARCHITECTURE" section
  states the two-extension model up front; the debugging loop now walks
  through planning, structured hypothesis tracking, and
  verification-before-confirming explicitly (13 steps, up from 12).
- 34 new/expanded tests across `investigation-planner.test.ts` (8, new),
  `investigation-session.test.ts` (expanded for the new model/guard),
  `tools/investigation.test.ts` (expanded), `component-health.test.ts`/
  `component-health-panel.test.tsx`/`diagnosis-card.test.tsx` (expanded
  for the grouped model and structured hypotheses).

**Fixed**
- `debugger-manager.ts`'s `safeAttachDebugger()` used to delete any
  `<iframe src="chrome-extension://...">` (any extension's, not scoped to
  this one, including inside Shadow DOM) from the live page before every
  CDP attach — inherited unchanged from the original AIPex import,
  undocumented, untested, and with no evidence it was ever required.
  Removed entirely; 5 new regression tests
  (`automation/debugger-manager.test.ts`) confirm attach/detach never
  touch the page. See `docs/security/SECURITY_AUDIT.md` finding #8.

### Investigation session lifecycle + investigation-first side panel redesign

**Added**
- `InvestigationSession` lifecycle (`packages/browser-runtime/src/apty/investigation-session.ts`):
  `{ id, conversationId, tabId, startedAt, updatedAt, status, userProblem,
  suspectedComponents, hypotheses, verificationAttempts, diagnosis?,
  confidence? }`, keyed per-conversation like the existing evidence store.
  Five new tools (`packages/browser-runtime/src/tools/investigation.ts`):
  `start_investigation`, `update_investigation`,
  `record_verification_attempt`, `stop_investigation`,
  `get_investigation_status`. The system prompt's debugging loop now
  instructs the model to call these at each step.
- A full side-panel UI redesign (`apps/browser-extension/src/components/investigation/`,
  new directory) turning the generic AIPex chat UI into an
  investigation-first Apty debugging console: a live-investigation banner
  + browser context bar in the header (real Stop action with a confirm
  dialog), a collapsible Timeline/Components/Diagnosis summary bar above
  the input, an Apty-specific empty state, and a dedicated selector-
  analysis visual (recommended selector, ranked candidates, iframe/Shadow-
  DOM boundary note, copy-selector button) replacing the raw JSON dump for
  `analyze_element_selectors`. All of it reads real evidence/investigation
  state directly from `@apty/browser-runtime` (same JS realm as
  tool execution — see `DECISIONS.md`); nothing is fabricated.
- Friendly, emoji-prefixed activity labels for every Apty/investigation/
  selector tool, added to the existing i18n `tools.*` translation table
  (`en.json`/`zh.json`) rather than a new mapping layer. The default tool
  display now also shows the raw tool name in its expanded technical
  details.
- 30 new tests: `investigation-session.test.ts` (15), new lifecycle-tool
  coverage in `tools/investigation.test.ts` (6), `component-health.test.ts`
  (9), `peekConversationTabBinding` coverage in
  `conversation-tab-binding.test.ts` (4), plus RTL tests for
  `ComponentHealthPanel` and `DiagnosisCard`.

**Fixed**
- `BrowserChatHeader` accepted a `title` prop but never rendered it — the
  header showed no product name at all. Now renders it (default: "Apty
  Live Debugging").
- `apps/browser-extension/vitest.config.ts` was missing the
  `@apty/ui/*` → source alias that `vite.config.ts` (the
  real build) already had, so tests couldn't resolve deep subpaths like
  `/lib/utils` or `/components/ui/*` that aren't in `aipex-react`'s
  `package.json` exports map but do resolve at build time via that alias.

### Evidence correlation, investigation timeline, selector diagnostics

**Added**
- Deterministic evidence correlation: `DiagnosticEvidence` (`packages/browser-runtime/src/apty/types.ts`)
  extended with `evidenceId`/`conversationId`/`tabId`/`frameId`/`url`/
  `requestId`/`correlationId`/`scope` and, for the first time, actually
  constructed — a new bounded per-conversation `evidence-store.ts` records
  warn/error-level findings as a side effect of every existing diagnostic
  tool call (`apty.ts`'s 5 tools, `devtools.ts`'s 2 tools). A new
  `evidence-correlation.ts` groups evidence into clusters (exact match on
  request/correlation id, or same-tab/shared-scope within a time window)
  and flags clusters spanning a network failure + a console/runtime error
  as `likelySameIncident`. Two new tools
  (`packages/browser-runtime/src/tools/investigation.ts`):
  `get_investigation_timeline` and `clear_investigation_evidence`.
- Selector diagnostics: `packages/browser-runtime/src/automation/selector-analysis.ts`
  (pure, unit-tested ranking engine — `looksDynamic()`,
  `generateSelectorCandidates()`, `rankSelectorCandidates()`,
  `formatSelectorReport()`) and a new `analyze_element_selectors` tool
  (`packages/browser-runtime/src/tools/selector.ts`) that resolves a
  snapshot element live via CDP, generates ranked candidate selectors
  (data-apty-* attributes, stable id, aria, semantic attributes, stable
  classes, text, structural path), and live-tests every candidate's actual
  match count against the page.
- A gap matrix in `docs/development/PROJECT_PROGRESS.md` auditing the repo against the full
  product specification (evidence correlation, investigation sessions,
  selector diagnostics, UI redesign, security hardening, tool cleanup),
  identifying what's done, partial, or not started with priorities.
- 58 new tests: `evidence-correlation.test.ts` (17), `evidence-store.test.ts`
  (8), `selector-analysis.test.ts` (29), `investigation.test.ts` (3),
  plus evidence-recording coverage added to `apty.test.ts` (1) and a new
  `devtools.test.ts` (2).

**Fixed**
- `docs/security/SECURITY_AUDIT.md` finding 1b (no multi-session/multi-tab diagnostic
  isolation) updated from Open to Fixed, reflecting the prior session's
  isolation work — the finding's own status had not been updated when
  that work shipped.

**Not done this session** (see `docs/development/PROJECT_PROGRESS.md`'s gap matrix and Next
Steps): an explicit `InvestigationSession` lifecycle object (hypotheses,
verification attempts, final diagnosis+confidence) on top of the new
evidence store; the dedicated debugging-console UI (investigation state
banner, evidence panel, timeline, diagnosis card) — the side panel is
still a generic chat UI; network diagnostics start/stop capture session
UX; console/runtime event classification; self-healing/stale-UID
recovery; friendly tool-call-name UX; `host-access-config.json`/
console-bridge domain scoping (blocked on Apty's target domain list).

### Multi-session/multi-chat isolation

**Added**
- Per-conversation browser-tab binding: `ChatOptions.runContext`
  (`packages/agent-core`) is forwarded by `AIPex.chat()` to `@openai/agents`'
  `run()` as its `context` option, reaching every tool's
  `execute(input, context)` as `context.context`. Diagnostic tools
  (`apty.ts`'s 5 tools, `devtools.ts`'s 2 tools) resolve their target tab
  via a new `resolveDiagnosticTab()` (`packages/browser-runtime/src/tools/tab-utils.ts`)
  that prefers this bound tab over the previous unconditional
  `getActiveTab()` call, so evidence stays scoped to the tab a
  conversation is actually about even if the user's focus moves
  elsewhere. The binding itself is a `Map<sessionId, tabId>`
  (`apps/browser-extension/src/services/conversation-tab-binding.ts`), wired into
  the chat hook via a new `ChatConfig.getRunContext` callback so
  `aipex-react` stays runtime-agnostic.
- `ConversationData.agentSessionId` (`packages/browser-runtime`'s
  conversation storage) reconciles the two previously-unlinked
  conversation id spaces (the UI-level `ConversationData.id` and the
  `core.Session.id` that holds the actual LLM message history), and a new
  `useChat().bindSession()` / `ChatContextValue.bindSession` lets restoring
  a past conversation from history rebind the live agent session to match.
- Tests: `aipex.test.ts` (`runContext` → `run()` passthrough),
  `tab-utils.test.ts` + `apty.test.ts` (bound-tab resolution, including an
  end-to-end `.invoke()` call), `conversation-storage.test.ts`
  (`agentSessionId` persistence), `use-chat.test.ts` (`getRunContext` +
  `bindSession`), `conversation-tab-binding.test.ts` (the binding map,
  including a two-concurrent-sessions case).

**Fixed**
- A real cross-conversation contamination bug: restoring a past
  conversation from the history dropdown
  (`apps/browser-extension/src/lib/browser-chat-header.tsx`'s
  `handleConversationSelect`) updated the UI's message list but never
  rebound the active agent session, so the next message sent after
  restoring an old conversation could silently continue a *different*
  conversation's actual agent memory. Now rebinds via `bindSession()`
  using the newly-persisted `agentSessionId`.

See `docs/development/PROJECT_PROGRESS.md`'s "Multi-Session Isolation — Implementation
Notes" and `ARCHITECTURE.md`'s "Conversation/tab binding" section for the
full writeup, including what's still a follow-up (best-effort first-turn
binding, no concurrent multi-pane UI within one window,
`InterventionManager`'s conversation mode not yet per-conversation).

### Engineering documentation package

**Added**
- A 12-page engineering documentation package published to Apty's
  Confluence space, rooted at
  ["Apty Live Browser Debugging Agent"](https://apty.atlassian.net/wiki/spaces/~712020ef582a34887949aa80daf20d290f4d9e/pages/1467679209)
  (page ID `1467679209`), grounded in this repository at commit `14693a9`.
  Covers product overview, architecture, the agent's debugging loop and
  evidence model, all four Apty integration points, Service Worker
  diagnostics (Option A vs B), chat/session architecture and its known
  gap, a full implementation inventory, a consolidated Apty engineering
  requirements ask, open questions for Apty engineering, security
  architecture, limitations with recommended sequencing, and an
  engineering handoff summary. Full page index in `docs/development/PROJECT_PROGRESS.md`'s
  "Confluence Documentation" section. This was a documentation-only task —
  no application code was changed to produce it.

**Fixed**
- Corrected a pre-existing inaccuracy in `docs/development/PROJECT_PROGRESS.md` and
  `ARCHITECTURE.md`: the tool-registry count was documented as 47 but is
  actually 41, verified directly against `allBrowserTools` in
  `packages/browser-runtime/src/tools/index.ts`. Also corrected a claim
  that bookmark/history tools are registered — their source files exist
  from the AIPex baseline but are not included in `allBrowserTools`.

### Apty Service-Worker diagnostics hardening

**Added**
- `docs/integrations/apty/apty-widget-service-worker.reference.ts` — a
  complete, adaptable reference implementation for the Apty Widget team's
  service-worker side of the Service Worker diagnostics integration: safe
  circular-safe log serialization, a bounded (1000-entry) buffer
  debounce-persisted to `chrome.storage.local` (survives MV3
  service-worker restarts), and a sender-validated `onMessageExternal`
  handler. Not part of this extension's build — hand-off documentation
  only, see `docs/integrations/apty/README.md`.
- 16 new tests for `service-worker-diagnostics.ts` covering both the
  extension-messaging and HTTP-endpoint paths: success, timeout,
  `chrome.runtime.lastError`, malformed response, oversized response,
  redaction, and endpoint-preference-over-messaging.

**Fixed**
- `service-worker-diagnostics.ts` now validates every external response
  against a Zod schema before use (previously an unchecked `as` cast) and
  redacts log messages before returning them (previously not redacted at
  all, unlike the Widget/Client providers) — see `docs/security/SECURITY_AUDIT.md`
  finding #4a.
- `get_apty_service_worker_diagnostics` now tags its result
  `scope: "shared-global"` with an explanatory note, so the agent doesn't
  falsely attribute a service-worker log (shared across every tab) to
  whichever tab is currently being investigated.

**Investigated, not implemented** (explicitly redirected mid-investigation
to the narrower Service Worker task above): full multi-session/multi-tab
diagnostic isolation. See `docs/development/PROJECT_PROGRESS.md`'s "Multi-Session Isolation
— Research Notes" and `docs/security/SECURITY_AUDIT.md` finding #1b for what was found —
in short, every diagnostic tool operates on whichever tab is currently
active rather than a conversation-bound tab, and the fix is to thread a
`context` object through `@openai/agents`' existing (currently unused)
`RunContext<Context>` mechanism.

**Tests**: 656 passing (was 640; +16 for `service-worker-diagnostics.ts`).

### Apty diagnostics infrastructure

**Added**
- Evidence model and four Apty diagnostic provider interfaces
  (`packages/browser-runtime/src/apty/`): `AptyWidgetDiagnosticsProvider`,
  `AptyClientDiagnosticsProvider`, `AptyStudioDiagnosticsProvider`,
  `AptyServiceWorkerDiagnosticsProvider`, each with a `NotConfigured*`
  fallback — no fabricated Apty data.
- Sensitive-data redaction utility (`apty/redact.ts`, unit-tested) — strips
  `Authorization`/`Cookie`/`X-Api-Key` headers and inline
  `token=`/`password=`/`Bearer ...` patterns before data reaches the model.
- Two DevTools/CDP tools (`packages/browser-runtime/src/tools/devtools.ts`):
  `get_network_diagnostics` (correlated request/response/failure data) and
  `get_runtime_diagnostics` (browser-level log entries and uncaught
  exceptions) — both reuse the existing `debuggerManager`/`CdpCommander`.
- Three new Apty tools (`tools/apty.ts`): `get_apty_widget_diagnostics`,
  `get_apty_client_diagnostics`, `get_apty_studio_diagnostics`,
  `get_apty_service_worker_diagnostics` (4, plus the pre-existing
  `get_apty_page_logs`, renamed from `get_apty_debug_logs`).
- `apps/browser-extension/.env.example` with Apty integration config
  placeholders (Studio/Widget/Client/Service-Worker extension IDs,
  service-worker diagnostic endpoint) — wired through `background.ts` →
  `chrome.storage.local` → `apty/config.ts`.
- `docs/development/PROJECT_PROGRESS.md`, `ARCHITECTURE.md`, `DECISIONS.md` (new),
  `docs/security/SECURITY_AUDIT.md` and this `CHANGELOG.md` rewritten/updated to reflect
  actual implemented state.

**Changed**
- System prompt (`packages/ui/src/components/chatbot/constants.ts`)
  rewritten from a generic "AIPex browser assistant" persona (tab/bookmark/
  history/shopping-style examples) to the Apty Live Browser Debugging Agent
  persona: the debugging loop, evidence-first CONFIRMED/LIKELY/POSSIBLE/
  UNKNOWN diagnosis format, explicit tool-boundary honesty, and an explicit
  prompt-injection defense instruction. Also fixed a latent type bug (was
  `string[]` assigned to a `string`-typed field; now a real joined string).
- Agent name: `"AIPex Browser Assistant"` → `"Apty Live Browser Debugging
  Agent"` (`browser-agent-config.ts`).
- `get_apty_debug_logs` renamed to `get_apty_page_logs`; now redacts log
  entries before returning them (previously did not).
- `apps/mcp-bridge/src/tool-schemas.ts` updated to match the renamed/new tools.

**Tests**: 640 passing across all 5 packages (was 623; +7 for `redact.ts`,
+10 net from the tool-count increase not requiring new tests of their own
since they're thin Chrome-API wrappers — see `docs/development/PROJECT_PROGRESS.md`'s "Not
Implemented" test section for why).

### Earlier work

**Removed** (AIPex product features with no Apty relevance):
- Proxy/login auth mode routing through `claudechrome.com`
- Conversation sharing, user-manual replay-from-website, recording/
  screenshot upload to AIPex's backend, version checking against AIPex's
  release feed
- Voice input (ElevenLabs STT + VAD) and its `three.js` particle
  visualization — shrank the sidepanel bundle 724KB → 190KB
- AIPex's marketing/community UI (Discord/Twitter/WeChat links, buy-token
  prompts), non-English READMEs, AIPex's own release automation
  (`bump`/`release` GitHub workflows)

**Changed**:
- Rebranded manifest name/description, page titles, chat header default
  title, README as "Apty Agent"
- `externally_connectable` locked from `{"matches":
  ["http://localhost:*/*"]}` to `{"ids": []}` — see `docs/security/SECURITY_AUDIT.md`
  finding #1

**Added**:
- `apps/browser-extension/src/entrypoints/content/console-bridge.ts` — MAIN-world content
  script buffering console output/errors since page load
- Initial `get_apty_debug_logs` and `get_apty_widget_snapshot` tools (the
  latter later replaced by `get_apty_widget_diagnostics`, see above)

### Initial import

- Cloned from [AIPexStudio/AIPex](https://github.com/AIPexStudio/AIPex)
  (MIT licensed) as the starting point.
