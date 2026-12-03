# Glacier Atlas — Project Instructions

## Scientific integrity

- Preserve validated GLAMOS data, calculations and provenance.
- Use fixed-date records keyed by glacier ID and end year. Preserve signed values and historical gaps. Keep the 2025/26 report separate.
- One cube = 500,000 m³ = 500 million litres.
- Keep cube dimensions fixed; towers use a 10×10 footprint.
- Use accurate partial fills and grid-aligned organic mountains.
- Distinguish ice stock, winter/summer balances and annual net balance. Never double-count.
- Display volumes in both m³ and litres. Keep exact values and units accessible in HTML.

## Design and interaction

- Preserve the dark, minimal editorial identity and working 3D mechanisms.
- Prioritize smooth, reversible scroll transitions and synchronized counters.
- Keep visualizations prominent, legends readable and controls accessible.
- Avoid generic dashboard styling and unnecessary UI.
- Keep the data overview in greyscale with one accent.

## Workflow

- Use Vite, vanilla JavaScript, D3 and Three.js. Keep calculations and validation independent of the browser and renderers.
- Preserve original files in `data/` and `screens/`. Treat sketches and screen specs as provisional design references.
- Make targeted changes within the approved scope and preserve working functionality.
- Inspect only relevant files and avoid unnecessary research.
- Run relevant tests and the production build for code changes. Verify affected visuals in the browser when possible.
- Never claim unperformed verification.
- Never commit or push without permission.
- Keep final reports concise.
