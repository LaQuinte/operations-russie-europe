const DOMAINS = {
  MILITAIRE: { color: "#d62728", label: "Militaire" },
  CYBER: { color: "#9467bd", label: "Cyber" },
  MARITIME_INFRA: { color: "#1f77b4", label: "Maritime / Infra" },
  AERIEN_GNSS: { color: "#ff7f0e", label: "Aérien / GNSS" },
  INFORMATION: { color: "#8c564b", label: "Information" },
  AGENT_COVERT: { color: "#2ca02c", label: "Agent covert" },
};

const ATTRIBUTION_LABELS = {
  justice: "Établi par la justice",
  officiel: "Attribution officielle",
  faisceau_d_indices: "Faisceau d'indices",
  dispute: "Attribution contestée",
};

const ZONE_LABELS = {
  conflict: "Zone de conflit actif",
  third_country: "Pays tiers hors UE/OTAN",
  nato_eu: "Espace UE/OTAN",
};

const map = L.map("map").setView([52, 20], 4);

const esriBase = L.tileLayer(
  "https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}",
  { attribution: "Tuiles © Esri — Source: USGS, Esri, TANA, NOAA", maxZoom: 16 }
).addTo(map);
const esriRef = L.tileLayer(
  "https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Reference/MapServer/tile/{z}/{y}/{x}",
  { maxZoom: 16 }
).addTo(map);

const osm = L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
  attribution: "© OpenStreetMap",
  maxZoom: 19,
});
osm.on("tileload", (e) => e.tile.classList.add("osm-dark"));

const darkMode = { enabled: true };
function setBasemap(mode) {
  const esriActive = mode === "esri";
  document.getElementById("btn-basemap-esri").classList.toggle("active", esriActive);
  document.getElementById("btn-basemap-osm").classList.toggle("active", !esriActive);
  if (esriActive && !darkMode.enabled) {
    map.removeLayer(osm);
    esriBase.addTo(map);
    esriRef.addTo(map);
  } else if (!esriActive && darkMode.enabled) {
    map.removeLayer(esriBase);
    map.removeLayer(esriRef);
    osm.addTo(map);
  }
  darkMode.enabled = esriActive;
}

const layerGroup = L.layerGroup().addTo(map);
const markersById = {};
let lastIncidents = [];

function scoreColor(score) {
  if (score >= 8) return "#8b0000";
  if (score >= 6) return "#d62728";
  if (score >= 4) return "#f39c12";
  return "#f1c40f";
}

function circleMarker(feature) {
  const s = feature.properties.score;
  return L.circleMarker(feature.properties.coords, {
    radius: 6 + s * 1.25,
    color: "#333",
    weight: 1,
    fillColor: scoreColor(s),
    fillOpacity: 0.75,
  });
}

function refreshIcons() {
  if (window.lucide) lucide.createIcons();
}

function tile(label, icon, value, extra) {
  return `<div class="tile ${extra || ""}">`
    + `<div class="tile-label"><i data-lucide="${icon}"></i>${label}</div>`
    + `<div class="tile-value ${extra === "full" ? "mono" : ""}">${value}</div></div>`;
}

function openDetail(id) {
  const i = lastIncidents.incidents.find((x) => x.id === id);
  if (!i) return;
  const c = i.components;
  const calc = c
    ? `2 + zone ${c.W_zone} + humain ${c.W_humain} + escalade ${c.W_escalade}`
      + ` = ${Math.min(10, 2 + c.W_zone + c.W_humain + c.W_escalade)} × ${c.attribution_multiplier} (confiance)`
    : "—";
  const human = i.dead
    ? `${i.dead.toLocaleString("fr-FR")} mort(s)`
    : i.wounded
      ? `${i.wounded.toLocaleString("fr-FR")} blessé(s)`
      : i.critical_damage ? "dégâts critiques" : "aucune victime";
  const sources = (i.sources || [])
    .map((s) => `<a href="${s.url}" target="_blank" rel="noopener"><i data-lucide="external-link"></i>${s.publisher}</a>`)
    .join("");
  const escalations = (i.escalations || []).length
    ? tile(`Escalade (${i.escalations.length})`, "alert-triangle", i.escalations.join(", "), "full")
    : "";

  document.getElementById("d-kicker").textContent = `${i.occurred_at} · ${i.country}`;
  document.getElementById("d-title").textContent = i.title;
  document.getElementById("d-body").innerHTML = `
    <div class="score-badges">
      <span class="score-pill" style="background:${scoreColor(i.score)}"><i data-lucide="activity"></i>Europe ${i.score.toFixed(2)} / 10</span>
      <span class="score-pill" style="background:${scoreColor(i.absolute_score)}"><i data-lucide="scale"></i>Absolue ${i.absolute_score.toFixed(2)} / 10</span>
    </div>
    <div class="tile-grid">
      ${tile("Domaine", "layers", DOMAINS[i.domain]?.label || i.domain)}
      ${tile("Typologie", "crosshair", i.method)}
      ${tile("Zone", "map-pin", ZONE_LABELS[i.zone] || i.zone)}
      ${tile("Fiabilité", "shield", ATTRIBUTION_LABELS[i.attribution] || i.attribution)}
      ${tile("Bilan humain", "skull", human, i.dead ? "full red" : "full")}
      ${tile("Coordonnées", "compass", `${i.lat.toFixed(4)}° N, ${i.lon.toFixed(4)}° E`, "full")}
      ${escalations}
    </div>
    <div class="tile full">
      <div class="tile-label"><i data-lucide="file-text"></i>Analyse</div>
      <p class="tile-desc">${i.description}</p>
    </div>
    <div class="tile full">
      <div class="tile-label"><i data-lucide="calculator"></i>Détail du calcul</div>
      <div class="tile-calc">${calc}</div>
    </div>
    ${sources ? `<div class="tile full"><div class="tile-label"><i data-lucide="link-2"></i>Sources</div><div class="sources-list">${sources}</div></div>` : ""}`;
  refreshIcons();
  document.getElementById("detail-drawer").classList.add("open");
}

function closeDetail() {
  document.getElementById("detail-drawer").classList.remove("open");
}

function readFilters() {
  const params = new URLSearchParams();
  const domain = document.getElementById("f-domain").value;
  const zone = document.getElementById("f-zone").value;
  const attribution = document.getElementById("f-attribution").value;
  const minScore = document.getElementById("f-score").value;
  const since = document.getElementById("f-since").value;
  const q = document.getElementById("f-search").value.trim();
  const lethal = document.getElementById("f-lethal").checked;
  if (domain) params.set("domain", domain);
  if (zone) params.set("zone", zone);
  if (attribution) params.set("attribution", attribution);
  if (minScore > 0) params.set("min_score", minScore);
  if (since) params.set("since", since + "-01-01");
  if (q) params.set("q", q);
  if (lethal) params.set("has_deaths", "true");
  return params;
}

function renderKpis(list) {
  const incidents = list.incidents;
  const deaths = incidents.reduce((acc, i) => acc + (i.dead || 0), 0);
  const wounded = incidents.reduce((acc, i) => acc + (i.wounded || 0), 0);
  const avg = incidents.length
    ? (incidents.reduce((acc, i) => acc + i.score, 0) / incidents.length).toFixed(1)
    : "0.0";
  const max = incidents.length ? Math.max(...incidents.map((i) => i.score)).toFixed(1) : "0.0";
  document.getElementById("kpis").innerHTML = `
    <div class="kpi-tile"><span class="kpi-label">Filtrés</span><span class="kpi-value">${list.count}</span></div>
    <div class="kpi-tile red"><span class="kpi-label">Décès / Blessés</span><span class="kpi-value">${deaths.toLocaleString("fr-FR")} / ${wounded.toLocaleString("fr-FR")}</span></div>
    <div class="kpi-tile purple"><span class="kpi-label">Gravité moy.</span><span class="kpi-value">${avg} / 10</span></div>
    <div class="kpi-tile amber"><span class="kpi-label">Gravité max</span><span class="kpi-value">${max} / 10</span></div>`;
}

function renderIncidentList(list) {
  const container = document.getElementById("incident-list");
  const count = document.getElementById("list-count");
  container.innerHTML = "";
  count.textContent = `${list.count} entrée(s)`;
  if (!list.incidents.length) {
    container.innerHTML = `<div class="list-empty">Aucun incident ne correspond aux critères.</div>`;
    return;
  }
  list.incidents.forEach((i) => {
    const item = document.createElement("div");
    item.className = "incident-item";
    const zone = i.zone === "nato_eu" ? `<span class="chip zone">${ZONE_LABELS[i.zone]}</span>` : "";
    const deaths = i.dead
      ? `<span class="chip deaths">${i.dead.toLocaleString("fr-FR")} mort(s)</span>`
      : "";
    item.innerHTML = `
      <div class="incident-date">${i.occurred_at} · ${i.country}</div>
      <div class="incident-title">${i.title}</div>
      <div class="incident-chips">
        <span class="chip">${DOMAINS[i.domain]?.label || i.domain}</span>
        ${zone}${deaths}
      </div>
      <span class="incident-score" style="background:${scoreColor(i.score)}">G ${i.score.toFixed(1)}</span>`;
    item.addEventListener("click", () => {
      container.querySelectorAll(".incident-item.active").forEach((el) => el.classList.remove("active"));
      item.classList.add("active");
      document.getElementById("filters").classList.remove("open");
      focusIncident(i.id);
    });
    container.appendChild(item);
  });
}

function focusIncident(id) {
  const layer = markersById[id];
  if (!layer) return;
  map.flyTo(layer.getLatLng(), Math.max(map.getZoom(), 6), { duration: 0.8 });
  openDetail(id);
}

async function load() {
  const params = readFilters();

  layerGroup.clearLayers();
  for (const key of Object.keys(markersById)) delete markersById[key];
  const res = await fetch("/api/incidents/geojson?" + params.toString());
  const geo = await res.json();
  const list = await (await fetch("/api/incidents?" + params.toString())).json();
  lastIncidents = list;

  L.geoJSON(geo, {
    pointToLayer: (feature, latlng) => {
      feature.properties.coords = latlng;
      feature.properties.sources = list.incidents.find((i) => i.id === feature.properties.id)?.sources || [];
      return circleMarker(feature);
    },
    onEachFeature: (feature, layer) => {
      markersById[feature.properties.id] = layer;
      layer.on("click", () => openDetail(feature.properties.id));
    },
  }).addTo(layerGroup);

  renderKpis(list);
  renderIncidentList(list);

  const byDomain = {};
  list.incidents.forEach((i) => (byDomain[i.domain] = (byDomain[i.domain] || 0) + 1));
  document.getElementById("legend").innerHTML =
    Object.entries(DOMAINS)
      .map(([k, v]) => `<span><i style="background:${v.color}"></i>${v.label}${byDomain[k] ? ` (${byDomain[k]})` : ""}</span>`)
      .join("");
}

function applyPreset(name) {
  document.getElementById("f-domain").value = "";
  document.getElementById("f-zone").value = "";
  document.getElementById("f-attribution").value = "";
  document.getElementById("f-score").value = 0;
  document.getElementById("f-score-val").textContent = "0";
  document.getElementById("f-lethal").checked = false;
  document.getElementById("f-search").value = "";

  if (name === "eu-nato") {
    document.getElementById("f-zone").value = "nato_eu";
    document.getElementById("f-score").value = 4;
    document.getElementById("f-score-val").textContent = "4";
  } else if (name === "lethal") {
    document.getElementById("f-lethal").checked = true;
  } else if (name === "gru-fsb") {
    document.getElementById("f-search").value = "GRU";
  } else if (name === "air") {
    document.getElementById("f-domain").value = "MILITAIRE";
  }
  load();
}

function exportJson() {
  const blob = new Blob([JSON.stringify(lastIncidents, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `operations-russie-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  URL.revokeObjectURL(url);
}

async function initFilters() {
  Object.entries(DOMAINS).forEach(([k, v]) => {
    document.getElementById("f-domain").add(new Option(v.label, k));
  });
  Object.entries(ZONE_LABELS).forEach(([k, v]) => {
    document.getElementById("f-zone").add(new Option(v, k));
  });
  Object.entries(ATTRIBUTION_LABELS).forEach(([k, v]) => {
    document.getElementById("f-attribution").add(new Option(v, k));
  });

  document.getElementById("f-score").addEventListener("input", (e) => {
    document.getElementById("f-score-val").textContent = e.target.value;
  });

  ["f-domain", "f-zone", "f-attribution", "f-score", "f-since", "f-lethal"].forEach((id) =>
    document.getElementById(id).addEventListener("change", load)
  );

  let searchTimer = null;
  document.getElementById("f-search").addEventListener("input", () => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(load, 300);
  });

  document.querySelectorAll("#presets button").forEach((btn) =>
    btn.addEventListener("click", () => applyPreset(btn.dataset.preset))
  );

  document.getElementById("btn-basemap-esri").addEventListener("click", () => setBasemap("esri"));
  document.getElementById("btn-basemap-osm").addEventListener("click", () => setBasemap("osm"));
  document.getElementById("btn-reset-view").addEventListener("click", () => map.setView([52, 20], 4));
  document.getElementById("btn-toggle-sidebar").addEventListener("click", () =>
    document.getElementById("filters").classList.toggle("open")
  );

  document.getElementById("btn-close-drawer").addEventListener("click", closeDetail);
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") closeDetail();
  });

  document.getElementById("f-export").addEventListener("click", exportJson);

  document.getElementById("f-reset").addEventListener("click", () => {
    ["f-domain", "f-zone", "f-attribution"].forEach((id) => (document.getElementById(id).value = ""));
    document.getElementById("f-score").value = 0;
    document.getElementById("f-score-val").textContent = "0";
    document.getElementById("f-lethal").checked = false;
    document.getElementById("f-search").value = "";
    document.getElementById("f-since").value = 2010;
    load();
  });
}

initFilters().then(() => {
  refreshIcons();
  load();
});
