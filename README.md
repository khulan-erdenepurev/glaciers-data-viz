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

Open the address printed by Vite. The rail groups the narrative into **Scale of water**, **Switzerland vs. glaciers** and **Glacier Explorer**. The first chapter moves from one resident through Zürich to Swiss public drinking-water production. Open `/overview.html` for the historical plots and exact observations table.

Run `npm test` for checks against the supplied CSVs and `npm run build` to build both pages. See [PLAN.md](PLAN.md) for the original roadmap and `screens/` for the provisional design references.

### Annual Zürich water use

The one-resident chapter applies the cleaned Zürich 2023 indicator of 262 L per resident per day over 365 days. Zürich’s municipality figure comes directly from the cleaned comparison records. It is a **42,166,614.05 m³ annual estimate**, combining the 2023 water-use rate with the 2025 municipality population. The source data and historical observations for other municipalities remain in `data/`.

### Cube measurement audit

Every full cell represents **500,000 m³ (500 million litres)**. One resident’s annual 95.63 m³ occupies only 0.019126% of one cell. The outlined cube shows its footprint and the exact readout gives the volume. Zürich uses 84 full cubes and a partial cell of 166,614.05 m³. The 2024 Swiss public drinking-water production figure uses 1,832 full cubes for 916 million m³. This national figure covers public-supply production and excludes self-supply. Its coverage differs from the Zürich consumption estimate. [Swiss Federal Statistical Office](https://dam-api.bfs.admin.ch/hub/api/dam/assets/36768514/master#page=2)

Scroll advances the story. The resident, Zürich and Switzerland stages each fill from zero when entered, hold their annual volume, and offer **Replay animation**. Drag the 3D stage to orbit, or Shift-drag to pan. Turn on **Camera mode** to zoom with the wheel or use touch orbit and pinch. Escape or **Exit camera mode** restores normal scrolling. **Reset camera** returns to the current chapter framing. The comparison keeps the national volume as the glaciers arrive. The reading and cube fill share the same time-based volume. In the comparison, each glacier has one mountain or tower: modelled stock at zero, positive seasonal change on supported stock columns, and negative seasonal change below zero. Annual net remains a reading, with per-glacier values available in Data & method and in the Explorer.

A full cube occupies exactly one grid cell. Remainders keep that footprint and fill the outlined cell to the corresponding fraction of its height. Positive and negative cells fill away from the face nearest the zero plane. **Mountain** and **Tower** rearrange the same volume into integer cell positions. All towers use a 10 × 10 footprint and add vertical layers at the same cube size. **Map** and **Comparison** arrange glacier locations independently. The Arena’s specific-balance toggle changes the numeric readings to mm water equivalent while its cubes continue to show total volume.

The [GLAMOS fixed-date mass balance, release 2025](https://doi.org/10.18750/massbalance.2025.r2025) supplies the glacier records. Each season uses its recorded sign around the zero-reference plane. Annual net balance is a separate numeric reading.

### Geographic Glacier Explorer

Open `/#glacier-map` or choose **Glacier Explorer** in the story navigation. The viewport-filling Explorer starts on the geographic map. A purple Zürich reference shows estimated annual municipal water use, anchored at the [Mythenquai coordinates published by the City of Zürich](https://www.stadt-zuerich.ch/de/stadtleben/sport-und-erholung/gewaesser/wetterstationen.html). Choose **Comparison** to bring Zürich and the five glaciers into a row alongside Swiss public drinking-water production. The two water-use references are separate from the historical glacier balances. **Show ice stock** controls the visibility of the stock layer across glacier views. The arrangement keeps the selected glacier, year and cube layout. A fixed uniform magnification gives nearby formations clearance while keeping every geographic position relative to the same outline. Drag to orbit, scroll or pinch to zoom, or Shift-drag to pan. Select **Reset camera** to return to the default. **2D Side View** locks the camera in an orthographic elevation. **3D Perspective** restores the previous interactive view. Expand **Measurements & sources** for the exact observations. The earlier glacier arena remains available separately at `/#arena`.


**Single year** supports chart scrubbing, keyboard arrows, playback and restart. **Bars** and **Line** show the same annual values. The line breaks at gaps and incomplete group years. Drag the timeline’s top grip or focus it and use the Up and Down arrows to change its height. **Expand** opens a taller chart. **Interval** uses two draggable handles with keyboard equivalents and keeps the selected 3D year visible. **Coverage & method** lists missing years, incomplete years and exact values. The interval sums signed annual balances after converting mm water equivalent using each glacier’s area for that year. Five-glacier bars and totals use only years with all five observations. Gains offset losses in the cumulative net figure.

The GLAMOS fixed-date 2025 release supplies 374 usable records for the five glaciers, spanning end years 1915–2025. The default 1967–2025 view has all 295 glacier-years. The inventory IDs are B36-26 (Aletsch), B52-29 (Allalin), B52-24 (Schwarzberg), B82-14 (Giétro) and B45-04 (Gries). **Full history** exposes earlier observations and gaps. The Swisswide 2025 reconstruction spans 1915–2025 for Switzerland and ten catchments. Its national specific annual balance begins in 1916 and is separate from these individual observations. It is not used to fill gaps. The 2025/26 release is also separate.

The bundled [map asset](data/processed/swiss-glacier-map.json) contains the Swiss national territory (ICC `CH`) from [© swisstopo, swissBOUNDARIES3D, January 2026](https://www.swisstopo.admin.ch/en/landscape-model-swissboundaries3d-update-20260101) and the five label locations from [GLAMOS Swiss Glacier Inventory 2023, release 2026](https://doi.org/10.18750/inventory.sgi2023.r2026). The boundary is flattened and simplified at 500 m in CH1903+ / LV95 (EPSG:2056). The same local transform is applied to the border and the points. East maps to +X and north maps to −Z. The LV95 transform starts at one scene unit per 10 km before applying the same fixed display magnification to all map geometry and locations. The transparent surface is the mathematical zero reference. Cube dimensions are exaggerated relative to the map so the signed volumes can be read. Full cube dimensions stay fixed within the map’s coordinate system. Camera framing changes the view as needed.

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


### Modelled stock and observed balance

The stock layer estimates ice volume in km³ from the GLAMOS area in km² using `0.034 × area^1.375`, then converts it to water equivalent assuming 900 kg/m³ bulk ice and 1,000 kg/m³ water. The coefficient is a worldwide mean and the estimate varies with the selected record’s area. Missing area yields no estimate. The opening retains its separate 2016 Aletsch estimate from thickness modelling. Deep blue denotes modelled stock, pale ice denotes winter balance, and cyan denotes summer balance. Map, Comparison, Seasonal Detail and the Arena use the same 500,000 m³ unit for the integrated stock and seasonal layers. The compact history plots signed annual net volume for the selected glacier, or compares years with complete observations for all five glaciers, with gaps and partial years marked separately. [Bahr et al., volume–area scaling review](https://doi.org/10.1002/2014RG000470)
