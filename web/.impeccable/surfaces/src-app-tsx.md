---
version: 1
slug: "src-app-tsx"
primary_target: "src/App.tsx"
related_targets: []
---

# Interleave web app

Scope: the single page at web/src/App.tsx. Mode: Operate. Audience: backend engineers who write transactions and the people who review them. Job: see which orders of two or three transactions corrupt the data, the exact order that does it, and the change that stops it. Content: the scenario editor, the summary, the three levels, the register (signature), the repairs, share and explain.

Owner away ("continue without stopping"); direction taken from the roll unattended, no decision page served.

## Direction contract

THESIS: A row is a single line of track. Two trains may want it; only the one carrying the token may enter, and the signaller writes every movement in the train register, one line per event, a column for each direction. Interleave prints a run of two transactions as a page of that register: time runs down, each transaction has its own column, a held lock is a blue token bar down the column until the commit hands it back. Refuses the category default: a sequence diagram with arrows.

OWN-WORLD: The signal box. Bottle-green painted woodwork (#14342b) for the header band only, cool register paper (#eef0ed), white sheets (#fdfefd), ink (#1a2320). Lever colours carry meaning and nothing else: blue (#1c4e8c, the lever colour for locks) for a held lock and a wait; red (#b3231b, the lever colour for danger) only for data that is wrong or a read that never was. Ruled columns, 1px lines, square corners, no shadows, no gradients. Albert Sans for words, JetBrains Mono for SQL, values and step numbers, ligatures off.

STORY: The engineer reads the summary (how many orders go wrong), compares the three levels in one look, reads the register down the page to see the order that breaks it and the reads that missed a change, then reads the repairs, each replayed over every order, and puts one into the scenario.

FIRST VIEWPORT: Bottle-green header band: wordmark, Examples, Share, Explain. Left 5 of 12: the scenario editor and problems. Right 7: summary, the three levels, then the register, then the repairs.

FORM: Signal box train register, candidate 3 of 7, seed:f78bad2503d03459381b9da35a80069c. Signature move: the register. Numbered lines, one per event; a column per transaction holding the statement, what it returned, and its lock bar; a last column with the data as committed after that line. A read that missed a change says which line it missed. Raises: the chosen route burns brightest and the rest recede (from the enamel rail map, taken only for the selected ending among all endings); a changed value is marked in place and stays marked (from the gate board, taken only for the committed data column). Type specimen, consumer cards, video feed and Crouwel grid declined.

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
