# Known limit: not-equal

`a != b` fails with "Simile could not make C++".

**Use instead:** `not (a == b)`, or `>` / `<` when the direction is known.

This model must fail. When it starts to run, update the reference.
