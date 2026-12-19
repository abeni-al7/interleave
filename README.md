# Interleave

Two Postgres transactions can each be correct and still corrupt the data when they overlap. Interleave runs them in every order they can overlap, at each isolation level, and shows the exact order that goes wrong and the change that stops it.

Live: https://interleave-sql.vercel.app

![Interleave demo](docs/media/interleave-demo.gif)

## What it does

You write a few starting rows and two or three transactions. Interleave then:

- runs every order at Read Committed, Repeatable Read and Serializable, and counts how each one ends;
- calls an ending wrong when running the transactions one at a time could never give it, so you do not write an invariant;
- prints the order line by line: what each side read, which locks it held, and which change a read missed;
- tries known repairs on your own statements, and runs each one over every order before offering it.

Two withdrawals of 80 from a balance of 100 lose an update in 12 of 14 orders at Read Committed. At Repeatable Read Postgres refuses those 12. One `UPDATE` with the check in its `WHERE` is right in all of them, with no retry.

```
setup:
  create table accounts (id int primary key, balance int);
  insert into accounts values (1, 100);

transaction phone:
  bal = select balance from accounts where id = 1;
  require :bal >= 80;
  update accounts set balance = :bal - 80 where id = 1;

transaction laptop:
  bal = select balance from accounts where id = 1;
  require :bal >= 80;
  update accounts set balance = :bal - 80 where id = 1;
```

## Is the model right?

It is checked against a real Postgres. A script steps Postgres 17 through the same orders as the model and compares every read, every refusal and the final rows, for the examples and for random scenarios built to collide. The last runs covered more than 20,000 orders with no disagreement. [The architecture notes](docs/ARCHITECTURE.md) list what it found and the two differences it allows.

To run it yourself, use a throwaway database:

```
docker run --rm -d --name interleave-pg -e POSTGRES_HOST_AUTH_METHOD=trust -p 127.0.0.1:55441:5432 postgres:17
cd core && PG_URL=postgres://postgres@127.0.0.1:55441/postgres node --no-deprecation conformance/postgres.ts 1 100 60
```

## Run it

Node 22.18 or newer.

```
npm install
npm run dev
npm test
```

In CI, the command exits with 1 when an order goes wrong:

```
node core/src/cli.ts check scenario.txt --level rc --fail-on stale
```

## Limits

Single-table statements only: no joins, subqueries, triggers or foreign keys. The counts are counts of possible orders, not how often each happens. Other databases behave differently.

Your scenario stays in the browser. A shared link carries it in the part of the address that is never sent to a server. Explain is optional and sends it to Gemini with your own key.

## Documentation

- [Specification](docs/SPEC.md)
- [Architecture](docs/ARCHITECTURE.md)
- Decisions: [running one at a time is the test](docs/adr/0001-serial-runs-are-the-test.md), [a model checked against Postgres](docs/adr/0002-a-model-checked-against-postgres.md), [repairs are replayed](docs/adr/0003-repairs-are-replayed.md)
