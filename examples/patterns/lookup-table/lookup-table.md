# Lookup table sized by an enumerated type

**Problem.** Many objects, such as sites or cells, take their parameters
from a few categories, such as habitat or land cover.

**Structure.**
- Declare the categories as an enumerated type in the model props:
  `enumTypes: "habitat: marsh, mangrove, seagrass"`.
- Size a fixed-membership submodel by that type. It then has one instance
  per category, and each instance holds that category's parameters, using
  `as_number(index(1))` as its position.
- An object reads its category's value as an array element:

```
site_rate = element([rate], habitat_code)
```

**Why.** The table is part of the model and can be seen and edited. The
category names appear in the diagram and in the widgets: `polygonMap` and
`cellMap` show enumerated names. Adding a category only means one more
member of the type and one more value in each list.

**Gotchas.**
- Inside a submodel sized by an enumerated type, `index(1)` is a member of
  that type, not a number. Wrap it in `as_number()`.
- `[rate]` leaves the table submodel as an array, ordered by the type's
  members.

**Check.** Sites (marsh, mangrove, seagrass, mangrove): 0.5 + 1.5 + 0.2 + 1.5 = 3.7.
