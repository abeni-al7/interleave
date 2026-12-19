# Product

<!-- impeccable:product-schema 1 -->

> Inferred from the owner's brief ("use the default choices"; the owner is away and asked for the work to continue without them); no interview was run. Facts marked (inferred) are open to correction.

## Platform

web

## Stack

delegated: a TypeScript core package (small SQL reader, a step-by-step model of Postgres concurrency, an explorer of every order, repairs replayed, share links, CLI) that runs in the browser, in Node and in tests, and is checked against a real Postgres. React + Vite frontend, static, no backend: a shared link carries the scenario compressed in the URL fragment. Gemini is called from the browser with the user's own key.

## Users

Backend engineers who write transactions, and reviewers of a change that reads and then writes. They know SQL; they do not carry the isolation levels in their head, and cannot reproduce the bug on their machine. (inferred)

## Product Purpose

Interleave runs every order in which two or three transactions can overlap, at each Postgres isolation level, and shows which orders corrupt the data. Success: the engineer sees the exact order that breaks their code, and which one-line change stops it.

## Positioning

A test runs one order. Interleave runs all of them, and no database is needed.

## Operating Context

A browser tab beside the code or the pull request; a shared link goes into the review. In CI the same check runs as `interleave check scenario.txt`.

## Capabilities and Constraints

- Models Postgres; the model is checked against Postgres 17. Other databases differ.
- One table per statement; no joins, subqueries or triggers.
- Counts are counts of possible orders, not probabilities.
- The scenario never leaves the tab unless shared (URL fragment) or explained.
- Examples use made-up data.
- AI is optional and uses the user's own Gemini key.

## Evidence on Hand

No users or testimonials. Behaviour is fixed by tests and by the conformance run: for two withdrawals of 80 from 100, 12 of 14 orders at Read Committed lose one; at Repeatable Read those 12 are refused. For two doctors going off call, 18 of 20 orders leave nobody on call at Read Committed and at Repeatable Read, and none at Serializable.

## Product Principles

1. Show the order that breaks it, step by step, with what each side saw.
2. Judge by running one at a time; never ask the user for an invariant.
3. Offer a repair only after replaying it over every order.
4. Say what the model does not cover.

## Accessibility & Inclusion

WCAG 2.2 AA. Wrong, refused and correct are told by words, never colour alone. Reduced motion respected. Keyboard reachable throughout.
