# Reading sibling instances

**Problem.** An instance needs values from the other instances of its own
submodel. For example, survival to age a is the product of the survival
rates of all younger classes.

**Structure.** The parent collects the values as an array, and each
instance reads elements back from it:

```
region:  s_by_age = [s]          units "array(1,3)"
class:   survival_to_here = (if index(1) > 1 then element([s_by_age], 1) else 1) *
                            (if index(1) > 2 then element([s_by_age], 2) else 1)
```

**Gotchas.**
- The array variable needs the units `array(1,n)`. Without it, the
  readback does not build.
- Read it back with brackets, `element([s_by_age], k)`, because the array
  comes into the submodel from its parent.
- The product needs one term per class, so build the expression in a loop
  in the generator when n is large.
- For neighbours in time (the class one older or younger), an association
  as in nested-population-movement is often clearer.

**Check.** Σ over regions r of 1 + s₁ + s₁s₂, with sₐ = 0.1r + 0.01a, = 3.7886.
