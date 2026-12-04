# Polygons carried in the model

**Problem.** Regions should be drawn as a map without a separate geometry
file.

**Structure.** Beside the `region` submodel there is a fixed-membership
submodel of vertices. Each vertex records the region it belongs to and its
coordinates, listed in order round each polygon:

```
polygon_region = element([1,1,1,1, 2,2,2,2], index(1))
x = element([0,1,1,0, 1,2,2,1], index(1))
y = element([0,0,1,1, 0,0,1,1], index(1))
```

The `polygonMap` widget finds the vertex submodel and colours any variable
of `region` on the polygons.

**Gotchas.**
- Each polygon's vertices must be contiguous and in order. Do not repeat
  the first vertex at the end.
- `polygon_region` uses the region's position number. If the region
  submodel is sized by an enumerated type, the widget shows the names.
- Real outlines can be generated from GeoJSON. sim11 uses synthetic
  outlines worked out from the migration adjacency.

**Check.** Σx = 8; Σdensity = 10.
