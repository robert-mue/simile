# Age classes with a plus group

**Problem.** Cohorts move up one class each step. The last class collects
everything older.

**Structure.** A fixed-membership submodel of n classes, updated as a
difference equation. The top-level array `numbers_all = [numbers]` (units
`array(1,3)`) lets each class read the class below it:

```
numbers_next = if index(1) == 1 then recruits
               elseif index(1) < n_classes then s*element([numbers_all], index(1)-1)
               else s*element([numbers_all], index(1)-1) + s*numbers
```

**Variations.**
- Recruitment from spawners: recruits = f(Σ maturity·weight·numbers), as
  in sim11.
- Places as well as ages: nest the classes inside a region, and replace
  the array with an association (nested-population-movement).

**Gotchas.**
- The plus group needs both terms. Leaving out `s*numbers` makes it an
  ordinary class.
- All classes update together from the old values, which the stock-and-flow
  form does automatically.

**Check.** Starting from zero: 100, then 150. Equilibrium (100, 50, 50),
total 200, which is reached to within 1e-6 by t = 60.
