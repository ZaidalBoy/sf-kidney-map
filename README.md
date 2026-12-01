# San Francisco Kidney & Cardiometabolic Health Atlas

An interactive ZIP Code (ZCTA) prevalence heatmap for San Francisco, CA using static snapshots from **CDC PLACES** (`data.cdc.gov`) and **US Census TIGERweb** 2020 ZCTA boundaries.

## Included Layers

- **Chronic Kidney Disease (`KIDNEY`)** — **CDC PLACES 2023 Release** ([`9umn-c3jf`](https://data.cdc.gov/500-Cities-Places/PLACES-Local-Data-for-Better-Health-ZCTA-Data-2023/9umn-c3jf)), modeled from 2021 BRFSS data.
  > **Note:** CDC discontinued the `KIDNEY` measure starting in the PLACES 2024 release, so 2023 is the latest ZCTA-level release available.
- **Diagnosed Diabetes (`DIABETES`)** — **CDC PLACES 2025 Release** ([`qnzd-25i4`](https://data.cdc.gov/500-Cities-Places/PLACES-Local-Data-for-Better-Health-ZCTA-Data-2025/qnzd-25i4)), modeled from 2023 BRFSS data.
- **High Blood Pressure (`BPHIGH`)** — **CDC PLACES 2025 Release** ([`qnzd-25i4`](https://data.cdc.gov/500-Cities-Places/PLACES-Local-Data-for-Better-Health-ZCTA-Data-2025/qnzd-25i4)), modeled from 2023 BRFSS data.

## Refreshing the Static Snapshot

Run the included Python script (uses Python 3 standard library only):

```bash
python3 scripts/refresh_data.py
```

This fetches the 27 San Francisco ZCTAs (`94102`–`94158`) from `data.cdc.gov` and US Census TIGERweb and writes `data/sf_health_zcta.geojson`.

## Local Preview

```bash
python3 -m http.server 8000
```

Then open `http://localhost:8000`.

## GitHub Pages Hosting

This site is 100% static (`index.html`, `styles.css`, `app.js`, `data/sf_health_zcta.geojson`, `.nojekyll`) and can be served directly from the `main` branch via **Settings → Pages → Deploy from a branch**.
