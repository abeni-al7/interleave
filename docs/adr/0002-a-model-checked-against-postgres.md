# 2. A model in the browser, checked against a real Postgres

Running a real database would be the most faithful choice, but a page that needs a server is slower to try and costs money to keep up. Postgres compiled for the browser allows one connection, and this tool needs several at once.

So the engine is a model. A model of concurrency is easy to get subtly wrong, so it is checked by running the same orders on a real Postgres, including random scenarios made to collide. That check is part of the repository and can be run again for a new Postgres version.

The consequence is a small SQL subset. Anything the model does not cover is refused with a message instead of guessed at.
