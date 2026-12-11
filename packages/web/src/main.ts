import L from "leaflet";
import Chart from "chart.js/auto";
import { createIcons } from "lucide";
import "leaflet/dist/leaflet.css";
import "./style.css";

interface Components {
  W_zone: number;
  W_humain: number;
  W_escalade: number;
  attribution_multiplier: number;
}

interface SourceRef {
  url: string;
  publisher: string;
  title?: string | null;
}

interface Incident {
  id: string;
  title: string;
  description: string;
  occurred_at: string;
  country: string;
  lat: number;
  lon: number;
  domain: string;
  method: string;
  zone: string;
  dead: number;
  wounded: number;
  critical_damage: boolean;
  escalations: string[];
  attribution: string;
  actor: string | null;
  treaties: string[];
  trajectory: [number, number][] | null;
  score: number;
  absolute_score: number;
  components: Components;
  sources: SourceRef[];
}

interface IncidentList {
  count: number;
  incidents: Incident[];
}

interface IncidentFeatureProps extends Incident {
  coords?: L.LatLng;
}

interface IncidentFeature extends GeoJSON.Feature<
  GeoJSON.Geometry,
  IncidentFeatureProps
> {}

const DOMAINS: Record<string, { color: string; label: string }> = {
  MILITAIRE: { color: "#d62728", label: "Militaire" },
  CYBER: { color: "#9467bd", label: "Cyber" },
  MARITIME_INFRA: { color: "#1f77b4", label: "Maritime / Infra" },
  AERIEN_GNSS: { color: "#ff7f0e", label: "Aérien / GNSS" },
  INFORMATION: { color: "#8c564b", label: "Information" },
  AGENT_COVERT: { color: "#2ca02c", label: "Agent covert" },
};

const ATTRIBUTION_LABELS: Record<string, string> = {
  justice: "Établi par la justice",
  officiel: "Attribution officielle",
  faisceau_d_indices: "Faisceau d'indices",
  dispute: "Attribution contestée",
};

const ZONE_LABELS: Record<string, string> = {
  conflict: "Zone de conflit actif",
  third_country: "Pays tiers hors UE/OTAN",
  nato_eu: "Espace UE/OTAN",
};

const map = L.map("map").setView([52, 20], 4);

const esriBase = L.tileLayer(
  "https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}",
  { attribution: "Tuiles © Esri — Source: USGS, Esri, TANA, NOAA", maxZoom: 16 },
).addTo(map);
const esriRef = L.tileLayer(
  "https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Reference/MapServer/tile/{z}/{y}/{x}",
  { maxZoom: 16 },
).addTo(map);

const osm = L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
  attribution: "© OpenStreetMap",
  maxZoom: 19,
});
osm.on("tileload", (e) => e.tile.classList.add("osm-dark"));

const darkMode = { enabled: true };
function setBasemap(mode: "esri" | "osm") {
  const esriActive = mode === "esri";
  document.getElementById("btn-basemap-esri")!.classList.toggle("active", esriActive);
  document.getElementById("btn-basemap-osm")!.classList.toggle("active", !esriActive);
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

const infraLayer = L.layerGroup().addTo(map);
const trajLayer = L.layerGroup().addTo(map);
const layerGroup = L.layerGroup().addTo(map);
const markersById: Record<string, L.Layer> = {};
let lastIncidents: IncidentList = { count: 0, incidents: [] };
const layerToggles = { trajectories: true, infra: true };
let compareSelection: string[] = [];

const CRITICAL_INFRASTRUCTURE: {
  name: string;
  type: "pipeline" | "cable" | "corridor" | "gnss";
  coords?: [number, number][];
  center?: [number, number];
  radius?: number;
}[] = [
  { name: "Gazoduc Nord Stream 1 & 2 (saboté en 2022)", type: "pipeline", coords: [[59.95, 29.75], [57.8, 20.5], [55.2, 16.2], [54.87, 15.41], [54.15, 13.25]] },
  { name: "Câble C-Lion1 (Finlande ↔ Allemagne)", type: "cable", coords: [[60.15, 24.95], [58.2, 20.4], [56.12, 18.45], [54.45, 13.8]] },
  { name: "Câble BCS East-West (Suède ↔ Lituanie)", type: "cable", coords: [[56.65, 16.35], [56.12, 18.45], [55.7, 21.05]] },
  { name: "Corridor ferroviaire Varsovie ↔ Lublin ↔ frontière UA", type: "corridor", coords: [[52.23, 21.01], [51.82, 21.48], [51.25, 22.57], [50.72, 23.85]] },
  { name: "Zone persistante d'interférences GNSS (Baltique / Kaliningrad)", type: "gnss", center: [56.3, 19.5], radius: 260000 },
];
const INFRA_COLORS: Record<string, string> = {
  pipeline: "#f59e0b",
  cable: "#38bdf8",
  corridor: "#a3e635",
};

function scoreColor(score: number): string {
  if (score >= 8) return "#8b0000";
  if (score >= 6) return "#d62728";
  if (score >= 4) return "#f39c12";
  return "#f1c40f";
}

function circleMarker(feature: IncidentFeature): L.CircleMarker {
  const s = feature.properties.score;
  return L.circleMarker(feature.properties.coords!, {
    radius: 6 + s * 1.25,
    color: "#333",
    weight: 1,
    fillColor: scoreColor(s),
    fillOpacity: 0.75,
  });
}

function refreshIcons(): void {
  createIcons();
}

function tile(label: string, icon: string, value: string, extra?: string): string {
  return `<div class="tile ${extra || ""}">`
    + `<div class="tile-label"><i data-lucide="${icon}"></i>${label}</div>`
    + `<div class="tile-value ${extra === "full" ? "mono" : ""}">${value}</div></div>`;
}

function openDetail(id: string): void {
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
  const actorTile = i.actor ? tile("Acteur présumé", "user", i.actor, "full") : "";
  const treaties = (i.treaties || []).length
    ? `<div class="tile full"><div class="tile-label"><i data-lucide="scale"></i>Traités & droits violés</div><div class="treaty-chips">${i.treaties.map((t) => `<span class="chip">${t}</span>`).join("")}</div></div>`
    : "";
  const sources = (i.sources || [])
    .map((s) => `<a href="${s.url}" target="_blank" rel="noopener"><i data-lucide="external-link"></i>${s.publisher}</a>`)
    .join("");
  const escalations = (i.escalations || []).length
    ? tile(`Escalade (${i.escalations.length})`, "alert-triangle", i.escalations.join(", "), "full")
    : "";

  document.getElementById("d-kicker")!.textContent = `${i.occurred_at} · ${i.country}`;
  document.getElementById("d-title")!.textContent = i.title;
  document.getElementById("d-body")!.innerHTML = `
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
      ${actorTile}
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
    ${treaties}
    ${sources ? `<div class="tile full"><div class="tile-label"><i data-lucide="link-2"></i>Sources</div><div class="sources-list">${sources}</div></div>` : ""}`;
  refreshIcons();
  document.getElementById("detail-drawer")!.classList.add("open");
}

function closeDetail(): void {
  document.getElementById("detail-drawer")!.classList.remove("open");
}

function readFilters(): URLSearchParams {
  const params = new URLSearchParams();
  const domain = (document.getElementById("f-domain") as HTMLSelectElement).value;
  const zone = (document.getElementById("f-zone") as HTMLSelectElement).value;
  const attribution = (document.getElementById("f-attribution") as HTMLSelectElement).value;
  const minScore = (document.getElementById("f-score") as HTMLInputElement).value;
  const since = (document.getElementById("f-since") as HTMLInputElement).value;
  const until = (document.getElementById("f-until") as HTMLInputElement).value;
  const q = (document.getElementById("f-search") as HTMLInputElement).value.trim();
  const lethal = (document.getElementById("f-lethal") as HTMLInputElement).checked;
  if (domain) params.set("domain", domain);
  if (zone) params.set("zone", zone);
  if (attribution) params.set("attribution", attribution);
  if (Number(minScore) > 0) params.set("min_score", minScore);
  params.set("since", since + "-01-01");
  params.set("until", until + "-12-31");
  if (q) params.set("q", q);
  if (lethal) params.set("has_deaths", "true");
  return params;
}

function setYearWindow(start: number, end: number): void {
  if (start > end) end = start;
  (document.getElementById("f-since") as HTMLInputElement).value = String(start);
  (document.getElementById("f-until") as HTMLInputElement).value = String(end);
  document.getElementById("year-label")!.textContent = `${start} — ${end}`;
}

function renderKpis(list: IncidentList): void {
  const incidents = list.incidents;
  const deaths = incidents.reduce((acc, i) => acc + (i.dead || 0), 0);
  const wounded = incidents.reduce((acc, i) => acc + (i.wounded || 0), 0);
  const avg = incidents.length
    ? (incidents.reduce((acc, i) => acc + i.score, 0) / incidents.length).toFixed(1)
    : "0.0";
  const max = incidents.length ? Math.max(...incidents.map((i) => i.score)).toFixed(1) : "0.0";
  document.getElementById("kpis")!.innerHTML = `
    <div class="kpi-tile"><span class="kpi-label">Filtrés</span><span class="kpi-value">${list.count}</span></div>
    <div class="kpi-tile red"><span class="kpi-label">Décès / Blessés</span><span class="kpi-value">${deaths.toLocaleString("fr-FR")} / ${wounded.toLocaleString("fr-FR")}</span></div>
    <div class="kpi-tile purple"><span class="kpi-label">Gravité moy.</span><span class="kpi-value">${avg} / 10</span></div>
    <div class="kpi-tile amber"><span class="kpi-label">Gravité max</span><span class="kpi-value">${max} / 10</span></div>`;
}

function renderTrajectories(incidents: Incident[]): void {
  trajLayer.clearLayers();
  if (!layerToggles.trajectories) return;
  incidents
    .filter((i) => i.trajectory)
    .forEach((i) => {
      const line = L.polyline(i.trajectory!, {
        color: "#fb923c", weight: 2, opacity: 0.85, dashArray: "6, 4",
      });
      line.bindTooltip(`Trajectoire : ${i.title}`, { sticky: true });
      trajLayer.addLayer(line);
    });
}

function renderInfra(): void {
  infraLayer.clearLayers();
  if (!layerToggles.infra) return;
  CRITICAL_INFRASTRUCTURE.forEach((item) => {
    if (item.type === "gnss") {
      infraLayer.addLayer(
        L.circle(item.center!, {
          radius: item.radius!, color: "#38bdf8", weight: 1.5, dashArray: "4, 4",
          fillColor: "#0284c7", fillOpacity: 0.08,
        }).bindTooltip(`Zone GNSS : ${item.name}`, { sticky: true }),
      );
    } else {
      infraLayer.addLayer(
        L.polyline(item.coords!, {
          color: INFRA_COLORS[item.type],
          weight: item.type === "corridor" ? 3 : 2.5,
          opacity: 0.75,
          dashArray: item.type === "corridor" ? "8, 5" : undefined,
        }).bindTooltip(item.name, { sticky: true }),
      );
    }
  });
}

function renderIncidentList(list: IncidentList): void {
  const container = document.getElementById("incident-list")!;
  const count = document.getElementById("list-count")!;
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
    const isCmp = compareSelection.includes(i.id);
    item.innerHTML = `
      <div class="incident-top">
        <div class="incident-date">${i.occurred_at} · ${i.country}</div>
        <button class="cmp-btn ${isCmp ? "on" : ""}" title="Sélectionner pour comparaison">${isCmp ? "✓ Cmp" : "+ Cmp"}</button>
      </div>
      <div class="incident-title">${i.title}</div>
      <div class="incident-chips">
        <span class="chip">${DOMAINS[i.domain]?.label || i.domain}</span>
        ${zone}${deaths}
      </div>
      <span class="incident-score" style="background:${scoreColor(i.score)}">G ${i.score.toFixed(1)}</span>`;
    item.querySelector(".cmp-btn")!.addEventListener("click", (ev) => {
      ev.stopPropagation();
      toggleCompareSelection(i.id);
    });
    item.addEventListener("click", () => {
      container.querySelectorAll(".incident-item.active").forEach((el) => el.classList.remove("active"));
      item.classList.add("active");
      document.getElementById("filters")!.classList.remove("open");
      focusIncident(i.id);
    });
    container.appendChild(item);
  });
}

function focusIncident(id: string): void {
  const layer = markersById[id] as L.CircleMarker | undefined;
  if (!layer) return;
  map.flyTo(layer.getLatLng(), Math.max(map.getZoom(), 6), { duration: 0.8 });
  openDetail(id);
}

async function load(): Promise<void> {
  const params = readFilters();

  layerGroup.clearLayers();
  trajLayer.clearLayers();
  for (const key of Object.keys(markersById)) delete markersById[key];
  const geo = (await (await fetch("/api/incidents/geojson?" + params.toString())).json()) as GeoJSON.FeatureCollection;
  const list = (await (await fetch("/api/incidents?" + params.toString())).json()) as IncidentList;
  lastIncidents = list;

  L.geoJSON(geo, {
    pointToLayer: (feature, latlng) => {
      const f = feature as IncidentFeature;
      f.properties.coords = latlng;
      f.properties.sources = list.incidents.find((i) => i.id === f.properties.id)?.sources || [];
      return circleMarker(f);
    },
    onEachFeature: (feature, layer) => {
      const f = feature as IncidentFeature;
      markersById[f.properties.id] = layer;
      layer.on("click", () => openDetail(f.properties.id));
    },
  }).addTo(layerGroup);

  renderKpis(list);
  renderIncidentList(list);

  const byDomain: Record<string, number> = {};
  list.incidents.forEach((i) => (byDomain[i.domain] = (byDomain[i.domain] || 0) + 1));
  document.getElementById("legend")!.innerHTML =
    `<div class="legend-title">Domaines d'opération</div>` +
    Object.entries(DOMAINS)
      .map(([k, v]) => `<span><i style="background:${v.color}"></i>${v.label}${byDomain[k] ? ` (${byDomain[k]})` : ""}</span>`)
      .join("") +
    `<div class="legend-divider"></div>` +
    `<span class="legend-line"><svg width="24" height="6"><line x1="0" y1="3" x2="24" y2="3" stroke="#fb923c" stroke-width="2" stroke-dasharray="5 3"/></svg>Trajectoire cinétique</span>` +
    `<span class="legend-line"><svg width="24" height="6"><line x1="0" y1="3" x2="24" y2="3" stroke="#38bdf8" stroke-width="2.5"/></svg>Câbles, gazoducs & corridors</span>`;

  renderTrajectories(list.incidents);
  renderInfra();
  renderCharts(list.incidents);
}

let chartByYear: Chart | null = null;
let chartAttrSev: Chart | null = null;
const ATTR_KEYS = Object.keys(ATTRIBUTION_LABELS);

function renderCharts(incidents: Incident[]): void {
  const panel = document.getElementById("analytics-panel")!;
  if (panel.classList.contains("hidden") || !incidents.length) return;

  const start = parseInt((document.getElementById("f-since") as HTMLInputElement).value, 10);
  const end = parseInt((document.getElementById("f-until") as HTMLInputElement).value, 10);
  const years: number[] = [];
  for (let y = start; y <= end; y++) years.push(y);
  const byYear = (y: number, militaire: boolean) =>
    incidents.filter((i) => i.occurred_at.startsWith(String(y)) && (militaire ? i.domain === "MILITAIRE" : i.domain !== "MILITAIRE")).length;

  const ctxYear = document.getElementById("chart-by-year") as HTMLCanvasElement;
  chartByYear?.destroy();
  chartByYear = new Chart(ctxYear, {
    type: "bar",
    data: {
      labels: years,
      datasets: [
        { label: "Militaire", data: years.map((y) => byYear(y, true)), backgroundColor: "rgba(214, 39, 40, 0.78)" },
        { label: "Autres domaines", data: years.map((y) => byYear(y, false)), backgroundColor: "rgba(34, 211, 238, 0.75)" },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      onClick: (_, els) => {
        if (els.length) {
          const year = years[els[0].index];
          setYearWindow(year, year);
          void load();
        }
      },
      plugins: { legend: { labels: { color: "#cbd5e1", boxWidth: 10, font: { size: 10 } } } },
      scales: {
        x: { stacked: true, ticks: { color: "#94a3b8", font: { size: 9 } }, grid: { color: "rgba(51, 65, 85, 0.3)" } },
        y: { stacked: true, beginAtZero: true, ticks: { stepSize: 1, precision: 0, color: "#94a3b8", font: { size: 9 } }, grid: { color: "rgba(51, 65, 85, 0.3)" } },
      },
    },
  });

  const buckets = [
    { label: "≤ 4", test: (s: number) => s <= 4, color: "rgba(251, 191, 36, 0.75)" },
    { label: "4–6", test: (s: number) => s > 4 && s <= 6, color: "rgba(249, 115, 22, 0.8)" },
    { label: "6–8", test: (s: number) => s > 6 && s <= 8, color: "rgba(239, 68, 68, 0.8)" },
    { label: "> 8", test: (s: number) => s > 8, color: "rgba(139, 0, 0, 0.85)" },
  ];
  const ctxAttr = document.getElementById("chart-attr-sev") as HTMLCanvasElement;
  chartAttrSev?.destroy();
  chartAttrSev = new Chart(ctxAttr, {
    type: "bar",
    data: {
      labels: ATTR_KEYS.map((k) => ATTRIBUTION_LABELS[k]),
      datasets: buckets.map((b) => ({
        label: b.label,
        data: ATTR_KEYS.map((a) => incidents.filter((i) => i.attribution === a && b.test(i.score)).length),
        backgroundColor: b.color,
      })),
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      onClick: (_, els) => {
        if (!els.length) return;
        const sel = document.getElementById("f-attribution") as HTMLSelectElement;
        const key = ATTR_KEYS[els[0].index];
        sel.value = sel.value === key ? "" : key;
        void load();
      },
      plugins: { legend: { labels: { color: "#cbd5e1", boxWidth: 10, font: { size: 10 } } } },
      scales: {
        x: { stacked: true, ticks: { color: "#94a3b8", font: { size: 8 } }, grid: { color: "rgba(51, 65, 85, 0.3)" } },
        y: { stacked: true, beginAtZero: true, ticks: { stepSize: 1, precision: 0, color: "#94a3b8", font: { size: 9 } }, grid: { color: "rgba(51, 65, 85, 0.3)" } },
      },
    },
  });
}

function applyPreset(name: string): void {
  (document.getElementById("f-domain") as HTMLSelectElement).value = "";
  (document.getElementById("f-zone") as HTMLSelectElement).value = "";
  (document.getElementById("f-attribution") as HTMLSelectElement).value = "";
  (document.getElementById("f-score") as HTMLInputElement).value = "0";
  document.getElementById("f-score-val")!.textContent = "0";
  (document.getElementById("f-lethal") as HTMLInputElement).checked = false;
  (document.getElementById("f-search") as HTMLInputElement).value = "";

  if (name === "eu-nato") {
    (document.getElementById("f-zone") as HTMLSelectElement).value = "nato_eu";
    (document.getElementById("f-score") as HTMLInputElement).value = "4";
    document.getElementById("f-score-val")!.textContent = "4";
  } else if (name === "lethal") {
    (document.getElementById("f-lethal") as HTMLInputElement).checked = true;
  } else if (name === "gru-fsb") {
    (document.getElementById("f-search") as HTMLInputElement).value = "GRU";
  } else if (name === "air") {
    (document.getElementById("f-domain") as HTMLSelectElement).value = "MILITAIRE";
  }
  void load();
}

function exportJson(): void {
  const blob = new Blob([JSON.stringify(lastIncidents, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `operations-russie-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  URL.revokeObjectURL(url);
}

function updateCompareBadge(): void {
  document.getElementById("compare-count-badge")!.textContent = `${compareSelection.length}/2`;
}

function toggleCompareSelection(id: string): void {
  if (compareSelection.includes(id)) {
    compareSelection = compareSelection.filter((x) => x !== id);
  } else {
    if (compareSelection.length >= 2) compareSelection.shift();
    compareSelection.push(id);
  }
  updateCompareBadge();
  renderIncidentList(lastIncidents);
}

function compareCard(i: Incident): string {
  const treaties = (i.treaties || []).length
    ? `<div class="treaty-chips">${i.treaties.map((t) => `<span class="chip">${t}</span>`).join("")}</div>`
    : "";
  return `<div class="compare-card">
    <div class="compare-meta">${i.occurred_at} · ${i.country}</div>
    <h3>${i.title}</h3>
    <span class="score-pill" style="background:${scoreColor(i.score)}">Europe ${i.score.toFixed(2)} · absolue ${i.absolute_score.toFixed(2)}</span>
    <div class="compare-grid">
      <div><span>Domaine</span><strong>${DOMAINS[i.domain]?.label || i.domain}</strong></div>
      <div><span>Typologie</span><strong>${i.method}</strong></div>
      <div><span>Zone</span><strong>${ZONE_LABELS[i.zone] || i.zone}</strong></div>
      <div><span>Fiabilité</span><strong>${ATTRIBUTION_LABELS[i.attribution] || i.attribution}</strong></div>
      <div><span>Bilan</span><strong>${i.dead} mort(s) · ${i.wounded} blessé(s)</strong></div>
      <div><span>Acteur</span><strong>${i.actor || "—"}</strong></div>
    </div>
    ${treaties}
  </div>`;
}

function renderCompareCards(): void {
  const ids = [
    (document.getElementById("compare-select-a") as HTMLSelectElement).value,
    (document.getElementById("compare-select-b") as HTMLSelectElement).value,
  ];
  document.getElementById("compare-body")!.innerHTML = ids
    .map((id) => lastIncidents.incidents.find((i) => i.id === id))
    .filter(Boolean)
    .map((i) => compareCard(i as Incident))
    .join("");
}

function openCompare(): void {
  const options = lastIncidents.incidents
    .map((i) => `<option value="${i.id}">${i.occurred_at} — ${i.title}</option>`)
    .join("");
  const a = document.getElementById("compare-select-a") as HTMLSelectElement;
  const b = document.getElementById("compare-select-b") as HTMLSelectElement;
  a.innerHTML = options;
  b.innerHTML = options;
  a.value = compareSelection[0] || lastIncidents.incidents[0]?.id || "";
  b.value = compareSelection[1] || lastIncidents.incidents[1]?.id || a.value;
  renderCompareCards();
  document.getElementById("compare-modal")!.classList.remove("hidden");
}

async function initFilters(): Promise<void> {
  Object.entries(DOMAINS).forEach(([k, v]) => {
    (document.getElementById("f-domain") as HTMLSelectElement).add(new Option(v.label, k));
  });
  Object.entries(ZONE_LABELS).forEach(([k, v]) => {
    (document.getElementById("f-zone") as HTMLSelectElement).add(new Option(v, k));
  });
  Object.entries(ATTRIBUTION_LABELS).forEach(([k, v]) => {
    (document.getElementById("f-attribution") as HTMLSelectElement).add(new Option(v, k));
  });

  (document.getElementById("f-score") as HTMLInputElement).addEventListener("input", (e) => {
    document.getElementById("f-score-val")!.textContent = (e.target as HTMLInputElement).value;
  });

  ["f-domain", "f-zone", "f-attribution", "f-score", "f-lethal"].forEach((id) =>
    document.getElementById(id)!.addEventListener("change", () => void load()),
  );

  ["f-since", "f-until"].forEach((id) =>
    document.getElementById(id)!.addEventListener("input", () => {
      setYearWindow(
        parseInt((document.getElementById("f-since") as HTMLInputElement).value, 10),
        parseInt((document.getElementById("f-until") as HTMLInputElement).value, 10),
      );
      void load();
    }),
  );

  let searchTimer: ReturnType<typeof setTimeout> | null = null;
  document.getElementById("f-search")!.addEventListener("input", () => {
    if (searchTimer) clearTimeout(searchTimer);
    searchTimer = setTimeout(() => void load(), 300);
  });

  document.querySelectorAll("#presets button").forEach((btn) =>
    btn.addEventListener("click", () => applyPreset((btn as HTMLElement).dataset.preset!)),
  );

  document.getElementById("btn-toggle-trajectories")!.addEventListener("click", (e) => {
    layerToggles.trajectories = !layerToggles.trajectories;
    (e.currentTarget as HTMLElement).innerHTML = `<i data-lucide="route" class="orange"></i> Trajectoires : ${layerToggles.trajectories ? "ON" : "OFF"}`;
    refreshIcons();
    renderTrajectories(lastIncidents.incidents);
  });
  document.getElementById("btn-toggle-infra")!.addEventListener("click", (e) => {
    layerToggles.infra = !layerToggles.infra;
    (e.currentTarget as HTMLElement).innerHTML = `<i data-lucide="cable" class="sky"></i> Infrastructures : ${layerToggles.infra ? "ON" : "OFF"}`;
    refreshIcons();
    renderInfra();
  });

  document.getElementById("btn-toggle-analytics")!.addEventListener("click", () => {
    const panel = document.getElementById("analytics-panel")!;
    panel.classList.toggle("hidden");
    setTimeout(() => {
      map.invalidateSize();
      renderCharts(lastIncidents.incidents);
    }, 80);
  });
  document.getElementById("btn-close-analytics")!.addEventListener("click", () => {
    document.getElementById("analytics-panel")!.classList.add("hidden");
    setTimeout(() => map.invalidateSize(), 80);
  });

  document.getElementById("btn-open-compare")!.addEventListener("click", openCompare);
  document.getElementById("btn-close-compare")!.addEventListener("click", () =>
    document.getElementById("compare-modal")!.classList.add("hidden"),
  );
  document.getElementById("compare-modal")!.addEventListener("click", (e) => {
    if ((e.target as HTMLElement).id === "compare-modal") document.getElementById("compare-modal")!.classList.add("hidden");
  });
  document.getElementById("compare-select-a")!.addEventListener("change", renderCompareCards);
  document.getElementById("compare-select-b")!.addEventListener("change", renderCompareCards);

  document.getElementById("btn-basemap-esri")!.addEventListener("click", () => setBasemap("esri"));
  document.getElementById("btn-basemap-osm")!.addEventListener("click", () => setBasemap("osm"));
  document.getElementById("btn-reset-view")!.addEventListener("click", () => map.setView([52, 20], 4));
  document.getElementById("btn-toggle-sidebar")!.addEventListener("click", () =>
    document.getElementById("filters")!.classList.toggle("open"),
  );

  document.getElementById("btn-close-drawer")!.addEventListener("click", closeDetail);
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      closeDetail();
      document.getElementById("compare-modal")!.classList.add("hidden");
    }
  });

  document.getElementById("f-export")!.addEventListener("click", exportJson);

  document.getElementById("f-reset")!.addEventListener("click", () => {
    ["f-domain", "f-zone", "f-attribution"].forEach(
      (id) => ((document.getElementById(id) as HTMLSelectElement).value = ""),
    );
    (document.getElementById("f-score") as HTMLInputElement).value = "0";
    document.getElementById("f-score-val")!.textContent = "0";
    (document.getElementById("f-lethal") as HTMLInputElement).checked = false;
    (document.getElementById("f-search") as HTMLInputElement).value = "";
    setYearWindow(2010, 2026);
    void load();
  });
}

initFilters().then(() => {
  refreshIcons();
  void load();
});
