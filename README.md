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

Open the address printed by Vite. The main route connects the individual, apartment, city and glacier comparison chapters through vertical scrolling. Use the arrow buttons or selectors to change values. Horizontal trackpad gestures work over the relevant controls and visual areas. Each chapter shows its fixed cube unit and any volume left over after counting whole cubes. City panels use labelled map placeholders. Open `/overview.html` for the Task 06 plots and exact observations table.

Screen 04 uses one cube for every 500,000 m³ across all comparisons. The city pile regroups to this unit as it moves left from Screen 03. Each pile uses whole cubes, so the smallest city estimate (Zürich for 30 days) appears as seven cubes. The exact volumes, remainder and comparison ratio are shown separately. Sideways gestures on the city, period and glacier headings change those selections individually.

Run `npm test` for checks against the supplied CSVs and `npm run build` to build both pages. See [PLAN.md](PLAN.md) for the approved roadmap. The screen descriptions below the project root are provisional references for future milestones.

The overview uses GLAMOS's fixed-date [Swiss Glacier Mass Balance, release 2025](https://doi.org/10.18750/massbalance.2025.r2025). Years are labelled by the end of the hydrological year. Balances are shown in millimetres of water equivalent. City estimates use the supplied population and daily use figures, with the Zürich rate from municipality 261 in the 2023 cantonal CSV.

### Swiss municipality water comparisons

Screens 03–04 use the cleaned observations, comparison candidates and municipality population CSVs in `data/processed/swiss_water_cleaned/`. The source registry is supplied as a Numbers workbook. Runtime attribution comes from the CSVs. Screen 01 and Screen 02 use the cleaned Zürich 2023 per-resident indicator for their illustrative daily, 30-day and 365-day calculations.

Bern's 2025 figure is a reported municipal total. Zürich's 2025 estimate applies the 2023 rate to the 2025 population. Lausanne's 2025 figure estimates local retail deliveries using a rounded 55% allocation. These estimates are contextual volume comparisons with glacier loss. Basel and Genève remain selectable with municipality water volumes unavailable because their sources cover wider supply areas.

Where a complete municipality month is available in the reference year, its dated reading takes priority. For the current eligible cities, Monthly means a derived average of the annual figure divided by 12. Basel's actual months and its incomplete 2025 sum remain in the normalized history with their original scope and completeness flags. They do not enter municipality comparisons.

### Geographic Glacier Explorer

Open `/#glacier-map` or use **06 Glacier map** in the story navigation. The 2024/25 overview places all five glaciers at their inventory locations. Drag horizontally or use the arrow keys while the map has keyboard focus to orbit, and select **Reset view** to return to the default. Expand **Seasonal and annual volumes** for the exact observations. The earlier glacier arena remains available separately at `/#arena`.

The bundled [map asset](data/processed/swiss-glacier-map.json) contains the Swiss national territory (ICC `CH`) from [© swisstopo, swissBOUNDARIES3D, January 2026](https://www.swisstopo.admin.ch/en/landscape-model-swissboundaries3d-update-20260101) and the five label locations from [GLAMOS Swiss Glacier Inventory 2023, release 2026](https://doi.org/10.18750/inventory.sgi2023.r2026). The boundary is flattened and simplified at 500 m in CH1903+ / LV95 (EPSG:2056). The same local transform is applied to the border and the points. East maps to +X, north maps to −Z, and 10 km equals one scene unit. The transparent surface is the mathematical zero reference. Cube dimensions are exaggerated relative to the map so the signed volumes can be read. Each full cube represents 2 million m³ water equivalent, with fractions shown as proportionally smaller cubes.

To regenerate the asset, extract the [official January 2026 LV95 GeoPackage](https://data.geo.admin.ch/ch.swisstopo.swissboundaries3d/swissboundaries3d_2026-01/swissboundaries3d_2026-01_2056_5728.gpkg.zip) and run the following with Python and the optional Shapely 2 and PyShp 3 packages. The web app uses the derived file locally and has no Python dependency.

```sh
python3 scripts/prepare-glacier-map.py /path/to/swissBOUNDARIES3D_1_5_LV95_LN02.gpkg \
  data/inventory_sgi2023_r2026/SGI_2023_locations.shp data/processed/swiss-glacier-map.json
```

### Integrated atlas

The seven navigation stops share a viewport. Scroll through the guided chapters or select a chapter in the header. Each chapter has a shareable hash URL. Screen 05 supports dragging the historical chart and playing observed years. The map timeline advances in calendar years and shows coverage for each year. Click a formation or its name to focus, and choose **All glaciers** to restore the overview. Expanded and full-screen views retain the active map selection, year and camera.

Choose **Explore in 3D** in the arena to enable drag rotation, wheel or pinch zoom, and keyboard controls (arrows and +/−). **Reset view** restores the initial projection. **Return to page** or Escape releases the camera for ordinary scrolling.
