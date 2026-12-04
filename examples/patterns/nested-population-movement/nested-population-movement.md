# Population nested in places, with movement

**Problem.** A population structured by class (age or stage) lives in
several places and moves between them as it ages.

**Structure.**
- `region` is a fixed-membership submodel sized by the enumerated type
  region (P, Q, R).
- `class` is a fixed-membership submodel of 2, nested inside `region`.
  Each instance holds the stock `numbers`.
- `transfer` is a self-association of the nested submodel `class`, with
  roles `origin` and `destination`:
  - condition: `age_destination == age_origin + 1`
  - `fraction` = 0.8 within a region, 0.1 to each other region
  - `moved = numbers_origin*fraction`
- In `class`:

```
numbers_next = if age == 1 then 5 else sum({moved_destination})
update = numbers_next - numbers          (flow into numbers, time step 1)
```

**Why nested.** Each submodel holds one kind of object: a region, and a
class within a region. Values of the region, such as `region_id`, come into
the class plainly. The association links classes across regions without
flattening the two levels into one.

**Gotchas.**
- A value of the parent used inside the association must first be copied
  into the nested submodel (`region_here = region_id`). The association
  then reads it as `region_here_origin`.
- Values coming out of an association are summed with braces:
  `sum({moved_destination})`.
- Totals: sum in two steps (`region_total = sum([numbers])`, then
  `sum([region_total])`), not `sum([[numbers]])`. See the known limits.

**Check.** Total 78 at t = 1 and 30 at t = 2. The working is in the expected file.
