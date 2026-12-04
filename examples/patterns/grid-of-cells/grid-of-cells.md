# Grid of cells

**Problem.** Space is a raster: every cell runs the same equations, and the
results should appear on a map.

**Structure.** One fixed-membership submodel, `cell`, with rows × columns
instances (here 3 × 4 = 12). Each cell works out its own position:

```
row = floor((index(1)-1)/n_cols) + 1
col = fmod(index(1)-1, n_cols) + 1
```

Totals at the top level use `sum([value])`.

**Why one submodel and not row ⊃ column.** A cell is one kind of object.
`row` and `col` are attributes of it, not objects in their own right.
Neighbourhood can be added later with an association whose condition
compares `row` and `col`. The `cellMap` widget finds any submodel that has
`row` and `col` and draws it in colour shades.

**Gotchas.**
- Use `floor()` and `fmod()`, not `//` or `%`: see the known limits.
- Instance order runs along each row, so `index(1)` is (row−1)·n_cols + col.
- Landscape inputs can be written as equations of `row` and `col`, as here,
  or as one long `element([...], index(1))` list.

**Check.** total = Σ(10·row + col) = 270.
