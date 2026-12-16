"use strict";
/* Home page: every paper in the catalog drawn as one picture.
   Across is publication date, down is research area, and dot size is citations. Shared helpers come from app.js. */

const MAP_START = 2019;
/* Papers usually known by a shorter name than their title. Others use the words before the colon. */
const KNOWN_AS = [
  [/^chain.of.thought prompting elicits/i, "Chain-of-Thought"], [/^training language models to follow instructions/i, "InstructGPT"],
  [/^direct preference optimization/i, "DPO"], [/^visual instruction tuning/i, "LLaVA"], [/^improved baselines with visual instruction/i, "LLaVA-1.5"],
  [/^efficient memory management for large language model serving/i, "vLLM"], [/^holistic evaluation of language models/i, "HELM"],
  [/^transformers: state.of.the.art/i, "Hugging Face Transformers"], [/^deepseek.r1/i, "DeepSeek-R1"],
  [/^knowledge distillation: a survey/i, "Distillation survey"], [/^learning to prompt for continual learning/i, "Learning to Prompt"], [/^a survey on evaluation of large language models/i, "LLM evaluation survey"],
  [/^a survey on hallucination in large language models/i, "Hallucination survey"], [/^a survey on mixture of experts/i, "Mixture-of-experts survey"],
];
const shortName = p => {
  const known = KNOWN_AS.find(([re]) => re.test(p.title));
  if (known) return known[1];
  const start = p.title.split(/: | - /)[0].replace(/\p{Extended_Pictographic}|\uFE0F/gu, "").trim();
  return start.length <= 30 ? start : "";
};
/* A repeatable 0 to 1 value per paper, so the picture never shifts between visits. */
const spread = id => { let h = 2166136261; for (const c of id) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return ((h >>> 0) % 1000) / 1000; };
const yearOnly = p => /^\d{4}(-01-01)?$/.test(p.date);
const yearsIn = p => {
  const d = new Date(dates.get(p)[0] + "T12:00"), y = d.getFullYear();
  return y + (yearOnly(p) ? .06 + .88 * spread(p.id) : (d - new Date(y, 0, 1)) / 31557600000);
};
const mapState = {q: "", source: "", type: "", dots: [], drawn: false};
const mapMatch = p => (!mapState.source || p.sourceIds.includes(mapState.source)) && (!mapState.type || (mapState.type === "survey") === !!p.survey) &&
  (!mapState.q || paperKeywords(mapState.q).every(word=>paperText(p).includes(word)));
const mapFiltered = () => !!(mapState.q.trim() || mapState.source || mapState.type);

/* One row per area. The Areas page also lists paper counts and common subtopics. */
function areaList(detailed) {
  return `<div class="areas">${each(byCoverage(), t => {
    const rows = inTopic(t.id), top = rankedPapers(rows)[0], surveys = rows.filter(p => p.survey).length;
    const subs = subtopicOptions(t.id).map(([name]) => name).filter(name => name !== "General & other").slice(0, 4);
    return `<a href="#topics/${esc(t.id)}"><h3>${esc(t.name)}</h3><p>${esc(EXPLAIN[t.id]?.question || t.description)}</p>${detailed ? `<span>${plural(rows.length, "paper")}, ${plural(surveys, "survey")}${subs.length ? `. ${esc(subs.join(", "))}` : ""}</span>` : ""}${top ? `<span>Most cited: ${esc(shortName(top) || top.title)}</span>` : ""}</a>`;
  })}</div>`;
}

function homePage() {
  const labs = R.sources.filter(s => s.group.endsWith("labs") && inSource(s.id).length);
  const next = openVenues().slice(0, 4);
  return `<div class="home">
    <header class="intro">
      <h1>A map of language model research</h1>
      <p>${R.papers.length} papers from ICORE 2026 A* conferences by top-cited authors in ${R.topics.length} areas. Each dot is a paper. Bigger dots are cited more.</p>
    </header>
    <div class="map-bar">
      <label class="map-search"><svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true"><circle cx="9" cy="9" r="5.5"/><path d="m13.2 13.2 4 4"/></svg><input type="search" id="mapSearch" placeholder="Light up a title, author or lab" aria-label="Highlight papers on the map" value="${esc(mapState.q)}" autocomplete="off"></label>
      <select class="field" id="mapSource" aria-label="Lab"><option value="">All labs</option>${each(labs, s => `<option value="${esc(s.id)}"${mapState.source === s.id ? " selected" : ""}>${esc(s.name)}</option>`)}</select>
      <div class="seg" role="group" aria-label="Paper type">${each([["", "All"], ["research", "Research"], ["survey", "Surveys"]], ([k, n]) => `<button data-map-type="${k}" aria-pressed="${mapState.type === k}">${n}</button>`)}</div>
      <p id="mapCount" role="status"></p>
    </div>
    <div class="map" id="map"></div>
    <p class="map-key"><span><i class="full"></i>Research paper</span><span><i></i>Survey</span><span class="wide-only">Papers dated only by year are spread across that year.</span></p>

    ${next.length ? `<section class="band"><div class="band-head"><h2>Where to send your next paper</h2>${link("venues", "See all deadlines")}</div>
      <div class="tiles">${each(next, v => { const [what, date] = nextStep(v); return `<a class="tile" href="#venues/${esc(v.id)}"><b>${esc(day(date))}</b><span>${daysLeft(date)}</span><h3>${esc(v.name)}</h3><span>${esc(what)}</span></a>`; })}</div></section>` : ""}

    <section class="band"><div class="band-head"><h2>Start with an area</h2>${link("topics", "All about the areas")}</div>
      ${areaList()}</section>

    <footer class="foot"><p>Metadata and citation counts from OpenAlex, ${esc(day(R.citationDate, {dateStyle: "long"}))}. This is a selection, so it shows what was collected and not everything that was published.</p>${link("workflow", "How ResearchOS works")}</footer>
  </div>`;
}

function drawMap() {
  const box = $("#map");
  if (!box) return;
  const W = box.clientWidth, small = W < 760;
  const gutter = small ? 0 : 196, laneH = small ? 74 : 64, top = 34, head = small ? 18 : 0;
  const lanes = byCoverage().filter(t => R.papers.some(p=>p.topics[0]===t.id));
  const H = top + lanes.length * laneH + 10;
  const end = Math.max(...R.papers.map(p => yearsIn(p))), last = Math.floor(end) + 1;
  const early = small ? 30 : 74, x0 = gutter + early, x1 = W - (small ? 8 : 20);
  const X = t => t < MAP_START ? gutter + early * .5 : x0 + (t - MAP_START) / (last - MAP_START) * (x1 - x0);
  const radius = p => (3.2 + Math.sqrt(p.citations || 0) * .108) * (small ? .62 : 1);

  /* Largest first. Each dot takes the free spot closest to the middle of its lane. */
  const placed = [];
  lanes.forEach((t, lane) => {
    const mid = top + lane * laneH + head + (laneH - head) / 2, here = [];
    for (const p of R.papers.filter(p => p.topics[0] === t.id).sort((a, b) => (b.citations || 0) - (a.citations || 0))) {
      const r = radius(p), room = Math.max(0, (laneH - head) / 2 - r - 1);
      let best = null;
      for (let dx = 0; dx <= 26 && !best?.free; dx += 2) for (const sx of dx ? [dx, -dx] : [0]) for (let dy = 0; dy <= room; dy += 2) for (const sy of dy ? [dy, -dy] : [0]) {
        const x = Math.min(x1 - r, Math.max(gutter + r, X(yearsIn(p)) + sx)), y = mid + sy;
        const gap = Math.min(99, ...here.map(d => Math.hypot(d.x - x, d.y - y) - d.r - r));
        const score = Math.min(gap, 1.5) * 40 - Math.abs(sx) - Math.abs(sy) * .4;
        if (!best || score > best.score) best = {x, y, score, free: gap >= 1.5};
      }
      here.push({p, r, x: best.x, y: best.y});
    }
    placed.push(...here);
  });
  mapState.dots = placed;

  /* Name the landmarks, skipping any label that would cover another label or a large dot. */
  const pen = document.createElement("canvas").getContext("2d"), labels = [];
  pen.font = "500 13px Geist, sans-serif";
  for (const d of placed.slice().sort((a, b) => (b.p.citations || 0) - (a.p.citations || 0))) {
    const text = shortName(d.p);
    if (!text || labels.length >= (small ? 9 : 34)) continue;
    const w = pen.measureText(text).width, h = 15;
    const spots = [[d.x + d.r + 5, d.y], [d.x - d.r - 5 - w, d.y], [d.x - w / 2, d.y - d.r - 9], [d.x - w / 2, d.y + d.r + 10],
      ...[[1, -1], [1, 1], [-1, -1], [-1, 1]].map(([h1, v]) => [h1 > 0 ? d.x + d.r * .75 + 3 : d.x - d.r * .75 - 3 - w, d.y + v * (d.r * .75 + 7)])];
    const spot = spots.find(([x, y]) => x > gutter && x + w < W - 2 && y - h / 2 > top - 4 && y + h / 2 < H &&
      !labels.some(l => x < l.x + l.w + 6 && x + w + 6 > l.x && Math.abs(y - l.y) < h + 1) &&
      !placed.some(o => o !== d && o.x + o.r > x - 1 && o.x - o.r < x + w + 1 && Math.abs(o.y - y) < o.r + h / 2 - 1));
    if (spot) labels.push({x: spot[0], y: spot[1], w, text, d});
  }

  const years = Array.from({length: last - MAP_START}, (_, i) => MAP_START + i);
  const animate = !mapState.drawn;
  box.innerHTML = `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="group" aria-label="Papers by date and research area. Use Papers for the same collection as a list.">
    ${each(years, y => `<line class="grid" x1="${X(y)}" x2="${X(y)}" y1="${top - 8}" y2="${H}"/><text class="yr" x="${(X(y) + X(y + 1)) / 2}" y="16">${small ? "’" + String(y).slice(2) : y}</text>`)}
    <text class="yr" x="${gutter + early / 2}" y="16">${small ? "Pre" : "Earlier"}</text>
    ${each(lanes, t => { const i = lanes.indexOf(t), y = top + i * laneH; return `${i ? `<line class="lane" x1="0" x2="${W}" y1="${y}" y2="${y}"/>` : ""}<a class="lane-name" href="#topics/${esc(t.id)}"><text x="0" y="${small ? y + 15 : y + laneH / 2 - 2}">${esc(t.name)}</text>${small ? "" : `<text class="n" x="0" y="${y + laneH / 2 + 17}">${plural(R.papers.filter(p=>p.topics[0]===t.id).length, "paper")}</text>`}</a>`; })}
    <g id="dots"${animate ? ' class="enter"' : ""}>${each(placed, (d, i) => `<circle data-i="${i}" class="${d.p.survey ? "survey" : ""}" cx="${d.x.toFixed(1)}" cy="${d.y.toFixed(1)}" r="${d.r.toFixed(1)}"${animate ? ` style="animation-delay:${Math.round((d.x - gutter) / (W - gutter) * 900)}ms"` : ""}/>`)}</g>
    <g id="names"${animate ? ' class="enter"' : ""}>${each(labels, l => `<text data-i="${placed.indexOf(l.d)}" x="${l.x.toFixed(1)}" y="${(l.y + 4.5).toFixed(1)}">${esc(l.text)}</text>`)}</g>
  </svg>`;
  mapState.drawn = true;
  lightMap();
}

/* Filtering never moves a dot. It dims the rest. */
function lightMap() {
  const on = mapFiltered(), box = $("#map");
  if (!box) return;
  box.classList.toggle("filtered", on);
  let n = 0;
  const hit = mapState.dots.map(d => { const m = mapMatch(d.p); if (m) n++; return m; });
  box.querySelectorAll("[data-i]").forEach(el => el.classList.toggle("hit", on && hit[el.dataset.i]));
  $("#mapCount").innerHTML = on ? `${n ? `${n} of ${R.papers.length} papers.` : "No papers match."}${n ? ` ${link(papersPath({q: mapState.q.trim(), source: mapState.source, category: mapState.type}), "Open as a list")}` : ""}` : "";
}

/* The nearest dot answers the pointer, so small dots are easy to reach. */
function nearestDot(e) {
  const svg = $("#map svg");
  if (!svg || !e.target.closest?.("#map") || e.target.closest("a")) return null;
  const b = svg.getBoundingClientRect(), x = e.clientX - b.left, y = e.clientY - b.top;
  let best = null, gap = 14;
  mapState.dots.forEach((d, i) => {
    if (mapFiltered() && !mapMatch(d.p)) return;
    const g = Math.hypot(d.x - x, d.y - y) - d.r;
    if (g < gap) { gap = g; best = {...d, i, left: b.left + d.x, top: b.top + d.y}; }
  });
  return best;
}
let pointed = null;
function pointAt(d) {
  const tip = $("#tip");
  if (pointed?.i === d?.i) return;
  $("#map .at")?.classList.remove("at");
  pointed = d;
  $("#map")?.classList.toggle("over", !!d);
  if (!d) { tip.hidden = true; return; }
  $(`#dots [data-i="${d.i}"]`)?.classList.add("at");
  tip.innerHTML = `<p class="tip-title">${esc(d.p.title)}</p><p class="mute">${esc([firstAuthor(d.p), venue(d.p), showDate(d.p)].join(", "))}</p><p><b>${plural(d.p.citations || 0, "citation")}</b></p>`;
  tip.hidden = false;
  const t = tip.getBoundingClientRect();
  tip.style.left = Math.max(10, Math.min(innerWidth - t.width - 10, d.left - t.width / 2)) + "px";
  tip.style.top = (d.top - d.r - t.height - 10 > 70 ? d.top - d.r - t.height - 10 : d.top + d.r + 10) + "px";
}
document.addEventListener("pointermove", e => { if (e.pointerType !== "touch" && $("#map")) pointAt(nearestDot(e)); });
document.addEventListener("click", e => {
  const type = e.target.closest("[data-map-type]");
  if (type) {
    mapState.type = type.dataset.mapType;
    document.querySelectorAll("[data-map-type]").forEach(b => b.setAttribute("aria-pressed", b === type));
    return lightMap();
  }
  if (!$("#map")) return;
  const d = nearestDot(e);
  if (!d) return pointAt(null);
  /* Touch has no hover, so the first tap shows the paper and the second opens it. */
  if (e.pointerType === "touch" && pointed?.i !== d.i) return pointAt(d);
  go("papers/" + d.p.id);
});
document.addEventListener("input", e => {
  if (e.target.id === "mapSearch") { mapState.q = e.target.value; lightMap(); }
  if (e.target.id === "mapSource") { mapState.source = e.target.value; e.target.classList.toggle("set", !!e.target.value); lightMap(); }
});
document.addEventListener("keydown", e => {
  if (e.target.id === "mapSearch" && e.key === "Enter" && mapState.q.trim()) go(papersPath({q: mapState.q.trim(), source: mapState.source, category: mapState.type}));
});
let mapWidth = 0;
const mapSize = new ResizeObserver(([entry]) => { if (Math.abs(entry.contentRect.width - mapWidth) > 1) { mapWidth = entry.contentRect.width; drawMap(); } });
function startMap() { pointed = null; mapSize.disconnect(); mapWidth = 0; if ($("#map")) document.fonts.ready.then(() => $("#map") && mapSize.observe($("#map"))); }
