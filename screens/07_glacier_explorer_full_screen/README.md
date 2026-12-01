# 05 – overall front page aletsch comparison

![Screen](screen.jpg)

# 07 – glacier explorer full screen



- **Description:** The Glacier Explorer expands from its smaller, resizable window into a full-screen, zoomed-out view of Switzerland. This view provides a geographical overview of all five selected glaciers, allowing users to compare their winter and summer mass balances simultaneously within the same 3D environment.

  The main visualization is a large, tilted, isometric map of Switzerland, with each glacier positioned according to its geographical coordinates. The glacier formations appear directly on the map, maintaining their relative geographical positions and a shared volumetric scale. Their sizes communicate differences in seasonal mass balance rather than the glaciers' actual physical dimensions.

  The map represents the horizontal zero-reference plane. Positive winter mass balances are visualized as white ice cubes extending above the plane, while negative summer mass balances are represented by blue water cubes extending below it. Both formations begin directly at the zero plane without gaps. The map should remain sufficiently transparent or visually simplified to make the negative formations visible beneath its surface.

  Glacier names appear as labels connected to their corresponding 3D formations, making it possible to identify and compare the five glaciers without individually selecting them.

  A historical timeline spans the bottom of the screen, allowing users to explore how the seasonal mass balances of all five glaciers change over time. A view-selection control at the top allows users to switch between the default mass-balance representation and other visualization modes that may be developed later.

  The full-screen view emphasizes geographical relationships, simultaneous comparison and historical change. Unlike Screen 06's Focus Mode, where one glacier is brought into the foreground and the others become blurred, this view presents all glaciers together without prioritizing a particular one.

- **Trigger & Response:** When users expand the Glacier Explorer window to its maximum size, the interface smoothly transitions into the full-screen view. The camera zooms out to reveal the entire map of Switzerland, while any previously focused glacier returns to its geographical position. The background blur disappears, allowing all five glaciers to become equally visible.

  Users can interact directly with the 3D map by horizontally dragging the cursor to rotate the scene through 360 degrees around the vertical axis. The camera maintains an elevated isometric viewing angle, and a reset control restores the default perspective.

  Clicking on a glacier activates Focus Mode, smoothly bringing that glacier into the foreground while the remaining glaciers and map become blurred and partially transparent. The selected glacier's name and detailed measurements become prominent. Users can return to the overview without resetting the selected historical year.

  The historical timeline remains visible at the bottom of the screen. Users can click individual years, drag the timeline playhead, scroll horizontally over the timeline, or use playback controls to move through the historical observations. Changing the year updates all five glaciers simultaneously, with their winter and summer cube formations smoothly growing or shrinking according to the corresponding metcocksurements. The annual net mass balance also updates.

  During timeline playback, the selected year advances chronologically and the glacier formations animate continuously between recorded observations. Years without available measurements must remain visibly unavailable rather than being displayed as zero. Users can pause playback at any point or manually select another year.

  A view-selection control allows users to switch between visualization modes. The initial mode is **Mass Balance View**, displaying the winter and summer cube formations. Additional modes may be introduced later and should not be implemented without their own specifications.

  Users can exit the full-screen view using a minimize control, returning to the smaller Glacier Explorer window while preserving the selected year, glacier selection and camera orientation.

- **Data:** Use the same validated GLAMOS datasets and calculations as Screen 06. Retrieve historical glacier mass-balance measurements from `data/massbalance_2025_r2025/massbalance_fixdate_2025_r2025.csv`, including glacier name, end date of observation, winter mass balance, summer mass balance, annual mass balance and glacier area.

  Use the same five selected glaciers: Grosser Aletschgletscher, Glacier de Corbassière, Rhonegletscher, Findelgletscher and Glacier d'Otemma.

  Calculate signed winter, summer and annual net water-equivalent volumes using `mass_balance_mm × glacier_area_km² × 1000`. Positive values extend above the map's zero-reference plane, while negative values extend below it. Both seasonal formations use the same cubic-metres-per-cube unit across all five glaciers.

  For geographical positioning, use the GLAMOS Swiss Glacier Inventory 2023 data from `data/inventory_sgi2023_r2026/SGI_2023_locations.shp`. Match the glaciers using their GLAMOS identifiers and convert their Swiss CH1903+ / LV95 coordinates (EPSG:2056) into the corresponding X/Z positions in the Three.js environment. Use a Swiss geographical boundary dataset to construct the simplified map of Switzerland.

  The map's outline and geographical coordinates determine the spatial placement of the glacier formations, while the mass-balance measurements determine their corresponding cube volumes. These two types of data must remain independent.

  The historical timeline should use a shared calendar range covering the relevant available observation periods. All glaciers respond to the same selected year, while missing measurements remain explicitly unavailable. Do not interpolate historical gaps or treat missing values as zero.

  The current GLAMOS CSV contains observations through 2025. Additional 2025/26 observations from `data/Annualbalance_Swissglaciers2026.pdf` may be integrated separately after validation, without combining measurements from different hydrological years.

- **States:**

  - **Full-Screen Overview:** The entire map of Switzerland is visible, with all five glaciers displayed in their geographical positions and their seasonal mass-balance formations shown on a shared volumetric scale.
  - **Historical Exploration:** The user selects or plays through historical years using the timeline, updating the winter and summer formations of all glaciers simultaneously.
  - **Glacier Focus:** The user selects an individual glacier, bringing it into the foreground while the other glaciers and map become visually subdued.
  - **Rotated View:** The user rotates the 3D map horizontally to inspect the glacier formations and their spatial relationships from different directions.
  - **Minimized View:** The full-screen explorer contracts back into the smaller window described in Screen 06, preserving the current interactive state.

- **Remarks:** The full-screen Glacier Explorer should use the same underlying Three.js scene, data and interaction system as Screen 06. Expanding or minimizing the window must not reload the visualization, reset the selected year or independently recreate the cube formations.

  All five glaciers must remain geographically positioned on the same map and use a consistent volumetric scale. Their apparent differences in size should result from the measured seasonal water-equivalent volumes rather than arbitrary visual adjustments.

  The map serves as the mathematical zero-reference plane for the seasonal formations. White ice cubes represent positive winter accumulation, while blue water cubes represent negative summer mass balance. The formations must originate directly at the plane, with positive and negative volumes extending in opposite directions. Both formations should remain visible from the default isometric viewing angle, including the summer formations beneath the map.

  The map should remain visually recognizable as Switzerland but sufficiently minimal to avoid distracting from the glacier data. Glacier labels should be connected to their formations and remain readable during camera rotation and changes in historical year.

  The timeline should extend across the bottom of the screen and act as the primary control for historical exploration. It must support clicking, dragging, horizontal scrolling, playback and pausing. All glaciers should update according to the same calendar year, with historical gaps clearly indicated.

  The view-selection control shown in the prototype should initially provide Mass Balance View only. It may later support additional representations, such as glacier area or ice thickness, once their data and interaction requirements have been defined.

  The full-screen overview and Focus Mode should feel like different camera and interface states within the same continuous 3D environment. Moving between them should use smooth spatial transitions rather than abrupt cuts.

  Preserve the 360-degree horizontal orbit interaction, the existing cube accumulation animations and the shared camera system. Camera rotation must not alter the geographical positions or relative volumetric scales of the glacier formations.

  The map is a geographical reference, not a representation of actual glacier thickness or elevation. Cube formations represent seasonal mass balance in cubic metres of water equivalent, rather than the glaciers' physical shapes or remaining ice volumes.

  Clearly display the selected historical year, visualization mode, glacier names, cube scale and data-source attribution. Missing observations must never be represented as zero, and measurements from different hydrological years must remain clearly distinguished.
