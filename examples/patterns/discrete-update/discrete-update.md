# Difference equation

**Problem.** The model is defined in discrete time, N(t+1) = f(N(t)), as
in most fisheries, matrix and InVEST models.

**Structure.** One stock and one flow, with a time step of 1:

```
N_next = 2*N
update = (N_next - N)/dt()     (flow into N)
```

Euler integration with dt = 1 then gives exactly the difference equation.

**Gotchas.**
- Keep `timeStep` at 1. With a smaller step this becomes an ODE
  approximation instead.
- Dividing by `dt()` keeps the flow in units per unit time. Writing
  `N_next - N` without it also works while dt = 1.
- Put f in its own variable (`N_next`) so that it can be read and plotted.
- For calendar years, set `startTime` (for example 2020). `time()` then
  gives the year.

**Check.** N(t) = 10·2ᵗ: 20 at t = 1, 320 at t = 5.
