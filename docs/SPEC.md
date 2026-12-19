# Interleave: spec

## Problem

Two requests arrive together. Each one reads a balance, checks it, and writes a new one. Each is correct alone, and each passes its tests, because tests run one at a time. In production their statements interleave, and the account is spent twice. Wrapping the code in a transaction does not fix it at Postgres's default isolation level, and few people can say from memory which level would.

The 2017 ACIDRain study (Warszawski and Bailis, SIGMOD) looked at 12 self-hosted shops and found 22 attacks of this kind. Tools that help today need a running database, or a paper's worth of theory.

## What it does

Interleave takes a small setup and two or three transactions, written in SQL with the application's own checks in between. It runs every possible order of their statements at Read Committed, Repeatable Read and Serializable, the way Postgres would, and sorts the results:

- **same as one at a time:** the result matches some order in which the transactions ran alone;
- **wrong:** everything committed, and no one-at-a-time order gives this result;
- **refused:** Postgres stopped a transaction, so the application has to retry.

For each wrong result it shows the shortest schedule that leads there, step by step: what each transaction read, what was committed at that moment, and which statement went wrong. It names the pattern (lost update, write skew, and so on) and tries known fixes (an atomic update, FOR UPDATE, a higher level), replaying each one over every order before suggesting it.

The user does not write an invariant. "Could this have happened one at a time?" is the test.

## Users

Backend engineers who write transactions; reviewers of a change that reads and then writes; people learning isolation levels.

## Scope

- A subset of SQL: one table per statement; SELECT with count, sum, min and max; FOR UPDATE and FOR SHARE; INSERT, UPDATE, DELETE; primary key and unique constraints; integer, text and boolean values.
- Application steps: keep a result in a variable, and stop with a rollback when a check fails.
- Two or three transactions and a limit on the number of orders, stated when it is reached.
- Runs in the browser and as a CLI for CI. No server. A link carries the scenario in the URL fragment.
- Gemini explain with the user's own key.

Out of scope: joins, subqueries, triggers, savepoints, advisory locks, other databases.

## How we know the model is right

The engine is a model, so it has to be checked against the real thing. A test suite runs every order of the example scenarios against a real Postgres, one connection per transaction, and compares the results with the model's at each level. Serializable is compared on safety only: Postgres may refuse more than it must, because it can track reads by page.

## Success

With the withdrawal example open, a reader sees within a minute that Read Committed lets both withdrawals through, sees the exact order that does it, and sees which one-line change stops it.
