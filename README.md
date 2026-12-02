# Prototype Specification: Swiss Glaciers

## General

- **Project:** Experimental scrollytelling about urban water consumption and Swiss glacier mass balance.
- **Technology:** Vite, vanilla JavaScript and D3. Three.js powers the cube test scene.
- **Data:** All data files are in the `data/` folder. Use only this data; do not invent values.

## How this specification is organized

- The provisional screens each have a folder in `screens/`, numbered in narrative order.
- Each screen folder contains a `README.md` with the description of that screen, plus one or more photos of the paper prototype.
- **All images in a screen folder belong to that screen.** `screen.jpg` is the main photo; additional photos show other states of the same screen (e.g. `state_no-data.jpg`).

## Local prototype

Use Node.js 22.12 or newer. From the project root, run:

```sh
npm install
npm run dev
```

Open the address printed by Vite. Scroll through the individual, apartment, Zürich and glacier comparison chapters. Residents and glaciers are selectable. Open `/overview.html` for the historical plots and exact observations table.

Run `npm test` for checks against the supplied CSVs and `npm run build` to build both pages. See [PLAN.md](PLAN.md) for the original roadmap and `screens/` for the provisional design references.

### Annual Zürich water use

The household chapters apply the cleaned Zürich 2023 indicator of 262 L per resident per day over 365 days. Zürich’s municipality figure comes directly from the cleaned comparison records. It is a **42,166,614.05 m³ annual estimate**, combining the 2023 water-use rate with the 2025 municipality population. The source data and historical observations for other municipalities remain in `data/`.

### Cube measurement audit

| View | Previous unit | Current unit |
| --- | ---: | ---: |
| Individual | 0.262 m³ | 20 m³ |
| Apartment | 20 m³ | 20 m³ |
| Zürich | 26,620 m³ at the Zürich total | 500,000 m³ |
| Zürich vs. glacier and seasonal detail | 500,000 m³ w.e. | 500,000 m³ w.e. |
| Glacier Map and its Comparison view | 2,000,000 m³ w.e. | 500,000 m³ w.e. |
| Glacier Arena | 1,000,000 m³ w.e. or 20 mm w.e. | 500,000 m³ w.e. |

The shared unit fits the observed range. Zürich uses 84 whole cubes, with 166,614.05 m³ left over. The smallest nonzero seasonal observation in the main Explorer uses 9 whole cubes plus a partial cube for 433,995 m³ (Findelen winter, end year 2007). The largest uses 594 whole cubes plus a partial cube for 496,237.5 m³ (Aletsch summer, end year 2022). The individual and apartment are clearly labelled as a separate household reference. Their 20 m³ unit gives 4 whole cubes for one person and up to 382 for 80 residents. Comparing these household piles with the glacier piles requires reading the units.

The introductory scenes show whole cubes and list the remainder under **Data & method**. In the glacier Explorer, Seasonal Detail and Arena, a partial cube has edge length proportional to the cube root of its volume fraction. **Mountain** and **Tower** move the same cubes between positions. Tower fills one layer at a time on a 5 × 5 base, which makes height comparable once that base is full. **Map** and **Comparison** arrange glacier locations independently. The Arena’s specific-balance toggle changes the numeric readings to mm water equivalent while its cubes continue to show total volume.

The [GLAMOS fixed-date mass balance, release 2025](https://doi.org/10.18750/massbalance.2025.r2025) supplies the glacier records. Each season uses its recorded sign around the zero-reference plane. Annual net balance is a separate numeric reading.

### Geographic Glacier Explorer

Open `/#glacier-map` or choose **Glacier Explorer** in the story navigation. The 2024/25 overview places all five glaciers at their inventory locations. Drag to orbit, scroll or pinch to zoom, or Shift-drag to pan. Select **Reset camera** to return to the default. Expand **Measurements & sources** for the exact observations. The earlier glacier arena remains available separately at `/#arena`.

The bundled [map asset](data/processed/swiss-glacier-map.json) contains the Swiss national territory (ICC `CH`) from [© swisstopo, swissBOUNDARIES3D, January 2026](https://www.swisstopo.admin.ch/en/landscape-model-swissboundaries3d-update-20260101) and the five label locations from [GLAMOS Swiss Glacier Inventory 2023, release 2026](https://doi.org/10.18750/inventory.sgi2023.r2026). The boundary is flattened and simplified at 500 m in CH1903+ / LV95 (EPSG:2056). The same local transform is applied to the border and the points. East maps to +X, north maps to −Z, and 10 km equals one scene unit. The transparent surface is the mathematical zero reference. Cube dimensions are exaggerated relative to the map so the signed volumes can be read. Full cube dimensions stay fixed within the map’s coordinate system. Camera framing changes the view as needed.

To regenerate the asset, extract the [official January 2026 LV95 GeoPackage](https://data.geo.admin.ch/ch.swisstopo.swissboundaries3d/swissboundaries3d_2026-01/swissboundaries3d_2026-01_2056_5728.gpkg.zip) and run the following with Python and the optional Shapely 2 and PyShp 3 packages. The web app uses the derived file locally and has no Python dependency.

```sh
python3 scripts/prepare-glacier-map.py /path/to/swissBOUNDARIES3D_1_5_LV95_LN02.gpkg \
  data/inventory_sgi2023_r2026/SGI_2023_locations.shp data/processed/swiss-glacier-map.json
```

### Integrated atlas

The seven navigation stops share a viewport. Scroll through the guided chapters or select a chapter in the header. Each chapter has a shareable hash URL. Screen 05 supports dragging the historical chart and playing observed years. The map timeline advances in calendar years and shows coverage for each year. Click a formation or its name to focus, and choose **All glaciers** to restore the overview. Expanded and full-screen views retain the active map selection, year and camera.

Choose **Explore in 3D** in the arena to enable drag rotation, wheel or pinch zoom, and keyboard controls (arrows and +/−). **Reset view** restores the initial projection. **Return to page** or Escape releases the camera for ordinary scrolling.

### Opening narrative and Aletsch relief

The introductory question, Aletsch relief, storage estimate and household question share the narrative scroll position. The vertical chapter rail supports direct links and keyboard activation. Skip narration enters the map workspace.

The presentation mesh uses the largest connected polygon of SGI 2023 glacier B36-26. Surface elevations are interpolated from the six nearest occupied 160 m survey cells using inverse squared distance and the archived radar files’ DEM column. The display exaggerates relief by 1.6×. Rebuild the compact mesh with `node scripts/prepare-aletsch.mjs` using the bundled source files and SQLite CLI. The wireframe interior is illustrative.

The opening estimate uses the published 2016 ice volume of 11.70 km³ and an assumed bulk ice-to-water density ratio of 0.90, yielding approximately 10.5 billion m³ of water equivalent. This historical storage estimate is independent of the later annual balance calculations. [Grab et al., Table 2](https://doi.org/10.1017/jog.2021.55) · [Glaciological glossary, density](https://wgms.ch/downloads/Cogley_etal_2011.pdf)
