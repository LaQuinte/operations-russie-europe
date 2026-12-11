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
const LAYER_LABEL = () => (darkMode.enabled ? "Passer en clair (OSM)" : "Repasser en sombre (Esri)");
const toggleControl = L.control({ position: "topright" });
toggleControl.onAdd = () => {
  const btn = L.DomUtil.create("button", "layer-toggle");
  btn.textContent = LAYER_LABEL();
  btn.addEventListener("click", () => {
    darkMode.enabled = !darkMode.enabled;
    if (darkMode.enabled) {
      map.removeLayer(osm);
      esriBase.addTo(map);
      esriRef.addTo(map);
    } else {
      map.removeLayer(esriBase);
      map.removeLayer(esriRef);
      osm.addTo(map);
    }
    btn.textContent = LAYER_LABEL();
  });
  return btn;
};
toggleControl.addTo(map);

const layerGroup = L.layerGroup().addTo(map);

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

function popupHtml(feature) {
  const p = feature.properties;
  const sources = (p.sources || [])
    .map((s) => `<a href="${s.url}" target="_blank" rel="noopener">${s.publisher}</a>`)
    .join(" · ");
  const esc = (p.escalations || []).length ? ` · <em>escalade : ${p.escalations.length} signal(e)(s)</em>` : "";
  const human = p.dead ? `${p.dead} mort(s)` : p.wounded ? `${p.wounded} blessé(s)` : p.critical_damage ? "dégâts critiques" : "aucune victime";
  return `<div class="popup">
    <h3>${p.title}</h3>
    <p class="meta">${p.date} · ${p.country}</p>
    <p>${p.description}</p>
    <p class="meta">${DOMAINS[p.domain]?.label || p.domain} / ${p.method}<br>
    ${ZONE_LABELS[p.zone] || p.zone} · ${human} · ${ATTRIBUTION_LABELS[p.attribution] || p.attribution}${esc}</p>
    <p class="score" style="background:${scoreColor(p.score)}">Gravité Europe : ${p.score.toFixed(2)} / 10</p>
    <p class="score" style="background:${scoreColor(p.absolute_score)}">Gravité absolue : ${p.absolute_score.toFixed(2)} / 10</p>
    ${sources ? `<p class="meta">Sources : ${sources}</p>` : ""}
  </div>`;
}

async function load() {
  const params = new URLSearchParams();
  const domain = document.getElementById("f-domain").value;
  const attribution = document.getElementById("f-attribution").value;
  const minScore = document.getElementById("f-score").value;
  const since = document.getElementById("f-since").value;
  if (domain) params.set("domain", domain);
  if (attribution) params.set("attribution", attribution);
  if (minScore > 0) params.set("min_score", minScore);
  if (since) params.set("since", since + "-01-01");

  layerGroup.clearLayers();
  const res = await fetch("/api/incidents/geojson?" + params.toString());
  const geo = await res.json();
  const list = await (await fetch("/api/incidents?" + params.toString())).json();

  L.geoJSON(geo, {
    pointToLayer: (feature, latlng) => {
      feature.properties.coords = latlng;
      feature.properties.sources = list.incidents.find((i) => i.id === feature.properties.id)?.sources || [];
      return circleMarker(feature);
    },
    onEachFeature: (feature, layer) => layer.bindPopup(popupHtml(feature)),
  }).addTo(layerGroup);

  document.getElementById("stats").innerHTML =
    `<p><strong>${list.count}</strong> incident(s) affiché(s)</p>` +
    `<p>Gravité max : ${Math.max(0, ...list.incidents.map((i) => i.score)).toFixed(2)}</p>`;

  const byDomain = {};
  list.incidents.forEach((i) => (byDomain[i.domain] = (byDomain[i.domain] || 0) + 1));
  document.getElementById("legend").innerHTML =
    Object.entries(DOMAINS)
      .map(([k, v]) => `<span><i style="background:${v.color}"></i>${v.label}${byDomain[k] ? ` (${byDomain[k]})` : ""}</span>`)
      .join("");
}

async function initFilters() {
  const doc = await (await fetch("/api/scoring")).json();
  const domainSel = document.getElementById("f-domain");
  Object.entries(DOMAINS).forEach(([k, v]) => {
    domainSel.add(new Option(v.label, k));
  });
  const attrSel = document.getElementById("f-attribution");
  Object.entries(ATTRIBUTION_LABELS).forEach(([k, v]) => attrSel.add(new Option(v, k)));
  document.getElementById("f-score").addEventListener("input", (e) => {
    document.getElementById("f-score-val").textContent = e.target.value;
  });
  ["f-domain", "f-attribution", "f-score", "f-since"].forEach((id) =>
    document.getElementById(id).addEventListener("change", load)
  );
  document.getElementById("f-reset").addEventListener("click", () => {
    document.getElementById("f-domain").value = "";
    document.getElementById("f-attribution").value = "";
    document.getElementById("f-score").value = 0;
    document.getElementById("f-score-val").textContent = "0";
    document.getElementById("f-since").value = 2010;
    load();
  });
}

initFilters().then(load);
