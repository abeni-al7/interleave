---
name: Interleave
description: A run of overlapping transactions printed as a page of a signal box's train register, one line per event and a column per transaction, with blue for locks and red for wrong data or a read that never was.
colors:
  shell: "#14342b"
  shell-2: "#24493e"
  shell-tint: "#e1e8e4"
  on-shell: "#f2f5f2"
  on-shell-2: "#b4c6be"
  blue: "#1c4e8c"
  blue-mid: "#6f8fb8"
  red: "#b3231b"
  ground: "#eef0ed"
  sheet: "#fdfefd"
  sheet-2: "#f2f5f2"
  rule: "#c1cac4"
  rule-2: "#dfe5e0"
  ink: "#1a2320"
  ink-2: "#44524c"
  ink-3: "#596861"
typography:
  display:
    fontFamily: "'Albert Sans', system-ui, sans-serif"
    fontSize: "clamp(1.5rem, 1.1rem + 1vw, 2.125rem)"
    fontWeight: 700
    lineHeight: 1.15
  wordmark:
    fontFamily: "'Albert Sans', system-ui, sans-serif"
    fontSize: "1.375rem"
    fontWeight: 700
    lineHeight: 1.5
  headline:
    fontFamily: "'Albert Sans', system-ui, sans-serif"
    fontSize: "1.1875rem"
    fontWeight: 700
    lineHeight: 1.3
  subhead:
    fontFamily: "'Albert Sans', system-ui, sans-serif"
    fontSize: "1.0625rem"
    fontWeight: 700
    lineHeight: 1.5
  title:
    fontFamily: "'Albert Sans', system-ui, sans-serif"
    fontSize: "1rem"
    fontWeight: 700
    lineHeight: 1.5
  body:
    fontFamily: "'Albert Sans', system-ui, sans-serif"
    fontSize: "1rem"
    fontWeight: 400
    lineHeight: 1.5
  body-sm:
    fontFamily: "'Albert Sans', system-ui, sans-serif"
    fontSize: "0.9375rem"
    fontWeight: 400
    lineHeight: 1.5
  button:
    fontFamily: "'Albert Sans', system-ui, sans-serif"
    fontSize: "0.9375rem"
    fontWeight: 700
    lineHeight: 1
  label:
    fontFamily: "'Albert Sans', system-ui, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 400
    lineHeight: 1.5
  column-head:
    fontFamily: "'Albert Sans', system-ui, sans-serif"
    fontSize: "0.9375rem"
    fontWeight: 700
    lineHeight: 1.5
  data:
    fontFamily: "'JetBrains Mono', ui-monospace, monospace"
    fontSize: "0.8125rem"
    fontWeight: 400
    lineHeight: 1.6
  data-strong:
    fontFamily: "'JetBrains Mono', ui-monospace, monospace"
    fontSize: "0.8125rem"
    fontWeight: 600
    lineHeight: 1.6
  data-small:
    fontFamily: "'JetBrains Mono', ui-monospace, monospace"
    fontSize: "0.75rem"
    fontWeight: 400
    fontFeature: "tnum"
  citation:
    fontFamily: "'JetBrains Mono', ui-monospace, monospace"
    fontSize: "0.875rem"
    fontWeight: 600
rounded:
  none: "0"
spacing:
  s-1: "4px"
  s-2: "8px"
  s-3: "12px"
  s-4: "16px"
  s-5: "24px"
  s-6: "32px"
components:
  header-band:
    backgroundColor: "{colors.shell}"
    textColor: "{colors.on-shell}"
    padding: "8px 24px"
    height: "60px"
  button-bar:
    backgroundColor: "{colors.shell}"
    textColor: "{colors.on-shell}"
    typography: "{typography.button}"
    rounded: "{rounded.none}"
    padding: "0 16px"
    height: "44px"
  button-bar-hover:
    backgroundColor: "{colors.shell-2}"
  button-ink:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.sheet}"
    typography: "{typography.button}"
    rounded: "{rounded.none}"
    padding: "0 16px"
    height: "44px"
  button-ink-hover:
    backgroundColor: "{colors.shell-2}"
  button-outline:
    backgroundColor: "{colors.sheet}"
    textColor: "{colors.ink}"
    typography: "{typography.button}"
    rounded: "{rounded.none}"
    padding: "0 16px"
    height: "44px"
  button-outline-hover:
    backgroundColor: "{colors.shell-tint}"
  line-button:
    backgroundColor: "{colors.sheet}"
    textColor: "{colors.ink}"
    typography: "{typography.data-small}"
    rounded: "{rounded.none}"
    padding: "0 8px"
    height: "26px"
  menu:
    backgroundColor: "{colors.sheet}"
    textColor: "{colors.ink}"
    rounded: "{rounded.none}"
    padding: "4px 0"
    width: "380px"
  menu-item-hover:
    backgroundColor: "{colors.shell-tint}"
    textColor: "{colors.ink}"
    padding: "12px 16px"
  input-code:
    backgroundColor: "{colors.sheet}"
    textColor: "{colors.ink}"
    typography: "{typography.data}"
    rounded: "{rounded.none}"
    padding: "12px"
  input-text:
    backgroundColor: "{colors.sheet}"
    textColor: "{colors.ink}"
    typography: "{typography.body}"
    rounded: "{rounded.none}"
    padding: "0 12px"
    height: "44px"
  panel:
    backgroundColor: "{colors.sheet}"
    textColor: "{colors.ink}"
    rounded: "{rounded.none}"
    padding: "16px 24px 24px"
  panel-title:
    backgroundColor: "{colors.sheet-2}"
    textColor: "{colors.ink}"
    typography: "{typography.headline}"
    padding: "12px 24px"
  tab:
    backgroundColor: "{colors.sheet-2}"
    textColor: "{colors.ink-2}"
    typography: "{typography.title}"
    height: "44px"
  tab-selected:
    backgroundColor: "{colors.sheet}"
    textColor: "{colors.ink}"
  summary-band:
    backgroundColor: "{colors.sheet}"
    textColor: "{colors.ink}"
    rounded: "{rounded.none}"
    padding: "24px"
  level-row:
    backgroundColor: "{colors.sheet}"
    textColor: "{colors.ink}"
    padding: "8px 12px"
    height: "60px"
  level-row-selected:
    backgroundColor: "{colors.shell-tint}"
  ending:
    backgroundColor: "{colors.sheet}"
    textColor: "{colors.ink-2}"
    typography: "{typography.body-sm}"
    rounded: "{rounded.none}"
    padding: "4px 12px"
    height: "44px"
  ending-selected:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.sheet}"
  register-row:
    backgroundColor: "{colors.sheet}"
    textColor: "{colors.ink}"
    typography: "{typography.body-sm}"
    padding: "8px 12px"
  register-row-lit:
    backgroundColor: "{colors.shell-tint}"
  lock-held:
    backgroundColor: "{colors.blue}"
    rounded: "{rounded.none}"
    width: "8px"
  lock-waits:
    backgroundColor: "{colors.sheet}"
    rounded: "{rounded.none}"
    width: "7px"
  end-box:
    backgroundColor: "{colors.sheet}"
    textColor: "{colors.ink}"
    rounded: "{rounded.none}"
    padding: "12px"
  code-block:
    backgroundColor: "{colors.sheet-2}"
    textColor: "{colors.ink}"
    typography: "{typography.data}"
    rounded: "{rounded.none}"
    padding: "12px"
---

# Design System: Interleave

## Overview

**Creative North Star: "The Train Register"**

On a single line of track only the train carrying the token may enter, and the signaller writes every movement in the train register, one line per event with a column for each direction. Interleave prints a run of two or three transactions as a page of that register. Time runs down the page. Each transaction has its own column, a held lock is a blue bar down that column until the commit hands it back, and the last column gives the data as committed.

The world is the signal box: a bottle-green painted band across the top, cool register paper, near-white sheets in 1px rules, and ink. Words are Albert Sans; SQL, values and line numbers are JetBrains Mono. The page is dense and recomputes as the engineer types. It refuses the usual drawing for this problem, a sequence diagram with arrows: order is told by line number, and a line that depends on another names it.

Colour is kept for what the lever colours mean. Blue is the lock lever: a held lock, a wait, and in a lighter blue the share of orders Postgres refuses. Red is the danger lever: data that is wrong, or a read that never was. Each of these also says its word.

**Key Characteristics:**
- Bottle-green header band; cool grey-green ground; near-white sheet panels with 1px rules; square corners everywhere.
- The register: numbered lines, a ruled column per transaction, a last column of committed data.
- Lock bars that run unbroken from line to line: solid blue for held, hatched blue for waiting.
- The three isolation levels as three rows, each with one bar split by share of orders.
- The chosen ending filled with ink while the other endings stay outlined.
- Two faces with fixed roles: Albert Sans for words, JetBrains Mono for SQL, values and line numbers.
- No shadows, no decorative gradients, no rounded corners.

## Colors

Ink on cool register paper under a bottle-green band, with two lever colours that carry meaning.

### Primary
- **Bottle Green** (shell): the header band, the browser theme colour, the favicon ground, and the global 2px focus outline.
- **Bottle Green, Lit** (shell-2): hover fill of bar buttons and ink buttons.
- **Green Tint** (shell-tint): the selected level, a lit register line, text selection, and the hover fill of Examples menu items and outline buttons.
- **Band Lettering** (on-shell): the wordmark and its glyph, bar-button text, and the focus outline on the band.
- **Band Lettering, Dim** (on-shell-2): the tagline and the 1px outline of bar buttons.

### Secondary (lock lever)
- **Lock Blue** (blue): the solid bar of a held lock and the hatched bar of a wait, in the register and in its key.
- **Lock Blue, Pale** (blue-mid): the refused share of a level's bar.

### Tertiary (danger lever)
- **Danger Red** (red): the wrong share of a level's bar, solid; the impossible-read share, in red stripes; the verdict word on an unselected bad ending; the note under a read that missed a change; and the 2px frame and label of a bad ending's result box.

### Neutral
- **Ground** (ground): page background and scrollbar track.
- **Sheet** (sheet): every panel, input, the Examples menu, line buttons, the selected tab, the correct share of a level's bar, the gaps in a wait's hatching, and text on ink fills.
- **Sheet, Shaded** (sheet-2): panel title strips, the unselected tab, rewritten statements, and the problems and error boxes.
- **Rule** (rule): panel borders, title-strip rules, the register's column rules, plain result boxes, the border of rewritten statements, tab dividers.
- **Faint Rule** (rule-2): separators between levels, register lines and repairs.
- **Ink** (ink): body text, ink buttons, the selected ending, the 2px summary frame, the rule under the register's heads, the outline of a level's bar and of a lit line, outline buttons, the menu, problems and error frames, input focus borders and rings, the selected tab's top rule, the checkbox accent.
- **Ink, Second** (ink-2): hints, the footer, level descriptions, what a statement returned, data column names, the lock key, result labels, the reason under a repair, unselected endings and tabs.
- **Ink, Third** (ink-3): register line numbers, placeholder text, and the 1px border of inputs, endings and line buttons.

### Named Rules
**The Danger Lever Rule.** Red means wrong data or a read that could not happen one at a time. A refused order is not wrong, so it is pale blue in the bar and bold ink in the register. Problems reading the scenario and errors are ink too, told by their words.

**The Lock Lever Rule.** In the register, blue is only a held lock or a wait. Buttons, links, focus and selection are never blue.

**The Word Beside It Rule.** No colour tells a state alone. Every level's bar has its counts in words, every ending starts with its verdict, and the lock bars have a key that names the ones present.

## Typography

**Body Font:** Albert Sans (with system-ui, sans-serif), weights 400 and 700 loaded.
**Label/Mono Font:** JetBrains Mono (with ui-monospace, monospace), weights 400 and 600 loaded.

**Character:** A clean, open sans for what Interleave says, and a plain code face for what the engineer wrote and what the database holds. Mono sits a step below the text around it. SQL is set with ligatures off, so `>=` stays two characters.

### Hierarchy
- **Display** (700, clamp(1.5rem, 1.1rem + 1vw, 2.125rem), 1.15, balanced): the summary sentence only.
- **Wordmark** (700, 1.375rem): "Interleave" beside its glyph; the empty-state and problems headings use the same size.
- **Headline** (700, 1.1875rem, 1.3): panel titles.
- **Subhead** (700, 1.0625rem): the title of each repair, and "Does not help".
- **Title** (700, 1rem): level names, field labels, tabs, menu items, transaction names in the narrow register.
- **Body** (400, 1rem, 1.5): running text; the summary line capped at 68ch, repairs at 75ch, the register's opening line at 80ch, the footer at 90ch.
- **Body Small** (400, 0.9375rem): register words, level counts, endings (1.3 line height), hints, notes, problems, result labels, footer.
- **Button** (700, 0.9375rem, 1): bar, ink and outline buttons.
- **Label** (400, 0.875rem): level descriptions, the lock key, the Examples menu stories, data labels in the narrow register.
- **Column Head** (700, 0.9375rem): the register's heads, sentence case.
- **Data** (mono 400, 0.8125rem, 1.6 in the editor, data rows and rewritten statements): SQL, rows of data, line numbers, the shared link.
- **Data Strong** (mono 600, 0.8125rem, underlined): a row of committed data that this line changed.
- **Data Small** (mono 400, 0.75rem): line buttons.
- **Citation** (mono 600, 0.875rem, underlined): a line cited in an Explain answer (L3).

### Named Rules
**The Two Voices Rule.** What the engineer wrote and what the table holds are JetBrains Mono. What Interleave says about them is Albert Sans, even on the next line of the same cell.

**The Loaded Weights Rule.** Albert Sans is loaded at 400 and 700, JetBrains Mono at 400 and 600. Rank inside mono is 400 against 600.

## Layout

A sticky header band (8px by 24px padding, 24px gaps, 60px tall) holds the wordmark, the tagline and three outlined actions on the right: Examples (with a menu), Share and Explain, each with a 16px stroke icon. Below it the work area is a 5 to 7 grid capped at 1600px with 24px gutters and padding. Left: the Scenario panel with its textarea, hint and problems by line, then the example story, then the Share and Explain tabs. Right: the summary, the three levels, the register, then the repairs. Panels in a column stack 24px apart. From 1101px of window width the left column is sticky under the band and scrolls on its own, so the statements stay beside the register.

A level row has three parts: name and description (up to 17rem), the bar (what is left), and the counts (up to 11rem), 16px apart.

The register answers to its own width, not the window's. Above 560px it is a table: the line number (2.5rem), one equal column per transaction with a 26px left gutter for lock bars, and the committed data (24%). At 560px and below the heads go and each line stacks in one column: the number (1.75rem), one 20px lock gutter per transaction, then the transaction's name, its statement and any committed data. A line above names the lock gutters from left to right.

At 1100px and below the work area becomes one column with the reading first (summary, levels, register, repairs), then the scenario, the example story and the tabs, and the textarea is at most 320px tall. At 760px and below the header wraps with the three actions sharing one row, the tagline goes, page padding drops to 12px, panel gaps and sides to 16px, and each level stacks its name, bar and counts.

Spacing steps are 4, 8, 12, 16, 24 and 32px (s-1 to s-6). Panel bodies use 16px top and 24px sides and bottom; title strips 12px by 24px; register cells 8px by 12px; repairs 16px above and below; the empty state 32px.

### Named Rules
**The One Column Each Rule.** A transaction keeps its column for the whole page, and a lock bar stays in its transaction's gutter at every width. When the columns fold, the gutters do not.

**The Reading First Rule.** In one column the summary, levels, register and repairs come before the scenario that made them.

## Elevation & Depth

Flat. Depth is told by material and rule: grey-green ground, near-white sheet, shaded sheet for title strips and rewritten statements, and the 2px ink frame of the summary. The single box-shadow in the system is an inset 3px ink rule on top of the selected tab, a rule rather than elevation. The Examples menu is a sheet with a 1px ink border and no shadow.

### Named Rules
**The Seams Not Shadows Rule.** Sections are separated by 1px rules and tone (sheet against sheet-2), never by shadow or lift.

## Shapes

Square everywhere: panels, inputs, buttons, tabs, endings, the menu, bars and result boxes. Borders are 1px rules on panels and plain result boxes; 1px third ink on inputs, endings and line buttons; 1px ink on outline buttons, the menu, level bars and the problems and error boxes; 2px ink around the summary; 2px red around a bad result.

The lock bar is the system's one silhouette. A held lock is a solid 8px blue bar at the left of its transaction's column. A wait is a 7px bar beside it, hatched at 135 degrees (2px blue, 4px sheet) with 1px blue sides. Both reach over the rule between lines, so a lock held for five lines reads as one bar. The two can stand side by side, since a transaction can wait while it holds a lock.

A level's bar is 18px tall in a 1px ink outline, filled from the left in a fixed order: wrong in solid red, impossible read in red stripes, refused in pale blue, correct left as sheet.

The wordmark glyph is two lines of track that cross, one broken where the other passes over it.

### Named Rules
**The Unbroken Bar Rule.** A lock bar runs from the line that takes the lock to the line that gives it back, with no gap at the rules between.

**The Hatch Means Not Yet Rule.** Solid blue is a lock held; hatched blue is a lock wanted. With the colour removed, the two still read apart.

## Components

### Buttons
Square, bold, plain.
- **Shape:** square (0), 44px min height, 0 16px padding, 1px border, 8px gap to a 16px stroke icon.
- **Bar:** on the header band, transparent with a dim-lettering outline; hover fills with lit green; the focus outline switches to band lettering. On phones the three share one row equally.
- **Ink:** the main action in a panel (Make a link, Copy link, Explain this order, Open the withdrawal example). Ink fill, sheet text, lit-green hover.
- **Outline:** the action under each repair ("Write it into the scenario", "Show Serializable"). Transparent with a 1px ink border, green tint on hover. Each repair has one, with equal weight.
- **Line:** "line 3": a 26px sheet button in small mono with a third-ink border that turns ink on hover, its hit area extended 10px above and below. In the register it lights and scrolls to that line; in a problem it selects that line in the editor.
- **Link:** "choose one" and "Undo" are underlined inline text buttons (3px offset). Citations (L3) in an Explain answer are underlined mono buttons; a citation to a line that does not exist is struck through in second ink.
- **Disabled:** 55% opacity, not-allowed cursor.
- **Motion:** background and border colour change over 160ms on the shared ease; nothing moves. Jumps scroll smoothly, or at once for readers who ask for less motion.

### Endings
A wrapping row of buttons under the register's title, at most eight. Each has two lines: the verdict in bold with its number of orders ("Wrong data in 12 orders"), then how each transaction ended. Unselected endings are sheet with a third-ink border and second-ink text, the verdict in ink, or in red for a bad ending. The selected one is filled with ink and all its text is sheet, whatever the verdict.

### Tabs
Share and Explain sit as two full-width 44px tabs split by a 1px rule. The unselected tab is shaded sheet in second ink; the selected tab is sheet with ink text and a 3px inset ink rule on its top edge.

### Cards / Containers (panels)
- **Corner Style:** square.
- **Background:** sheet on the ground.
- **Border:** 1px rule; 2px ink on the summary.
- **Title strip:** headline type on sheet-2 with a 1px rule beneath.
- **Internal Padding:** 16px top, 24px sides and bottom (16px sides on phones).

### Inputs / Fields
- **Scenario textarea:** sheet, 1px third-ink border, 12px padding, data type, vertical resize, no wrap. It grows with the text from 10 to 19 rows, up to 70% of the window height (320px at 1100px and below). A file can be dropped on the whole panel.
- **Text and mono inputs:** 44px tall, 1px third-ink border, 0 12px padding; the shared link is a read-only mono input that selects on focus, beside the Copy link button.
- **Checkbox:** 18px, ink accent.
- **Focus:** text fields turn their border ink with a 2px ink ring at 0 offset; everything else gets the 2px green outline at 2px offset.
- **Problems / errors:** a list or line in a 1px ink box on sheet-2, each problem led by its line button. Errors are ink and bold, never red.

### Navigation
The header band is the only navigation: the wordmark home link with its glyph, the tagline (hidden on phones), and the three bar buttons. Examples opens a menu up to 380px wide, a sheet with a 1px ink border; each item is a bold title over a second-ink story, green-tinted on hover and focus.

### Summary
A 2px ink frame around one sentence in display type ("These transactions can corrupt the data", "The data stays right, if you retry", "Every order gives a correct result") and one line in second ink with the counts and the level that stops it. After a repair is written into the scenario, a line says so with an Undo link. The frame is always ink, whatever the result.

### Levels
Three rows, one each for Read Committed, Repeatable Read and Serializable, split by faint rules. Each row is one button: the level's name in title type over a plain description, its bar, and its counts in words ("12 refused, 2 correct"). The selected row has a green tint and its name underlined at 2px; hover underlines the name. Choosing a row changes the register below. A note under the rows says these count possible orders, not how often each happens.

### Register (signature)
A panel titled "One order at Read Committed, line by line" (the chosen level). Under the endings, a bad order opens with its name in bold and what it means ("Lost update."); a refused one says which line Postgres stopped. Then the lines:
- **Number:** third-ink mono. Line 0 is the data at the start, with the column names above it in second ink.
- **Entry:** the statement in mono in its transaction's column, then what it returned or changed in second ink, then any checks that passed. A check that fails, a refusal or a failure is bold ink.
- **Missed change:** under a read that did not include another transaction's change, one bold red sentence with a line button: "Read too early: laptop changes this at line 3". It shows only in a bad ending.
- **Lock bars:** solid for held, hatched for waiting, in the column's left gutter.
- **Committed data:** the rows after a commit that wrote, in mono. A row this line changed is 600 and underlined, and the mark stays.
- **Lit line:** a line reached from a line button or a citation has a green tint and a 2px ink outline.
- **Key:** under the table, "holds a row lock" and "waits for one", only for the bars present.
- **Result:** for a bad order, a sentence on why one at a time never gives this; then boxes side by side (200px minimum): this order first, then each way it can end one at a time. A bad order's box has a 2px red border and a bold red label; the rest have a 1px rule.

### Repairs
A panel titled "Repairs, each run over every order". Each repair is split from the next by a faint rule: its title in subhead type, a bold line that says it holds and whether it needs a retry, the reason in second ink, the rewritten statements in a mono block on shaded sheet with a 1px rule border, and one outline button. Changes that were tried and still go wrong are listed last under "Does not help", in ink.

## Do's and Don'ts

### Do:
- **Do** give every event its own numbered line, and refer to another line by its number in a line button.
- **Do** keep each transaction in one column, with its lock bars in that column's gutter.
- **Do** draw a held lock as a solid blue bar and a wait as a hatched one, unbroken across lines.
- **Do** keep red for wrong data and impossible reads, with words beside every use.
- **Do** fill the chosen ending with ink and leave the others outlined.
- **Do** underline a changed row of committed data and set it at 600.
- **Do** set SQL, rows and line numbers in JetBrains Mono at 400 or 600 with ligatures off, a step below the surrounding text.
- **Do** keep every corner square and rules 1px (2px for the summary frame, a bad result, a lit line and focus).

### Don't:
- **Don't** draw the order as a sequence diagram with arrows between the columns.
- **Don't** use red for a refused order, a scenario problem or an error.
- **Don't** use blue for links, buttons, focus or selection.
- **Don't** colour a correct result green; "Correct" is ink, and its share of the bar is left as sheet.
- **Don't** add shadows, decorative gradients or rounded corners; the hatch on a wait and the stripes on an impossible read are marks with a meaning, and the inset 3px rule on the selected tab is a rule.
- **Don't** ask JetBrains Mono for 700 or Albert Sans for anything but 400 and 700.
