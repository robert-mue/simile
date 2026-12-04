# Known limit: remainder

`a%b` is listed in the model-file reference but fails with "Simile could
not make C++", even when both operands are numbers.

**Use instead:** `fmod(a, b)`.

This model must fail. When it starts to run, update the reference.
