# Architecture

Interleave is a TypeScript library that runs in the browser, in a Node CLI and in tests, with a static React app on top. There is no server.

```
core/src
  expr.ts       SQL expressions: reading, three-valued evaluation, printing back
  scenario.ts   the setup and the transactions: CREATE TABLE, INSERT, SELECT, UPDATE, DELETE, require
  engine.ts     one step of one transaction at a time, the way Postgres runs it
  explore.ts    every order of the steps, merged where situations are equal, judged against one-at-a-time runs
  fixes.ts      rewrites the scenario with known repairs and replays every order
  report.ts     the three levels, the repairs and a summary
  share.ts      pack a scenario into a URL fragment and unpack it, with limits
  cli.ts        interleave check
core/conformance
  postgres.ts   runs the same orders on a real Postgres and compares
  random.ts     random scenarios built to collide
```

## How a step runs

The engine keeps every version of every row with the commit that made it. A statement reads through a snapshot: a new one for each statement at Read Committed, one for the whole transaction above that. A write takes the row's lock. If another transaction holds it, the statement waits, and continues when that transaction ends:

- at Read Committed it moves on to the newest version and checks the WHERE again, on that row only;
- at Repeatable Read and Serializable it is refused if the row changed.

Serializable also records what each transaction read, as a table and a condition. When a write touches something an overlapping transaction read, that is a conflict from the reader to the writer. Two conflicts in a row, with the last transaction committed first, is the pattern Postgres refuses, and the engine refuses it too.

If transactions wait for each other, the one that has waited longest is cancelled, because its deadlock timer fires first.

The application's own checks (`require`) take no time in the database, so they run together with the statement before them.

## How a result is judged

The engine also runs the transactions one at a time, in every sequence. A result is correct if one of those runs ends with the same data and the same transactions committing. If the data matches but a transaction saw rows that no such run shows, it is an impossible read. If the data does not match, it is wrong. The user never writes an invariant. ADR 1 says why.

## Counting every order

Three transactions of six statements have about 400 million orders. Most pass through the same situations, so each distinct situation is worked out once and its endings are reused. The counts stay exact. A test compares them with running every order separately.

## Checking the model against Postgres

`conformance/postgres.ts` opens one connection per transaction and steps a real Postgres through the same orders as the model. At Read Committed and Repeatable Read the final rows, the result of every SELECT and the fate of every transaction must be identical. It has run on Postgres 17 over the examples and several hundred random scenarios, more than 20,000 orders. It found two mistakes in the model, which are now fixed and covered by unit tests:

- Postgres keeps a row locked even when the row stopped matching while the statement waited.
- A count returns one row, so `:rows` is 1 after it, not the number of rows counted.

Two differences are expected and are counted separately. At Serializable, Postgres may refuse a transaction the model lets through, because it can track reads by page; the check there is that nothing it commits is wrong. In a deadlock, which transaction is cancelled depends on timing.

## Limits

- 20 KB of text, two or three transactions, six statements each, 50 starting rows per table.
- 20,000 distinct situations per level. Past that the counts say they are incomplete.
- Shared links over 8,000 characters are refused, and unpacked data is checked for shape.

## Security

The SQL is read by a small parser and run by the model. Nothing is sent to a database and no code is evaluated. Text is shown as text. The site serves a Content Security Policy that allows scripts, styles and fonts only from the site itself, and network requests only to the site and, for Explain, Google's Gemini endpoint.
