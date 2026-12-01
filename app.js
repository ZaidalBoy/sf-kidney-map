(() => {
  "use strict";

  const MEASURES = {
    kidney_2023: {
      key: "kidney_2023",
      title: "Chronic Kidney Disease (Adults 18+)",
      shortTitle: "Chronic Kidney Disease",
      sub: "Crude prevalence (%) · PLACES 2023 release (2021 BRFSS)",
      palette: ["#fef0d9", "#fdcc8a", "#fc8d59", "#e34a33", "#990000"],
      accent: "#b4432c",
      caveat:
        '<strong>Dataset note:</strong> CDC discontinued the Chronic Kidney Disease (<code>KIDNEY</code>) measure starting in PLACES 2024. This layer shows the latest available ZCTA-level estimates (<strong>PLACES 2023 release</strong>, modeled from 2021 BRFSS self-reported diagnoses). Toggle to Diabetes or High Blood Pressure for <strong>PLACES 2025</strong> (2023 BRFSS) data.',
    },
    diabetes_2025: {
      key: "diabetes_2025",
      title: "Diagnosed Diabetes (Adults 18+)",
      shortTitle: "Diagnosed Diabetes",
      sub: "Crude prevalence (%) · PLACES 2025 release (2023 BRFSS)",
      palette: ["#edf8fb", "#b2e2e2", "#66c2a4", "#2ca25f", "#006d2c"],
      accent: "#0f6e78",
      caveat:
        '<strong>Latest active data:</strong> Diagnosed Diabetes from the <strong>CDC PLACES 2025 release</strong> (2023 BRFSS). Diabetes is one of the primary upstream drivers of Chronic Kidney Disease.',
    },
    bphigh_2025: {
      key: "bphigh_2025",
      title: "High Blood Pressure (Adults 18+)",
      shortTitle: "High Blood Pressure",
      sub: "Crude prevalence (%) · PLACES 2025 release (2023 BRFSS)",
      palette: ["#feebe2", "#fbb4b9", "#f768a1", "#c51b8a", "#7a0177"],
      accent: "#8b2e4d",
      caveat:
        '<strong>Latest active data:</strong> High Blood Pressure (hypertension) from the <strong>CDC PLACES 2025 release</strong> (2023 BRFSS). Alongside diabetes, hypertension is a leading risk factor for Chronic Kidney Disease.',
    },
  };

  const state = {
    geojson: null,
    activeMeasure: "kidney_2023",
    selectedZcta: "94108",
    hoveredZcta: null,
    showLabels: true,
    searchQuery: "",
    sortBy: "desc",
    mapMode: "leaflet",
    leafletMap: null,
    geoLayer: null,
    labelMarkers: [],
  };

  const els = {
    measureBtns: Array.from(document.querySelectorAll(".measure-btn")),
    caveatText: document.getElementById("caveat-text"),
    layerTitle: document.getElementById("active-layer-title"),
    layerSub: document.getElementById("active-layer-sub"),
    toggleLabelsBtn: document.getElementById("btn-toggle-labels"),
    resetViewBtn: document.getElementById("btn-reset-view"),
    leafletContainer: document.getElementById("leaflet-map"),
    svgFallback: document.getElementById("svg-fallback"),
    hoverPill: document.getElementById("hover-pill"),
    legendRange: document.getElementById("legend-range"),
    legendRamp: document.getElementById("legend-ramp"),
    legendTicks: document.getElementById("legend-ticks"),
    statSfAvg: document.getElementById("stat-sf-avg"),
    statSfRange: document.getElementById("stat-sf-range"),
    statSfCount: document.getElementById("stat-sf-count"),
    detailZip: document.getElementById("detail-zip"),
    detailNeighborhood: document.getElementById("detail-neighborhood"),
    detailPop: document.getElementById("detail-pop"),
    detailMeasureName: document.getElementById("detail-measure-name"),
    detailValue: document.getElementById("detail-value"),
    detailCi: document.getElementById("detail-ci"),
    detailEstCount: document.getElementById("detail-est-count"),
    crossCkd: document.getElementById("cross-ckd"),
    crossDm: document.getElementById("cross-dm"),
    crossBp: document.getElementById("cross-bp"),
    zipSearch: document.getElementById("zip-search"),
    sortSelect: document.getElementById("sort-select"),
    zctaList: document.getElementById("zcta-list"),
  };

  function getMetric(feature, measureKey = state.activeMeasure) {
    return feature?.properties?.metrics?.[measureKey] || null;
  }

  function getRange(measureKey = state.activeMeasure) {
    const vals = state.geojson.features
      .map((f) => getMetric(f, measureKey)?.value)
      .filter((v) => typeof v === "number");
    const min = Math.min(...vals);
    const max = Math.max(...vals);
    return { min, max };
  }

  function getColorForValue(value, min, max, palette) {
    if (typeof value !== "number" || max === min) return palette[2];
    const ratio = Math.max(0, Math.min(0.9999, (value - min) / (max - min)));
    const idx = Math.floor(ratio * palette.length);
    return palette[idx];
  }

  function formatNumber(n) {
    return typeof n === "number" ? n.toLocaleString("en-US") : "--";
  }

  function formatPct(n) {
    return typeof n === "number" ? `${n.toFixed(1)}%` : "--";
  }

  function getAdultPop(feature) {
    const p = feature.properties;
    return p.adult_pop_18plus || p.total_pop || 0;
  }

  function updateSummaryStats() {
    const features = state.geojson.features;
    let popSum = 0;
    let weightedSum = 0;
    let min = Infinity;
    let max = -Infinity;

    for (const f of features) {
      const m = getMetric(f);
      if (!m) continue;
      const pop = getAdultPop(f);
      weightedSum += (m.value / 100) * pop;
      popSum += pop;
      if (m.value < min) min = m.value;
      if (m.value > max) max = m.value;
    }

    const avg = popSum > 0 ? (weightedSum / popSum) * 100 : 0;
    els.statSfAvg.textContent = `${avg.toFixed(2)}%`;
    els.statSfRange.textContent = `${min.toFixed(1)}–${max.toFixed(1)}%`;
    els.statSfCount.textContent = `~${formatNumber(Math.round(weightedSum))}`;
  }

  function updateLegend() {
    const cfg = MEASURES[state.activeMeasure];
    const { min, max } = getRange();
    els.legendRange.textContent = `${min.toFixed(1)}% – ${max.toFixed(1)}%`;

    els.legendRamp.innerHTML = cfg.palette
      .map((color) => `<span style="background:${color}"></span>`)
      .join("");

    const mid = (min + max) / 2;
    els.legendTicks.innerHTML = `
      <span>${min.toFixed(1)}%</span>
      <span>${mid.toFixed(1)}%</span>
      <span>${max.toFixed(1)}%</span>
    `;
  }

  function updateDetailCard() {
    const feature = state.geojson.features.find(
      (f) => f.properties.zcta === state.selectedZcta
    );
    if (!feature) return;

    const p = feature.properties;
    const m = getMetric(feature);
    const cfg = MEASURES[state.activeMeasure];
    const adultPop = getAdultPop(feature);

    els.detailZip.textContent = p.zcta;
    els.detailNeighborhood.textContent = p.neighborhood;
    els.detailPop.textContent = `${formatNumber(adultPop)} adults (18+)`;
    els.detailMeasureName.textContent = cfg.shortTitle;

    if (m) {
      els.detailValue.textContent = formatPct(m.value);
      els.detailValue.style.color = cfg.accent;
      els.detailCi.textContent = `95% CI: ${m.low_ci.toFixed(1)}–${m.high_ci.toFixed(1)}%`;
      els.detailEstCount.textContent = `~${formatNumber(Math.round((m.value / 100) * adultPop))} adults`;
    }

    const ckd = getMetric(feature, "kidney_2023");
    const dm = getMetric(feature, "diabetes_2025");
    const bp = getMetric(feature, "bphigh_2025");
    els.crossCkd.textContent = ckd ? formatPct(ckd.value) : "--";
    els.crossDm.textContent = dm ? formatPct(dm.value) : "--";
    els.crossBp.textContent = bp ? formatPct(bp.value) : "--";
  }

  function updateRankingList() {
    const cfg = MEASURES[state.activeMeasure];
    const { min, max } = getRange();
    const q = state.searchQuery.trim().toLowerCase();

    const filtered = state.geojson.features.filter((f) => {
      if (!q) return true;
      const p = f.properties;
      return (
        p.zcta.includes(q) ||
        p.neighborhood.toLowerCase().includes(q)
      );
    });

    filtered.sort((a, b) => {
      if (state.sortBy === "zip") {
        return a.properties.zcta.localeCompare(b.properties.zcta);
      }
      const va = getMetric(a)?.value ?? 0;
      const vb = getMetric(b)?.value ?? 0;
      return state.sortBy === "asc" ? va - vb : vb - va;
    });

    els.zctaList.innerHTML = filtered
      .map((f) => {
        const p = f.properties;
        const m = getMetric(f);
        const val = m ? m.value : 0;
        const widthPct = max > 0 ? Math.max(6, (val / max) * 100) : 0;
        const selectedClass = p.zcta === state.selectedZcta ? " is-selected" : "";
        return `
          <button
            type="button"
            class="zcta-row${selectedClass}"
            data-zcta="${p.zcta}"
            role="listitem"
          >
            <span class="row-zip mono">${p.zcta}</span>
            <span class="row-mid">
              <span class="row-name" title="${p.neighborhood}">${p.neighborhood}</span>
              <span class="row-bar-track">
                <span class="row-bar-fill" style="width:${widthPct.toFixed(1)}%;background:${cfg.accent};"></span>
              </span>
            </span>
            <span class="row-val mono">${formatPct(val)}</span>
          </button>
        `;
      })
      .join("");
  }

  function showHoverPill(feature) {
    if (!feature) {
      els.hoverPill.hidden = true;
      return;
    }
    const p = feature.properties;
    const m = getMetric(feature);
    const cfg = MEASURES[state.activeMeasure];
    els.hoverPill.querySelector(".hover-zip").textContent = `${p.zcta} · ${p.neighborhood}`;
    els.hoverPill.querySelector(".hover-metric").textContent = m
      ? `${cfg.shortTitle}: ${m.value.toFixed(1)}% (95% CI ${m.low_ci.toFixed(1)}–${m.high_ci.toFixed(1)}%)`
      : "No data";
    els.hoverPill.hidden = false;
  }

  function styleFeature(feature) {
    const cfg = MEASURES[state.activeMeasure];
    const { min, max } = getRange();
    const m = getMetric(feature);
    const zcta = feature.properties.zcta;
    const isSelected = zcta === state.selectedZcta;
    const isHovered = zcta === state.hoveredZcta;

    return {
      fillColor: getColorForValue(m?.value, min, max, cfg.palette),
      weight: isSelected ? 2.8 : isHovered ? 2 : 1,
      opacity: 1,
      color: isSelected ? "#14181c" : isHovered ? "#2c3136" : "#ffffff",
      fillOpacity: isSelected ? 0.88 : 0.78,
    };
  }

  function initLeafletMap() {
    const map = L.map("leaflet-map", {
      center: [37.764, -122.438],
      zoom: 12.25,
      zoomSnap: 0.25,
      minZoom: 11,
      maxZoom: 16,
      zoomControl: true,
    });

    L.tileLayer(
      "https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}",
      {
        attribution: "Tiles &copy; Esri &mdash; Esri, DeLorme, NAVTEQ",
        maxZoom: 16,
      }
    ).addTo(map);

    map.on("zoomend", () => {
      if (state.showLabels) renderLeafletLabels();
    });

    state.leafletMap = map;
    renderLeafletLayer();
  }

  function renderLeafletLabels() {
    if (!state.leafletMap) return;
    for (const marker of state.labelMarkers) {
      state.leafletMap.removeLayer(marker);
    }
    state.labelMarkers = [];
    if (!state.showLabels) return;

    const zoom = state.leafletMap.getZoom();
    const microZips = new Set(["94104", "94105", "94111"]);

    for (const feature of state.geojson.features) {
      const z = feature.properties.zcta;
      if (zoom < 13 && microZips.has(z)) continue;
      const [lat, lon] = feature.properties.centroid;
      const marker = L.marker([lat, lon], {
        interactive: false,
        icon: L.divIcon({
          className: "zip-map-label",
          html: z,
          iconSize: [40, 14],
          iconAnchor: [20, 7],
        }),
      }).addTo(state.leafletMap);
      state.labelMarkers.push(marker);
    }
  }

  function renderLeafletLayer() {
    if (!state.leafletMap) return;

    if (state.geoLayer) {
      state.leafletMap.removeLayer(state.geoLayer);
    }

    state.geoLayer = L.geoJSON(state.geojson, {
      style: styleFeature,
      onEachFeature: (feature, layer) => {
        layer.on({
          mouseover: (e) => {
            state.hoveredZcta = feature.properties.zcta;
            e.target.setStyle(styleFeature(feature));
            e.target.bringToFront();
            showHoverPill(feature);
          },
          mouseout: (e) => {
            state.hoveredZcta = null;
            state.geoLayer.resetStyle(e.target);
            showHoverPill(null);
          },
          click: () => {
            selectZcta(feature.properties.zcta, false);
          },
        });
      },
    }).addTo(state.leafletMap);

    renderLeafletLabels();
  }

  function renderSvgFallback() {
    els.leafletContainer.hidden = true;
    els.svgFallback.hidden = false;

    const features = state.geojson.features;
    let minLon = Infinity, maxLon = -Infinity, minLat = Infinity, maxLat = -Infinity;
    for (const f of features) {
      const rings = f.geometry.type === "Polygon" ? f.geometry.coordinates : f.geometry.coordinates.flat();
      for (const ring of rings) {
        for (const [lon, lat] of ring) {
          if (lon < minLon) minLon = lon;
          if (lon > maxLon) maxLon = lon;
          if (lat < minLat) minLat = lat;
          if (lat > maxLat) maxLat = lat;
        }
      }
    }

    const width = 800;
    const height = 600;
    const pad = 28;
    const cosLat = Math.cos(((minLat + maxLat) / 2) * (Math.PI / 180));
    const spanX = (maxLon - minLon) * cosLat;
    const spanY = maxLat - minLat;
    const scale = Math.min((width - pad * 2) / spanX, (height - pad * 2) / spanY);
    const offsetX = (width - spanX * scale) / 2;
    const offsetY = (height - spanY * scale) / 2;

    const project = ([lon, lat]) => [
      offsetX + (lon - minLon) * cosLat * scale,
      height - offsetY - (lat - minLat) * scale,
    ];

    const cfg = MEASURES[state.activeMeasure];
    const { min, max } = getRange();

    const paths = features
      .map((f) => {
        const rings = f.geometry.type === "Polygon" ? f.geometry.coordinates : f.geometry.coordinates.flat();
        const d = rings
          .map((ring) =>
            ring
              .map((pt, idx) => {
                const [x, y] = project(pt);
                return `${idx === 0 ? "M" : "L"}${x.toFixed(1)},${y.toFixed(1)}`;
              })
              .join(" ") + " Z"
          )
          .join(" ");

        const m = getMetric(f);
        const fill = getColorForValue(m?.value, min, max, cfg.palette);
        const isSelected = f.properties.zcta === state.selectedZcta;
        return `<path
          d="${d}"
          data-zcta="${f.properties.zcta}"
          fill="${fill}"
          fill-opacity="${isSelected ? "0.92" : "0.82"}"
          stroke="${isSelected ? "#14181c" : "#ffffff"}"
          stroke-width="${isSelected ? "2.4" : "1"}"
          style="cursor:pointer"
        />`;
      })
      .join("");

    const labels = state.showLabels
      ? features
          .map((f) => {
            const [lat, lon] = f.properties.centroid;
            const [x, y] = project([lon, lat]);
            return `<text x="${x.toFixed(1)}" y="${y.toFixed(1)}" text-anchor="middle" dominant-baseline="central" font-family="IBM Plex Mono, monospace" font-size="10" font-weight="600" fill="#17191c" stroke="rgba(255,255,255,0.85)" stroke-width="2.5" paint-order="stroke" pointer-events="none">${f.properties.zcta}</text>`;
          })
          .join("")
      : "";

    els.svgFallback.innerHTML = `<svg viewBox="0 0 ${width} ${height}" role="img" aria-label="San Francisco ZCTA map">${paths}${labels}</svg>`;

    els.svgFallback.querySelectorAll("path[data-zcta]").forEach((pathEl) => {
      const zcta = pathEl.getAttribute("data-zcta");
      const feature = features.find((f) => f.properties.zcta === zcta);
      pathEl.addEventListener("mouseenter", () => showHoverPill(feature));
      pathEl.addEventListener("mouseleave", () => showHoverPill(null));
      pathEl.addEventListener("click", () => selectZcta(zcta, false));
    });
  }

  function renderMap() {
    if (state.mapMode === "leaflet") {
      renderLeafletLayer();
    } else {
      renderSvgFallback();
    }
  }

  function selectZcta(zcta, flyTo = true) {
    state.selectedZcta = zcta;
    updateDetailCard();
    updateRankingList();
    renderMap();

    if (flyTo && state.mapMode === "leaflet" && state.leafletMap) {
      const feature = state.geojson.features.find((f) => f.properties.zcta === zcta);
      if (feature) {
        const [lat, lon] = feature.properties.centroid;
        state.leafletMap.panTo([lat, lon], { animate: true });
      }
    }
  }

  function setMeasure(measureKey) {
    state.activeMeasure = measureKey;
    const cfg = MEASURES[measureKey];

    els.measureBtns.forEach((btn) => {
      btn.classList.toggle("is-active", btn.dataset.measure === measureKey);
    });

    els.caveatText.innerHTML = cfg.caveat;
    els.layerTitle.textContent = cfg.title;
    els.layerSub.textContent = cfg.sub;

    updateSummaryStats();
    updateLegend();
    updateDetailCard();
    updateRankingList();
    renderMap();
  }

  function bindEvents() {
    els.measureBtns.forEach((btn) => {
      btn.addEventListener("click", () => setMeasure(btn.dataset.measure));
    });

    els.toggleLabelsBtn.addEventListener("click", () => {
      state.showLabels = !state.showLabels;
      els.toggleLabelsBtn.setAttribute("aria-pressed", String(state.showLabels));
      els.toggleLabelsBtn.textContent = `ZIP Labels: ${state.showLabels ? "On" : "Off"}`;
      renderMap();
    });

    els.resetViewBtn.addEventListener("click", () => {
      if (state.mapMode === "leaflet" && state.leafletMap) {
        state.leafletMap.setView([37.76, -122.442], 12, { animate: true });
      }
    });

    els.zipSearch.addEventListener("input", (e) => {
      state.searchQuery = e.target.value;
      updateRankingList();
    });

    els.sortSelect.addEventListener("change", (e) => {
      state.sortBy = e.target.value;
      updateRankingList();
    });

    els.zctaList.addEventListener("click", (e) => {
      const row = e.target.closest(".zcta-row[data-zcta]");
      if (!row) return;
      selectZcta(row.dataset.zcta, true);
    });
  }

  async function init() {
    try {
      const resp = await fetch("data/sf_health_zcta.geojson");
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      state.geojson = await resp.json();

      bindEvents();

      if (typeof window.L !== "undefined") {
        state.mapMode = "leaflet";
        initLeafletMap();
      } else {
        state.mapMode = "svg";
      }

      setMeasure(state.activeMeasure);
    } catch (err) {
      console.error("Failed to load SF health GeoJSON:", err);
      els.caveatText.textContent =
        "Unable to load the static GeoJSON snapshot. If opening locally via file://, serve the directory with a local web server (e.g., python3 -m http.server).";
    }
  }

  init();
})();
