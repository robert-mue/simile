# Remembering a value at an event

**Problem.** Something happens, such as a disturbance or a transition, and
a value at that moment (the year, or the stock disturbed) must be held
afterwards.

**Structure.** A stock with a flow that jumps it to the new value in a
single step:

```
record = if happening == 1 then (level - remembered)/dt() else 0
remembered_now = if happening == 1 then level else remembered
```

**Why both.** The stock takes the new value only from the next step.
`remembered_now` already has it in the event step, so use it for anything
that must act in that same step. In InVEST, for example, emissions start in
the transition year.

**Gotchas.**
- Several events overwrite one another, so only the latest is remembered.
  This is the rule InVEST Coastal Blue Carbon uses.
- Test for the event with `==` on whole times, never with `!=`, which does
  not build.

**Check.** The stock is 0 until t = 3 and 30 from t = 4. `remembered_now`
is 30 from t = 3.
