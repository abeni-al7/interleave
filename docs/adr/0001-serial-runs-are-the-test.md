# 1. Running one at a time is the test, not an invariant

The tool has to decide whether a result is wrong. One way is to ask the user for an invariant, such as "the balance never goes below zero". People forget to write it, or write one that the bug does not break: two withdrawals of 80 from 100 leave 20, which is not below zero.

Instead, Interleave runs the transactions one at a time in every sequence and compares. If no sequence gives the same data with the same transactions committing, the result came from the overlap. This is the usual definition of serializable, and it needs nothing from the user.

The cost is that some applications accept results that are not serializable, for example a slightly old count on a dashboard. Those appear as "impossible read", kept apart from wrong data, so the reader can decide.
