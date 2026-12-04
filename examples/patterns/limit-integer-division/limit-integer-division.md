# Known limit: integer division by a variable

`a//n` is listed in the model-file reference. It builds when `n` is a
number (`index(1)//4` and `7//2` both work) but fails with "Simile could not
make C++" when `n` is a variable or parameter.

**Use instead:** `floor(a/n)`.

This model must fail. When it starts to run, update the reference and the
grid-of-cells note.
