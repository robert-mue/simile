# Known limit: summing across two nested levels at once

`sum([[x]])` of a value two fixed-membership submodels deep is accepted
and turned into C++, but the C++ does not compile ("subscripted value is
not an array").

**Use instead:** sum in two steps. Add `outer_total = sum([x])` in the
outer submodel, then `total = sum([outer_total])` at the top.

This model must fail. When it starts to run, update the reference and the
nested-population-movement note.
