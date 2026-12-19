# 3. A repair is offered only after it is replayed

Advice such as "add FOR UPDATE" is right for a lost update and wrong for a phantom, because a lock cannot hold a row that does not exist. Advice from a table of patterns would sometimes be wrong.

Each repair is a rewrite of the user's own transactions, run over every order at its level. The page says whether it holds and whether the application has to retry. Row locks are not offered for a phantom even when the replay passes, because it passes only if some other row happens to be there to lock.
