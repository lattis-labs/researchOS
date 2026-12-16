"use strict";
const R = window.RS;
// Keep profiles available on hosted sites while the local directory is on hold.
const showResearchers = !(location.protocol === "file:" ||
  ["localhost", "127.0.0.1", "[::1]", "0.0.0.0"].includes(location.hostname) ||
  location.hostname.endsWith(".localhost"));
if (!R.citationDate || !R.papers.every(p => p.leaders) ||
    ![...R.papers,...R.recent,...R.archive].every(p => p.conference && p.kind === "Proceedings")) {
  throw new Error("Published catalog unavailable. Refresh the page to load the latest data.");
}
const selectionNote = "ICORE 2026 A* conference papers only. At least one author ranks in the top 20% for this area in the catalog. Each paper’s citations are divided among its authors, then summed separately for surveys and research papers. Ties are included.";

/* ---------- Helpers ---------- */
const $ = s => document.querySelector(s);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"}[c]));
const get = (key, fallback) => { try { return JSON.parse(localStorage.getItem("rs:" + key)) ?? fallback; } catch { return fallback; } };
const put = (key, value) => { try { localStorage.setItem("rs:" + key, JSON.stringify(value)); } catch {} };
const byId = rows => Object.fromEntries(rows.map(x => [x.id, x]));
const each = (rows, fn) => rows.map(fn).join("");
const plural = (n, word) => n.toLocaleString("en-US") + " " + word + (n === 1 ? "" : "s");
const stamp = t => new Date(t).toLocaleString(undefined, {dateStyle: "medium", timeStyle: "short"});

const phases = byId(R.phases), agents = byId(R.agents), topics = byId(R.topics);
// The map uses the author-ranked sample. The library keeps every eligible topic.
const indexedRows = [...R.papers, ...R.recent, ...R.archive];
const catalogRows = researchViews.mergePapers(indexedRows);
const allPublished = [...catalogRows,...R.originalOnly];
const originalLibrary = allPublished.filter(p=>p.id.startsWith("oa-"));
const papers = byId(allPublished), sources = byId(R.sources), ideas = byId(R.ideas);
const searchable = catalogRows;
ideation.registerPapers(allPublished);
const libraryPool = () => state.filters.saved ? allPublished :
  state.filters.collection==="original" ? originalLibrary : searchable;
const ALL_SCOPE = "All LLM research areas";
const GROUPS = ["Conferences", "Academic labs", "Industry labs", "Indexes"];
const STATUSES = ["Candidate", "Shortlisted", "Archived"];

// Compare calendar dates, including overlapping years and months with partial dates.
function dateBounds(value) {
  if (/^\d{4}-\d{2}$/.test(value)) {
    const [year,month]=value.split("-").map(Number);
    return [value+"-01",new Date(Date.UTC(year,month,0)).toISOString().slice(0,10)];
  }
  if (/^\d{4}$/.test(value)) return [value + "-01-01", value + "-12-31"];
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return [value, value];
  const [month, ...parts] = value.replace(",", "").split(" ");
  const index = "January February March April May June July August September October November December".split(" ").indexOf(month);
  const d = new Date(Date.UTC(Number(parts.at(-1)), index, parts.length === 2 ? Number(parts[0]) : 1));
  const start = d.toISOString().slice(0, 10);
  if (!/^[a-z]+ \d{4}$/i.test(value)) return [start, start];
  d.setUTCMonth(d.getUTCMonth() + 1, 0);
  return [start, d.toISOString().slice(0, 10)];
}
const datedRows = [...indexedRows,...allPublished];
const dates = new Map(datedRows.map(p => [p, dateBounds(p.date)]));
const timestamps = new Map(datedRows.map(p => [p, Date.parse(dates.get(p)[0] + "T12:00")]));
const when = p => timestamps.get(p);
const inRange = (p, {from, to}) => (!from || dates.get(p)[1] >= from) && (!to || dates.get(p)[0] <= to);
const reversed = f => f.from && f.to && f.from > f.to;
const rankedPapers = rows => rows.filter(p => Number.isInteger(p.citations)).sort((a,b) => b.citations - a.citations || when(b) - when(a));
const dateFields = (f, attr) => ["from","to"].map(key =>
  `<label>${key === "from" ? "From" : "To"}<input type="date" class="field" data-${attr}="${key}" aria-label="Publication date ${key}" value="${esc(f[key])}"></label>`).join("");
const dateHint = "Includes overlapping months and years when exact dates are unavailable.";
const newest = rows => rows.slice().sort((a, b) => when(b) - when(a));
const inTopic = id => searchable.filter(p => p.topics.includes(id));
const inSource = id => searchable.filter(p => p.sourceIds.includes(id));
const hasVenue = p => ["Proceedings", "Journal"].includes(p.kind);
const asOf = () => {
  const d = R.papers.map(p => p.verifiedOn).filter(Boolean).sort().pop();
  return d ? new Date(d + "T12:00").toLocaleDateString("en-US", {dateStyle: "long"}) : "";
};

const state = {
  filters: {collection:"", saved: "", citations: "", p: "", q: "", topic: "", subtopic: "", source: "", kind: "", from: "", to: "", category: "", order: ""},
  ideaStatus: "all",
  listY: 0,
  sourceConfig: {...Object.fromEntries(R.sources.map(s => [s.id, true])), ...get("sources", {})},
  ideaDecisions: get("ideas", {}),
  run: get("run", null),
  history: get("history", []),
};
let timer = null;
const ideaStatus = id => state.ideaDecisions[id] || "Candidate";

/* ---------- Routing ---------- */
const route = () => {
  const [path, query = ""] = location.hash.slice(1).split("?");
  const [page = workspace.active?"discover":"topics", id] = path.split("/").filter(Boolean);
  const params = new URLSearchParams(query);
  if (page === "papers" && params.get("topic")==="unassigned") params.delete("topic");
  if (page === "discovery") {
    params.set("source","proceedings");
    const target=researchViews.papersFrom(params);
    history.replaceState(null,"","#"+target);
    return {page:"papers",query:new URLSearchParams(target.split("?")[1])};
  }
  if (page === "ideas") return {page:"inventory", query:params};
  if (!showResearchers) {
    if (page === "researchers") return {page:"papers", query:new URLSearchParams()};
    if (page === "topics" && params.get("tab") === "researchers") params.delete("tab");
  }
  return {page, id, query: params};
};
const go = path => { if (location.hash === "#" + path) render(); else location.hash = path; };
const papersPath = f => {
  const q = new URLSearchParams(Object.entries(f).filter(([, v]) => v)).toString();
  return "papers" + (q ? "?" + q : "");
};

/* ---------- Shared pieces ---------- */
const link = (path, label, cls = "link") => `<a class="${cls}" href="#${esc(path)}">${esc(label)}</a>`;
const out = (url, label, cls = "link") => `<a class="${cls}" href="${esc(url)}" target="_blank" rel="noopener">${esc(label)} <span aria-hidden="true">↗</span></a>`;
const action = (label, act, cls = "btn", attrs = "") => `<button class="${cls}" data-action="${act}" data-k="${act}" ${attrs}>${esc(label)}</button>`;
const links = (kind, rows) => `<span class="inline">${each(rows, x => `<a href="#${kind}/${esc(x.id)}">${esc(x.name)}</a>`)}</span>`;
const head = (title, desc, side = "") => `<header class="head"><div><h1>${esc(title)}</h1>${desc ? `<p>${esc(desc)}</p>` : ""}</div>${side}</header>`;
const section = (title, body, side = "", desc = "") => `<section class="sec"><div class="sec-head"><div><h2>${esc(title)}</h2>${desc ? `<p>${esc(desc)}</p>` : ""}</div>${side}</div>${body}</section>`;
const lines = rows => `<ul class="lines">${each(rows, x => `<li>${esc(x)}</li>`)}</ul>`;
const empty = (text, button = "") => `<div class="empty"><p>${esc(text)}</p>${button}</div>`;
const defs = rows => `<dl class="defs">${each(rows.filter(Boolean), ([k, v]) => `<div><dt>${esc(k)}</dt><dd>${v}</dd></div>`)}</dl>`;

const firstAuthor = p => { const a = p.authors.split(", "); return a.length > 1 ? a[0] + " et al." : a[0]; };
/* The dot separates confirmed venues from the rest, so it only appears when the catalog has both. */
const mixedVenues = R.papers.some(p => !hasVenue(p));
const marker = p => mixedVenues ? `<span class="mk${hasVenue(p) ? " ok" : ""}"></span>` : "";
/* Index records use long proceedings titles. Rows show the common short name and the reader shows the full one. */
const SHORT_VENUES = [[/^findings .*emnlp/i, "Findings of EMNLP"], [/^findings .*\bacl\b/i, "Findings of ACL"], [/neural information processing systems/i, "NeurIPS"], [/conference on learning representations/i, "ICLR"], [/international conference on machine learning$/i, "ICML"], [/NAACL/, "NAACL"], [/\(EMNLP\)/, "EMNLP"], [/^proceedings of the conference - association for computational linguistics/i, "ACL"], [/^ieee computer society conference on computer vision/i, "CVPR"], [/^transactions on machine learning research/i, "TMLR"]];
const venue = p => p.conference || SHORT_VENUES.find(([re]) => re.test(p.venue))?.[1] || p.venue.split(" · ")[0];
/* January 1 in the index usually means only the year is known. */
const showDate = p => !/^\d{4}-\d{2}-\d{2}$/.test(p.date) ? p.date : p.date.endsWith("-01-01") ? p.date.slice(0, 4) : new Date(p.date + "T12:00").toLocaleDateString("en-US", {dateStyle: "medium"});
const cites = p => p.citations == null ? "" : ` · <span class="cites">${plural(p.citations, "citation")}</span>`;
const paperRow = (p, selected, dated) => `<a class="row" href="#papers/${esc(p.id)}" data-k="p-${esc(p.id)}"${selected ? ' aria-current="true"' : ""}>
  <span class="t">${esc(p.title)}</span>
  <span class="m" title="${esc(p.venue)}">${marker(p)}${esc([venue(p), firstAuthor(p), dated && showDate(p)].filter(Boolean).join(", "))}${cites(p)}</span></a>`;
const paperList = rows => rows.length ? each(newest(rows), p => paperRow(p, false, true)) : empty("No papers in the catalog yet.");
const venueKey = '<p class="key">ICORE 2026 A* conference papers</p>';
const ideaMini = i => `<a class="mini" href="#ideas/${esc(i.id)}"><h3>${esc(i.title)}</h3><span class="mute small">${esc(ideaStatus(i.id))}, ${i.papers.length ? plural(i.papers.length, "supporting paper") : "no supporting papers yet"}</span></a>`;
const decide = id => `<div class="seg" role="group" aria-label="Portfolio status">${each(STATUSES, s => `<button data-action="decide" data-id="${esc(id)}" data-status="${s}" data-k="d-${esc(id)}-${s}" aria-pressed="${ideaStatus(id) === s}">${s}</button>`)}</div>`;

/* ---------- Home ---------- */
function matrix() {
  const cols = R.topics.slice().sort((a, b) => inTopic(b.id).length - inTopic(a.id).length);
  const groups = GROUPS.map(g => R.sources.filter(s => s.group === g && inSource(s.id).length)).filter(g => g.length);
  const cell = (s, t) => {
    const n = inSource(s.id).filter(p => p.topics.includes(t.id)).length;
    if (!n) return "<td></td>";
    return `<td class="v${n < 3 ? 1 : n < 6 ? 2 : 3}"><a href="#${esc(papersPath({topic: t.id, source: s.id}))}" data-cell="${esc(s.id)}|${esc(t.id)}" aria-label="${esc(`${s.name}, ${t.name}: ${plural(n, "paper")}`)}">${n}</a></td>`;
  };
  const row = s => `<tr><th scope="row">${link("sources/" + s.id, s.name, "")}</th>${each(cols, t => cell(s, t))}<td class="tot">${inSource(s.id).length}</td></tr>`;
  return `<div class="scroll"><table class="matrix" id="matrix">
    <thead><tr><th scope="col">Source</th>${each(cols, t => `<th scope="col" data-col="${esc(t.id)}"><a href="#topics/${esc(t.id)}">${each(t.name.split(/(?<!&) /), w => `<span>${esc(w)}</span> `)}</a></th>`)}<th scope="col" class="tot">Papers</th></tr></thead>
    <tbody>${groups.map(g => each(g, row)).join('<tr class="gap" aria-hidden="true"><td></td></tr>')}</tbody>
    <tfoot><tr><th scope="row">All papers</th>${each(cols, t => `<td>${inTopic(t.id).length}</td>`)}<td class="tot">${searchable.length}</td></tr></tfoot>
  </table></div>`;
}
const byCoverage = () => R.topics.slice().sort((a, b) => inTopic(b.id).length - inTopic(a.id).length);

/* ---------- Where to submit ---------- */
const DAY = 864e5;
const closes = d => Date.parse(d + "T23:59:59-12:00"); /* Anywhere on Earth */
const day = (d, opts = {month: "short", day: "numeric"}) => new Date(d + "T12:00").toLocaleDateString("en-US", opts);
const monthOf = d => day(d, {month: "long", year: "numeric"});
const horizon = () => { const d = new Date(); d.setMonth(d.getMonth() + 6); return d.getTime(); };
const nextStep = v => v.steps.find(([, d]) => closes(d) > Date.now());
/* A venue is open until its paper deadline passes. `due` marks the paper step when it is not the last one. */
const paperDue = v => v.steps[v.due ?? v.steps.length - 1][1];
const openVenues = () => R.venues.open.filter(v => closes(paperDue(v)) > Date.now() && closes(nextStep(v)[1]) < horizon())
  .sort((a, b) => closes(nextStep(a)[1]) - closes(nextStep(b)[1]));
const daysLeft = d => { const n = Math.floor((closes(d) - Date.now()) / DAY); return n < 1 ? "Last day" : `${plural(n, "day")} left`; };
function venueRow(v) {
  const [, date] = nextStep(v);
  return `<article class="venue" id="call-${esc(v.id)}">
    <div class="date"><b>${esc(day(date))}</b><span>${v.suggested ? "Suggested" : v.cutoffUnknown ? "Time TBA" : daysLeft(date)}</span></div>
    <div><h3>${esc(v.name)}</h3><div class="venue-tags">${v.ca ? "<span>California</span>" : ""}${v.workshop ? "<span>Workshop</span>" : ""}${v.short ? `<span>Short paper${v.short === true ? "" : " · " + esc(v.short)}</span>` : ""}</div><p>${esc(v.scope)}</p><p>${esc(v.place)}, ${esc(v.dates)}</p>${v.note ? `<p class="warn">${esc(v.note)}</p>` : ""}<div class="venue-links">${out(v.url, v.suggested ? "Workshop guidance" : "Call for papers")}${v.schedule ? out(v.schedule,"Dates") : ""}${v.submit ? out(v.submit,"Submit") : ""}</div>${social("venues/" + v.id)}</div>
    <dl>${each([...v.steps, ["Decision", v.decision]], ([k, d]) => `<div${closes(d) < Date.now() ? ' class="past"' : ""}><dt>${esc(k)}</dt><dd>${esc(day(d))}</dd></div>`)}</dl>
  </article>`;
}
function monthStrip(open, expected) {
  const now = new Date(), months = Array.from({length: 7}, (_, i) => new Date(now.getFullYear(), now.getMonth() + i, 1));
  const same = (d, m) => { const x = new Date(d + "T12:00"); return x.getMonth() === m.getMonth() && x.getFullYear() === m.getFullYear(); };
  const guess = v => { const x = new Date(v.last + "T12:00"); x.setFullYear(x.getFullYear() + 1); return x; };
  return `<div class="scroll"><ol class="months">${each(months, m => {
    const a = open.filter(v => same(paperDue(v), m)).sort((x, y) => closes(paperDue(x)) - closes(paperDue(y))), b = expected.filter(v => guess(v).getMonth() === m.getMonth() && guess(v).getFullYear() === m.getFullYear());
    return `<li><h3>${m.toLocaleDateString("en-US", {month: "short"})}</h3>${each(a, v => `<span class="chip">${esc(v.name.replace(/ 20\d\d/, ""))}<small>${v.suggested ? "Suggested " : ""}${esc(day(paperDue(v)))}</small></span>`)}${each(b, v => `<span class="chip maybe">${esc(v.name.replace(/ 20\d\d/, ""))}<small>Not announced</small></span>`)}</li>`;
  })}</ol></div><p class="key"><span><b class="chip"></b>Submission date</span>${expected.length ? `<span><b class="chip maybe"></b>Placed by last year's month</span>` : ""}</p>`;
}
function venuePage() {
  const options = [["ca","California"],["workshop","Workshops"],["short","Short papers"]];
  const active = options.map(([k]) => k).filter(k => route().query.get(k) === "1");
  const all = openVenues();
  const matches = keys => all.filter(v => keys.every(k => v[k]));
  const open = matches(active), months = [...new Set(open.map(v => monthOf(nextStep(v)[1])))];
  const simple = (v, side) => `<article class="venue simple" id="call-${esc(v.id)}"><div><h3>${esc(v.name)}</h3><div class="venue-tags">${v.ca ? "<span>California</span>" : ""}${v.workshop ? "<span>Workshop</span>" : ""}${v.short ? `<span>Short paper${v.short === true ? "" : " · " + esc(v.short)}</span>` : ""}</div><p>${esc(v.scope)}</p></div><div><p>${esc(v.known)}</p>${out(v.url, "Website")}${social("venues/" + v.id)}</div>${side}</article>`;
  const filters = each(options, ([k,label]) => {
    const on = active.includes(k);
    const keys = on ? active.filter(x => x !== k) : [...active,k];
    const path = "venues" + (keys.length ? "?" + keys.map(x => x+"=1").join("&") : "");
    return `<a href="#${esc(path)}" class="venue-filter${on?" active":""}" aria-label="${on?"Remove":"Add"} ${label} filter">${on?"✓ ":""}${label} <span>${matches([...active,k]).length}</span></a>`;
  });
  return submitTabs("venues") + head("Where to submit", `AI conferences and workshops with submission dates in the next six months. Checked ${day(R.venues.checkedOn, {dateStyle: "long"})}. Deadlines use 23:59 Anywhere on Earth unless marked otherwise. Confirm details with the organizers.`, groupLink()) +
    `<nav class="venue-filters" aria-label="Combine venue filters"><a href="#venues" class="venue-filter${active.length?"":" active"}">All <span>${all.length}</span></a>${filters}</nav>` +
    (open.length ? section("Six months at a glance", monthStrip(open, active.length ? [] : R.venues.expected)) : empty("No matching calls in the next six months.", link("venues","Show all"))) +
    each(months, m => section(m, each(open.filter(v => monthOf(nextStep(v)[1]) === m), v => venueRow(v)))) +
    (active.length ? "" : section("Not announced yet", each(R.venues.expected, v => simple(v, `<p>Last year's deadline<br><b>${esc(day(v.last, {dateStyle: "medium"}))}</b></p>`)), "", "Last year's dates are a planning guide only.") +
    section("Rolling submissions", each(R.venues.rolling, v => simple(v, ""))));
}

/* Subtopics are scoped to their parent. Papers can match several methods or domains. */
const subtopicRules = {
  "continual-learning": {
    "Self-distillation": /self[ -](?:knowledge[ -])?distill/i,
    "Class-incremental learning": /class.incremental|icarl|class.added/i,
    "Memory replay": /replay|episodic memor|rainbow memory|dark experience|GDumb|maximally interfered|sample selection/i,
    "Forgetting & plasticity": /forgetting|plasticity|synaptic intelligence|hebbian/i,
    "Online & streaming learning": /online|streaming|task-free/i,
    "LLMs & language tasks": /language model|language processing|LLMs?|SLoRA|instruction tuning|continual pre.training|self.distillation enables continual/i,
    "PEFT & LoRA": /adapter|LoRA|parameter.efficient|PEFT/i,
    "Prompt tuning": /prompt/i,
    "Gradient & subspace methods": /gradient|orthogonal|subspace|null.space/i,
    "Knowledge transfer & distillation": /distill|learning without forgetting|dark experience|icarl|knowledge fusion|progress & compress|reuse and compose|SkillRL/i,
    "Federated & edge learning": /federated|edge AI|edge-AI|edge devices|non-centralized|digital twin/i,
    "Vision & multimodal learning": /vision|image|imaging|multimodal/i,
    "Medicine & health": /medicin|medical|physiological/i,
    "Graphs & time series": /graph|time series/i,
    "Architectures & representations": /hypernetwork|neuromorphic|transformer|state space|contrastive|neural network|context-dependent/i,
    "Robotics & industrial applications": /robotics|smart city|maintenance|energy management/i,
    "Task settings & supervision": /incremental|supervised|scenarios|meta-learning|task-free/i,
    "Knowledge updates & retrieval": /current year|RAG to memory/i
  },
  reasoning: {
    "Chain of thought": /chain.of.thought|\bCoT\b|step.by.step/i,
    "Test-time scaling": /test.time|inference.time|scaling|self.consistency|parallel/i,
    "Verifiers": /verif|critic|self.correct|reward model/i,
    "Long-context reasoning": /long.context|long.horizon/i,
    "Reasoning distillation": /distill/i,
    "Mathematical reasoning": /math|theorem|arithmetic|symbolic/i,
    "Multimodal reasoning": /visual|vision|multimodal/i,
    "Agents & planning": /agent|planning|tool use/i
  },
  "post-training": {
    "Supervised & instruction tuning": /instruction|supervised fine|\bSFT\b/i,
    "Preference optimization": /preference|\bDPO\b/i,
    "Reinforcement learning": /reinforcement|RLHF|human feedback|\bRL\b/i,
    "Reward modeling": /reward|rewarding/i,
    "Alignment": /align|safety|harmless/i,
    "Efficient fine-tuning": /LoRA|PEFT|parameter.efficient|adapter/i,
    "Fine-tuning": /fine.tun/i
  },
  distillation: {
    "Reasoning distillation": /reason|chain.of.thought/i,
    "On-policy distillation": /on.policy|self.distillation enables continual/i,
    "Self-distillation": /self.distill|self.knowledge distill|own teacher/i,
    "Teachers & students": /teacher|student|mentor/i,
    "Language models": /LLM|language model|BERT|MiniLM/i,
    "Vision & object detection": /image|vision|visual|object detection|segmentation|CNN/i,
    "Graph distillation": /graph/i,
    "Federated & edge distillation": /federated|edge learning/i,
    "Compression": /compression|compact|quantiz|lightweight|small(er)? model/i,
    "Data-free distillation": /data.free|without data/i
  },
  efficiency: {
    "Adaptive inference": /adaptive|dynamic|early.exit|conditional comput|test.time comput|budget.aware|routing/i,
    "Routing": /rout|mixture.of.experts/i, "Quantization": /quantiz|low.bit|4.bit/i,
    "Speculative decoding": /speculative|draft model/i, "KV cache": /cache|memory management|pagedattention/i,
    "Pruning": /prun|spars/i, "Serving & inference": /serving|inference|decoding/i,
    "Model compression": /compress|distill/i, "Efficient training": /training|fine.tun/i
  },
  agents: {
    "Agent memory": /memory|experience|skillrl/i, "Planning": /plan|reasoning|decision.making/i,
    "Tool use": /tool|function call/i, "Continual agents": /continual|lifelong|evolving/i,
    "Multi-agent systems": /multi.agent|collaborat|cooperat/i, "Coding agents": /code|coding|software/i,
    "Evaluation & safety": /evaluat|benchmark|safety|security|trustworth/i, "Web agents": /web|browser/i
  },
  evaluation: {
    "LLM as judge": /judge|evaluator|automated evaluation/i, "Calibration": /calibrat|uncertainty/i,
    "Benchmarks": /bench|dataset|leaderboard/i, "Robustness": /robust|adversarial/i,
    "Hallucinations & factuality": /hallucinat|factual|truthful/i, "Bias & safety": /bias|fairness|safety|harmful|trustworth/i,
    "Clinical evaluation": /medic|health|clinical/i, "Code evaluation": /cod(e|ing)|programming/i
  },
  personalization: {
    "User alignment": /user|alignment/i, "Few-shot adaptation": /few.shot|in.context/i,
    "Privacy": /privacy|private/i, "Preference learning": /preference|feedback/i,
    "Recommender systems": /recommend/i, "Personas & dialogue": /persona\b|role.play|dialog|chatbot/i,
    "Personalized education": /education|student|tutoring|personalized learning/i
  },
  retrieval: {
    "RAG": /retrieval.augmented|\bRAG\b/i, "Long context": /long.context/i,
    "Knowledge editing": /knowledge edit|knowledge updat|current year/i,
    "Retrieval evaluation": /evaluat|bench|hallucinat|assess/i, "Graph retrieval": /graph/i,
    "Question answering": /question answering|open.domain/i, "Medical retrieval": /clinical|medic|health/i,
    "Multimodal retrieval": /multimodal|vision|visual/i
  },
  architecture: {
    "Mixture of experts": /mixture.of.experts|MoE/i, "Attention": /attention/i,
    "Scaling laws": /scaling|scale/i, "Architecture optimization": /efficient|optimization|compress|sparse/i,
    "Transformers": /transformer|BERT/i, "State space models": /state.space|mamba/i,
    "Interpretability": /interpret|explain/i
  }
};
const subtopicMap = new Map();
const subtopicsFor = (p, id) => subtopicMap.get(p)?.[id] || [];
for (const p of allPublished) {
  const labels = {};
  for (const id of p.topics) {
    const matches = Object.entries(subtopicRules[id] || {}).filter(([, rule]) => rule.test(p.title));
    for (const method of p.methods || []) {
      if (["continual-learning","distillation"].includes(id) && !matches.some(([name])=>name===method)) matches.push([method]);
    }
    labels[id] = matches.length ? matches.map(([name]) => name) : ["General & other"];
  }
  subtopicMap.set(p, labels);
}
const subtopicOptions = (id, rows = inTopic(id)) => {
  const counts = new Map();
  for (const p of rows) for (const name of subtopicsFor(p, id)) {
    counts.set(name, (counts.get(name) || 0) + 1);
  }
  return [...counts].sort(([a,n],[b,m]) => a === "General & other" ? 1 : b === "General & other" ? -1 : m-n || a.localeCompare(b));
};
function subtopicPicker(id, value, attr) {
  if (!id || !Object.hasOwn(topics,id)) return "";
  const rows = attr === "filter" ? libraryPool().filter(p => p.topics.includes(id)) : inTopic(id);
  return `<select class="field${value ? " set" : ""}" aria-label="Subtopic" data-${attr}="subtopic" data-k="subtopic">
    <option value="">All subtopics (${rows.length})</option>
    ${each(subtopicOptions(id, rows), ([name,n]) => `<option value="${esc(name)}"${value === name ? " selected" : ""}>${esc(name)} (${n})</option>`)}</select>`;
}
function subtopicLinks(p) {
  return each(p.topics, id => `<span class="inline">${each(subtopicsFor(p,id), subtopic =>
    link(papersPath({topic:id, subtopic}), subtopic))}</span>`);
}

/* ---------- Call for reviewers ---------- */
const submitTabs = page => `<nav class="area-tabs" aria-label="Submit and review">${each([["venues", "Submit a paper"], ["tracker", "Submission tracker"], ["reviewers", "Call for reviewers"]], ([k, n]) => `<a href="#${k}"${k === page ? ' aria-current="page"' : ""}>${n}</a>`)}</nav>`;
function reviewerPage() {
  const row = c => `<article class="venue call" id="call-${esc(c.id)}">
    <div><h3>${esc(c.name)}</h3><p>${esc(c.scope)}</p><div class="venue-tags"><span>${esc(c.role)}</span></div>
      <dl class="plain"><div><dt>Looking for</dt><dd>${esc(c.needs)}</dd></div><div><dt>Timing</dt><dd>${esc(c.when)}</dd></div></dl>
      <div class="venue-links">${out(c.url, "Official page")}</div>${social("reviewers/" + c.id)}</div>
    ${out(c.apply, "Sign up", "btn main")}</article>`;
  const {calls, checkedOn} = R.reviewers;
  return submitTabs("reviewers") + head("Call for reviewers", `Venues asking for reviewers now. Every form was open on ${day(checkedOn, {dateStyle: "long"})}, and none gives a closing date, so apply early.`, groupLink()) +
    section("Open to graduate researchers", each(calls.filter(c => c.entry), row), "", "A good place to start reviewing.") +
    section("For published researchers", each(calls.filter(c => !c.entry), row), "", "These ask for a record of papers at major venues.");
}

/* ---------- Papers ---------- */
// Keep off-scope bookmarks on disk when the visible collection changes.
const storedBookmarks = get("saved-papers", []);
const hiddenBookmarks = storedBookmarks.filter(id=>!papers[id]);
const savedPapers = new Set(storedBookmarks.filter(id=>papers[id]));
const paperKeywords = s => s.toLowerCase().replace(/[‐‑–—-]/g," ").replace(/\b(?:for|in|of|and|the)\b/g," ").split(/\s+/).filter(Boolean);
const searchText = new Map(allPublished.map(p => [p.id, [p.title, ...(p.aliases || []), p.date.slice(0,4), ...p.topics.map(id => topics[id].name), p.authors, p.venue, p.conference, p.record?.idea, p.summary, p.method, p.question, ...p.topics.flatMap(id => subtopicsFor(p,id)), ...p.sourceIds.map(id => sources[id].name)].join(" ").toLowerCase().replace(/[‐‑–—-]/g," ")]));
const paperText = p => searchText.get(p.id);
const areaChoices = () => R.topics.map(t=>[t.id,t.name]);
const citationChoices = [["known","Count available"],["1","1+ citations"],["10","10+ citations"],["50","50+ citations"],["100","100+ citations"],["1000","1,000+ citations"],["unknown","Count unavailable"]];
const filteredPapers = () => {
  const {q, topic, subtopic, source, kind, category, order} = state.filters;
  if (reversed(state.filters)) return [];
  const words = paperKeywords(q);
  return sortPapers(libraryPool().filter(p => (!state.filters.saved || savedPapers.has(p.id)) && inRange(p, state.filters) &&
    (!category || (category === "survey" ? p.survey : !p.survey)) && (!topic || p.topics.includes(topic)) && (!subtopic || subtopicsFor(p, topic).includes(subtopic)) && (!source || (source==="proceedings" ? p.record : p.sourceIds.includes(source))) &&
    matchesCitations(p,state.filters.citations) && (!kind || venue(p) === kind || kind === "Proceedings" && p.kind === "Proceedings") && words.every(word => paperText(p).includes(word))), order || "newest");
};
/* Sorting alone does not narrow the list. */
const hasFilters = () => Object.entries(state.filters).some(([k, v]) => v && k !== "order" && k !== "p" && k !== "collection");
const select = (key, label, options) => `<select class="field${state.filters[key] ? " set" : ""}" id="f-${key}" data-filter="${key}" data-k="f-${key}" aria-label="${esc(label)}">
  <option value="">${esc(label)}</option>${each(options, ([v, t]) => `<option value="${esc(v)}"${state.filters[key] === v ? " selected" : ""}>${esc(t)}</option>`)}</select>`;
const monthLabel = new Intl.DateTimeFormat("en-US", {month: "long", year: "numeric"});
function paperRows(selected) {
  const rows = filteredPapers();
  if (reversed(state.filters)) return empty("From must be on or before To.", action("Clear filters", "clear-filters"));
  if (state.filters.order && rows.length) return each(rows, p => paperRow(p, p.id === selected, true));
  if (!rows.length) return empty("No papers match these filters.", action("Clear filters", "clear-filters"));
  let month = "";
  return each(rows, p => {
    const m = monthLabel.format(when(p));
    const label = /^\d{4}$/.test(p.date) ? p.date + ", month not recorded" : m;
    const heading = label === month ? "" : `<h2>${esc(label)}</h2>`;
    month = label;
    return heading + paperRow(p, p.id === selected);
  });
}
const countText = () => (hasFilters() ? filteredPapers().length.toLocaleString("en-US") + " of " : "") + libraryPool().length.toLocaleString("en-US");
/* Position among this catalog's papers in the same area, by citations. */
const areaRank = p => p.conference && p.topics.length ? `<div><dt>Rank in ${esc(topics[p.topics[0]].name)}</dt><dd>${rankedPapers(inTopic(p.topics[0])).findIndex(q => q.id === p.id) + 1}<small> of ${rankedPapers(inTopic(p.topics[0])).length}</small></dd></div>` : "";
function related(p) {
  const people = q => new Set(Object.values(q.leaders || {}).flat().map(a => a.id)), mine = people(p);
  const same = rankedPapers(searchable.filter(q => q.id !== p.id && [...people(q)].some(id => mine.has(id)))).slice(0, 3);
  const near = p.topics[0] ? rankedPapers(inTopic(p.topics[0]).filter(q => q.id !== p.id && !same.includes(q))).slice(0, 4) : [];
  return (same.length ? section("More from these authors", each(same, q => paperRow(q, false, true))) : "") +
    (near.length ? section(`Most cited in ${topics[p.topics[0]].name}`, each(near, q => paperRow(q, false, true)), link("topics/" + p.topics[0], "See the area")) : "");
}
function reader(p) {
  if (!p) return '<div class="sec"><p class="mute">Choose a paper to see its details.</p></div>';
  const linked = R.ideas.filter(i => i.papers.includes(p.id));
  return `<article>
    <a class="back" href="#${esc(papersPath(state.filters))}">← Papers</a>
    <section class="sec"><p class="mute">${marker(p)}${esc(p.venue)}, ${esc(showDate(p))}</p>
      <h1>${esc(p.title)}</h1>${paperAuthors(p)}
      ${paperActions(p)}${paperExcerpt(p)}${social("papers/" + p.id)}</section>
    ${p.summary ? section("Summary", `<p class="big">${esc(p.summary)}</p>`, "", "From the abstract only. Not a full review.") : ""}
    ${p.question && p.method ? `<div class="pair">${section("Question", `<p>${esc(p.question)}</p>`)}${section("Method", `<p>${esc(p.method)}</p>`)}</div>` : ""}
    ${p.citations != null ? `<dl class="facts"><div><dt>Citations</dt><dd>${p.citations.toLocaleString("en-US")}</dd></div>${areaRank(p)}<div><dt>Type</dt><dd>${p.survey ? "Survey" : "Research"}</dd></div></dl>` : ""}
    ${section("Details", defs([
      p.topics.length && ["Research areas", links("topics", p.topics.map(id => topics[id]))],
      p.topics.length && ["Subtopics", subtopicLinks(p)],
      Object.keys(p.leaders).length > 0 && ["Qualifying authors", each(Object.keys(p.leaders), t => `<details><summary>${esc(topics[t].name)} · ${p.leaders[t].length}</summary>${each(p.leaders[t], a => `<p>${person(a)} · ${a.score.toLocaleString()} fractional citations</p>`)}</details>`)],
      ["Sources", links("sources", p.sourceIds.map(id => sources[id])) + (p.sourceRelation ? `<p class="mute small">${esc(p.sourceRelation)}</p>` : "")],
      ["Publication", `${p.kind === "Indexed work" ? "Indexed by OpenAlex" : esc(p.kind)}${hasVenue(p) ? "" : '<span class="warn">, venue not checked</span>'}${p.dateKind === "proceedings-month" ? '<p class="mute small">The date shown is the proceedings month. Acceptance date is unknown.</p>' : ""}`],
      p.doi && ["DOI", out("https://doi.org/" + p.doi, p.doi)],
      p.verifiedOn && ["Record checked", esc(p.verifiedOn)],
      p.citations != null && ["Data", `OpenAlex, ${esc(R.citationDate)}. Areas and paper types are inferred from titles.`],
    ]))}
    ${related(p)}
    ${linked.length ? section("Hypotheses citing this paper", each(linked, ideaMini)) : ""}
  </article>`;
}
const selectedPaper = id => papers[id] || filteredPapers()[0];
function paperPage(id) {
  if (!id) return libraryPage();
  if (!papers[id]) return notFound();
  const p = selectedPaper(id);
  const used = R.sources.filter(s => libraryPool().some(p => p.sourceIds.includes(s.id)));
  return `<div class="split sel">
    <section class="list-pane" aria-label="Paper list">
      <div class="filters">
        <h1>Papers <span id="paperCount" class="num" role="status">${countText()}</span></h1>
        <a class="link to-table" href="#${esc(papersPath(state.filters))}">← Back to table</a>
        <input class="field" type="search" id="f-q" data-filter="q" data-k="f-q" placeholder="Title, author, lab or method" aria-label="Filter papers" value="${esc(state.filters.q)}" autocomplete="off">
        <div class="main-filters">
          ${select("topic", "All areas", areaChoices())}
          ${select("order", "Newest first", SORT_MENU)}
        </div>
        <div id="paper-subtopics">${subtopicPicker(state.filters.topic, state.filters.subtopic, "filter")}</div>
        <details${["source", "kind", "category", "from", "to","citations"].some(k => state.filters[k]) ? " open" : ""}><summary>More filters</summary>
          ${select("source", "All sources", paperSourceChoices(used))}
          <div class="main-filters">
            ${select("category", "Surveys and research", [["survey","Surveys"],["research","Other research"]])}
            ${venueSelect()}
          </div>
          ${select("citations","All citations",citationChoices)}
          <div class="dates">${dateFields(state.filters, "filter")}</div>
          <p class="range-note">${dateHint} Researcher rankings use fractional citations within each area.</p>
          ${action("Reset all","clear-filters","link")}
        </details>
      </div>
      <div class="rows" id="rows">${paperRows(p?.id)}</div>
      <p class="keys"><kbd>j</kbd> <kbd>k</kbd> to move through papers</p>
    </section>
    <section class="reader" id="reader" aria-label="Paper details">${reader(p)}</section>
  </div>`;
}
/* Filter edits update the list in place so the search box keeps focus and caret. */
function applyFilters() {
  state.filters.p="";
  document.querySelectorAll("select[data-filter]").forEach(el => {
    const value = state.filters[el.dataset.filter];
    if (el.dataset.filter === "order" && value && ![...el.options].some(o => o.value === value)) el.add(new Option(SORTS[value][0], value));
    el.value = value;
    el.classList.toggle("set", !!value);
  });
  document.querySelectorAll("[data-years]").forEach(b => {
    b.setAttribute("aria-pressed", b.dataset.years === [state.filters.from, state.filters.to].join(","));
  });
  if ($("#library")) {
    history.replaceState(null, "", "#" + papersPath(state.filters));
    $("#library").innerHTML = libraryTable();
    $("#paperCount").textContent = libraryCount();
    syncPaperSaves();
    return;
  }
  const p = filteredPapers()[0];
  if (p) history.replaceState(null, "", "#papers/" + p.id);
  $("#rows").innerHTML = paperRows(p?.id);
  $("#rows").scrollTop = 0;
  $("#reader").innerHTML = reader(p);
  $("#paperCount").textContent = countText();
}
function stepPaper(delta) {
  const rows = filteredPapers(), current = $("#rows [aria-current]")?.dataset.k.slice(2);
  const next = rows[Math.max(0, Math.min(rows.length - 1, rows.findIndex(p => p.id === current) + delta))];
  if (!next || next.id === current) return;
  history.replaceState(null, "", "#papers/" + next.id);
  render();
  $("#rows [aria-current]")?.scrollIntoView({block: "nearest"});
}

/* ---------- Research areas ---------- */
function topList(title, rows) {
  const top = rankedPapers(rows).slice(0, 20);
  return section(title, top.length ? `<ol class="ranked">${each(top, p => `<li>${paperRow(p, false, true)}</li>`)}</ol>` : empty("No indexed papers in this period."), `<span class="num">${top.length}</span>`);
}
function researcherList(id, rows) {
  const groups = [true,false].map(survey => {
    const authors = new Map();
    for (const p of rows.filter(p => p.survey === survey)) {
      for (const a of p.leaders[id] || []) {
        if (!authors.has(a.id)) authors.set(a.id, {...a, works:[]});
        authors.get(a.id).works.push(p);
      }
    }
    const sorted = [...authors.values()].sort((a,b) => b.score - a.score || a.name.localeCompare(b.name));
    return section(survey ? "Survey authors" : "Research authors",
      each(sorted, a => `<details class="lab-group"><summary>${esc(a.name)} · ${a.score.toLocaleString()} fractional citations</summary>
      ${link("researchers/"+a.id,"Research profile")} · ${out("https://openalex.org/"+a.id,"OpenAlex profile")}${paperList(a.works)}</details>`) || empty("No matching authors."));
  });
  return `<p class="caveat">Scores cover the entire area. Expand an author to see papers matching the current filters.</p><div class="rank-grid">${groups.join("")}</div>`;
}
function topicResults(id, f) {
  if (reversed(f)) return empty("From must be on or before To.");
  const rows = inTopic(id).filter(p => (f.tab !== "surveys" || p.survey) && (f.tab !== "research" || !p.survey) && inRange(p, f) && (!f.subtopic || subtopicsFor(p,id).includes(f.subtopic)));
  if (!rows.length) return empty("No papers match these filters.",link(areaPath(id,{tab:f.tab}),"Clear filters","btn"));
  if (f.tab === "researchers") return researcherList(id, rows);
  if (["surveys", "research"].includes(f.tab) && f.view !== "labs") return section(plural(rows.length, f.tab === "surveys" ? "survey" : "research paper"), paperTable(rows, f.order, true));
  if (f.view === "latest") return section("Newest first", paperList(rows), String(rows.length));
  if (f.view === "labs") {
    const groups = R.sources.filter(s => s.group.endsWith("labs"));
    const grouped = groups.map(s => [s.name, rows.filter(p => p.sourceIds.includes(s.id))]);
    grouped.push(["Other sources", rows.filter(p => !p.sourceIds.some(k => sources[k].group.endsWith("labs")))]);
    return each(grouped.filter(([,pp]) => pp.length), ([name,pp]) =>
      `<details class="lab-group"><summary>${esc(name)} · ${pp.length}</summary>${paperList(pp)}</details>`);
  }
  const surveys = rows.filter(p => p.survey), other = rows.filter(p => !p.survey);
  const shown = new Set([surveys,other].flatMap(g => rankedPapers(g).slice(0,20)));
  const rest = rows.filter(p => !shown.has(p));
  const lists = [surveys.length && topList("Most cited surveys", surveys), other.length && topList("Most cited research papers", other)].filter(Boolean);
  return (lists.length === 2 ? `<div class="rank-grid">${lists.join("")}</div>` : lists[0]) +
    (rest.length ? section("Remaining papers · newest first", paperList(rest), String(rest.length)) : "");
}
/* ---------- Researchers ---------- */
/* Built from each paper's qualifying authors, so a profile covers this catalog's papers, not a full publication record.
   Scores are area-wide fractional citations, the same on every paper in that area. */
const people = new Map();
for (const p of R.papers) for (const [t, rows] of Object.entries(p.leaders)) for (const a of rows) {
  if (!people.has(a.id)) people.set(a.id, {id: a.id, name: a.name, scores: {}, works: []});
  const r = people.get(a.id);
  r.scores[t] = a.score;
  if (!r.works.includes(p)) r.works.push(p);
}
for (const r of people.values()) {
  r.areas = Object.keys(r.scores).sort((a, b) => r.scores[b] - r.scores[a]);
  r.total = Object.values(r.scores).reduce((s, n) => s + n, 0);
}
const allPeople = [...people.values()].sort((a, b) => b.total - a.total || a.name.localeCompare(b.name));
const yearOf = p => Number(dates.get(p)[0].slice(0, 4));
const person = a => !showResearchers ? esc(a.name) : `<a class="link" href="#researchers/${esc(a.id)}">${esc(a.name)}</a>`;
const tally = values => [...values.reduce((m, v) => m.set(v, (m.get(v) || 0) + 1), new Map())].sort(([a, n], [b, m]) => m - n || String(a).localeCompare(b));
/* Include only profile works with a matching publication in the A* catalog. */
const teamPeople = (R.team?.people || []).map(t => {
  const works=t.works.filter(w=>searchable.some(p=>p.url===w.url));
  const areas=tally([...works.flatMap(w=>w.topics),...(t.focus||[])]).map(([id])=>id);
  return {...t,works,ideas:[],team:true,areas,total:works.reduce((s,w)=>s+(w.citations||0),0)};
});
const teamById = byId(teamPeople);
/* The profile's main outside link: OpenAlex when the member has a record there, else the first link they gave. */
const profileLink = r => r.links?.length ? r.links[0] : ["OpenAlex", "https://openalex.org/" + r.id];
const findPerson = id => teamById[id] || people.get(id);

/* Which calls suit a researcher's work. Fit is inferred from research areas and title keywords, matched to each call's scope.
   `topics` lists matching areas, `re` matches titles, and no rule means the call accepts every area. */
const LANGUAGE = ["reasoning", "post-training", "distillation", "efficiency", "evaluation", "personalization", "retrieval", "agents", "architecture"];
const VENUE_FIT = {
  "eacl-srw": {topics: LANGUAGE}, "naacl-srw": {topics: LANGUAGE},
  wild: {topics: ["agents"]}, sais: {topics: ["agents"], re: /secur|safety|robust|adversarial|trustworth|reliab/i},
  "hai-health": {re: /health|clinical|medic|patient|physiolog/i}, rbd: {topics: ["retrieval"], re: /tool|memory|skill|workflow/i},
  aircom: {re: /communit|multilingual|low.resource|cultur|fairness|bias/i}, "iri-short": {topics: ["retrieval"], re: /data integration|information integration|information reuse|data reuse/i},
  ijcai: {}, icml: {}, "iclr-ws": {}, neurips: {}, tmlr: {},
  acl: {topics: LANGUAGE}, emnlp: {topics: LANGUAGE}, colm: {topics: LANGUAGE},
  "sigir-full": {topics: ["retrieval", "personalization"]}, "sigir-short": {topics: ["retrieval", "personalization"]},
  kdd: {topics: ["personalization", "retrieval"], re: /graph|time series|recommend|data mining/i},
  colt: {re: /theor|bound|regret|sample complexity|convergence|provabl/i},
  uai: {re: /uncertain|calibrat|probabilis|bayes|causal|markov decision/i},
  collas: {topics: ["continual-learning"], re: /lifelong|continual/i},
  rlj: {re: /reinforcement learning|\bRL\b|RLHF|markov decision/i},
};
const fitsVenue = (v, p) => {
  const rule = VENUE_FIT[v.id];
  if (!rule) return false;
  if (!rule.topics && !rule.re) return true;
  return (rule.topics || []).some(t => p.topics.includes(t)) || !!rule.re?.test(p.title + " " + (p.summary || ""));
};
/* Every call a paper could go to: open now, expected later, or rolling. */
const callList = () => [...openVenues().map(v => ["open", v]), ...R.venues.expected.map(v => ["expected", v]), ...R.venues.rolling.map(v => ["rolling", v])];
const CALL_ORDER = {open: 0, expected: 1, rolling: 2};
function venueFit(r) {
  const order = CALL_ORDER;
  return callList().map(([status, v]) => ({status, v, works: r.works.filter(p => fitsVenue(v, p))}))
    .filter(x => x.works.length)
    .sort((a, b) => b.works.length - a.works.length || order[a.status] - order[b.status] || !!a.v.workshop - !!b.v.workshop ||
      (a.status === "open" ? closes(nextStep(a.v)[1]) - closes(nextStep(b.v)[1]) : 0));
}
function researcherRows(f) {
  const q = f.q.trim().toLowerCase();
  const rows = allPeople.filter(r => (!f.area || r.scores[f.area]) && (!q || r.name.toLowerCase().includes(q)));
  if (!rows.length) return empty("No researchers match.");
  const sorted = f.area ? rows.slice().sort((a, b) => b.scores[f.area] - a.scores[f.area]) : rows;
  return `<table class="tbl"><thead><tr><th>Researcher</th><th>Research areas</th><th class="r">Papers</th></tr></thead><tbody>${each(sorted.slice(0, 300), r => `<tr>
    <td><a class="name" href="#researchers/${esc(r.id)}">${esc(r.name)}</a><p>${Math.round(f.area ? r.scores[f.area] : r.total).toLocaleString("en-US")} fractional citations</p></td>
    <td data-l="Areas">${esc(r.areas.map(t => topics[t].name).join(", "))}</td><td class="r num" data-l="Papers">${r.works.length}</td></tr>`)}</tbody></table>` +
    (sorted.length > 300 ? `<p class="caveat">Showing the top 300 of ${sorted.length.toLocaleString("en-US")}. Search by name to find others.</p>` : "");
}
const peopleFilters = () => Object.fromEntries(["q", "area"].map(k => [k, route().query.get(k) || ""]));
function researcherPage() {
  const f = peopleFilters();
  const team = teamPeople.length ? section("Our team", `<div class="cards">${each(teamPeople, r => `<a class="sec card" href="#researchers/${esc(r.id)}"><div class="sec-head"><h2>${esc(r.name)}</h2><span class="count">${plural(r.works.length, "work")}</span></div><p>${esc(r.institution || (r.works.length ? "" : "Papers being added"))}</p><p class="mute small">${esc(r.areas.map(t => topics[t].name).join(", "))}</p></a>`)}</div>`, link("tracker", "Submission tracker"), "Profiles, planned submissions and matching calls for each team member.") : "";
  return head("Researchers", `Our team and the ${allPeople.length.toLocaleString("en-US")} top-cited authors behind the catalog. Open a profile to see their research, recent work and the calls that match it.`) + team +
    `<div class="topic-controls"><label>Name<input class="field" type="search" data-people="q" data-k="people-q" value="${esc(f.q)}" placeholder="Search researchers" autocomplete="off"></label>
    <label>Area<select class="field${f.area ? " set" : ""}" data-people="area" data-k="people-area"><option value="">All areas</option>${each(R.topics, t => `<option value="${esc(t.id)}"${f.area === t.id ? " selected" : ""}>${esc(t.name)}</option>`)}</select></label></div>
    ${teamPeople.length ? '<h2 class="sub-title">Top-cited authors</h2>' : ""}<div id="people">${researcherRows(f)}</div><p class="caveat">${selectionNote}</p>`;
}
const countList = rows => `<ul class="lines">${each(rows, ([n, c]) => `<li class="count-row"><span>${n}</span><span class="num mute">${c}</span></li>`)}</ul>`;
/* Calls matching a researcher's work, one compact line each. */
function fitSection(r) {
  const fits = venueFit(r);
  const line = ({status, v, works}) => {
    const step = status === "open" && nextStep(v);
    const when = step ? `${day(step[1])}, ${v.suggested ? "suggested" : v.cutoffUnknown ? "time TBA" : daysLeft(step[1]).toLowerCase()}` : status === "expected" ? `Not announced, last year ${day(v.last)}` : "Rolling";
    return `<div class="fit"><div>${out(v.url, v.name)}<span class="mute small">${esc(v.scope)}${v.workshop ? " · workshop" : ""}${v.short ? ` · short papers, ${esc(v.short)}` : ""}</span></div>
      <span class="small${step && closes(step[1]) - Date.now() < 14 * DAY ? " warn" : ""}">${esc(when)}</span><span class="small mute">${plural(works.length, "matching paper")}</span></div>`;
  };
  return section("Where this research can be submitted", fits.length ? `<div class="fit-list">${each(fits, line)}</div>` : empty(r.works.length ? "No current call matches these research areas." : "Matching calls appear once papers are added.", link("venues", "See all calls")),
    link("venues", "All calls"), `Matched to areas, titles and abstracts, most matches first. Confirm scope and eligibility in each call. Dates checked ${day(R.venues.checkedOn, {dateStyle: "long"})}.`);
}
/* Why a suggested call fits, and its format, for the venue lists on profiles. */
const callWhy = s => [s.areas.length && `Covers ${s.areas.map(t => topics[t].name).join(" and ")}`, s.keyword && `mentions “${s.keyword.toLowerCase()}”`].filter(Boolean).join(", ") || "Open to all areas";
const callLine = (s, notes) => `<div><span>${out(s.v.url, s.v.name)} <span class="mute small">${esc(callWhen(s))}</span></span><span class="mute small">${esc(notes)}</span></div>`;
/* The best calls for one unpublished paper: most relevant first, with why it fits and format notes. */
function paperVenues(w) {
  if (!["Preprint", "Under review", "Project report"].includes(w.kind)) return "";
  const top = suggestCalls({title: w.title, abstract: w.summary, topics: w.topics}).slice(0, 4);
  if (!top.length) return "";
  const reviewed = w.kind === "Under review";
  const notes = s => { const v = s.v; return [callWhy(s), v.workshop && "workshop", v.short && `short papers, ${v.short}`,
    /non-archival/i.test(v.note || "") && (reviewed ? "non-archival, so it may take work under review elsewhere" : "non-archival")].filter(Boolean).join(" · "); };
  return `<details class="fold"><summary>Best venues for this paper · ${top.length}</summary><div class="paper-venues">
    ${reviewed ? `<p class="small warn">Under review now. Most calls forbid parallel submission, so plan these for after the decision, or pick a non-archival workshop.</p>` : ""}
    ${each(top, s => callLine(s, notes(s)))}</div></details>`;
}
/* Catalog papers closest to a member's work: how many of their reading topics a title touches, then shared areas, then citations.
   Each topic in the pattern counts once, so "agent" and "agents" are not double-counted. */
function readingFor(r) {
  if (!r.reading) return [];
  const terms = r.reading.split("|").map(t => new RegExp(`\\w*(?:${t})\\w*`, "i"));
  return R.papers.map(p => ({p, hits: terms.map(re => p.title.match(re)?.[0].toLowerCase()).filter(Boolean), shared: p.topics.filter(t => r.areas.includes(t)).length}))
    .filter(x => x.hits.length)
    .sort((a, b) => b.hits.length - a.hits.length || b.shared - a.shared || (b.p.citations || 0) - (a.p.citations || 0)).slice(0, 8);
}
const ideaText = i => [i.title, "", i.grounding, "", ...[["Problem", i.problem], ["Hypothesis", i.hypothesis], ["First experiment", i.approach], ["Evaluation", i.evaluation], ["Main risk", i.risk]].map(([k, v]) => `${k}: ${v}`),
  "", `Areas: ${i.topics.map(t => topics[t]?.name || t).join(", ")}`, "", "Suggested in ResearchOS. Novelty not yet checked."].join("\n");
async function shareIdea(i) {
  const text = ideaText(i);
  if (!navigator.share) return copyText(text);
  try { await navigator.share({title: i.title, text}); }
  catch (e) { if (e.name !== "AbortError") copyText(text); }
}
function profileIdea(r, i, n) {
  const calls = suggestCalls({title: i.title, abstract: `${i.problem} ${i.hypothesis}`, topics: i.topics}).slice(0, 3);
  return `<article class="plan lab-idea" id="idea-${n + 1}">
    <div class="plan-head"><h3>${n + 1}. ${esc(i.title)}</h3><span class="chips">${each(i.topics, t => `<span>${esc(topics[t].name)}</span>`)}</span></div>
    <p class="small mute">${esc(i.grounding)}</p>
    <p class="idea-claim">${esc(i.hypothesis)}</p>
    <details class="fold"><summary>Problem, first experiment, evaluation and risk</summary>
      <dl class="defs">${each([["Problem", i.problem], ["First experiment", i.approach], ["Evaluation", i.evaluation], ["Main risk", i.risk]], ([k, v]) => `<div><dt>${k}</dt><dd>${esc(v)}</dd></div>`)}</dl></details>
    ${calls.length ? `<details class="fold"><summary>Best venues for this idea · ${calls.length}</summary><div class="paper-venues">${each(calls, s => callLine(s, [callWhy(s), s.v.workshop && "workshop", s.v.short && `short papers, ${s.v.short}`].filter(Boolean).join(" · ")))}</div></details>` : ""}
    <div class="actions"><button class="btn" data-idea="${esc(r.id)}|${n}" data-do="share">Share</button><button class="btn" data-idea="${esc(r.id)}|${n}" data-do="track">Add to tracker</button></div>
  </article>`;
}
/* Profiles are split into tabs so each view stays short. The tab is in the URL, so a link can open one directly. */
function profileShell(r, header, tabs, views) {
  const shown = tabs.filter(([, , n]) => n !== 0);
  const want = route().query.get("tab") || "overview", active = shown.some(([k]) => k === want) ? want : "overview";
  const nav = `<nav class="area-tabs profile-tabs" aria-label="Profile sections">${each(shown, ([k, label, n]) =>
    `<a href="#researchers/${esc(r.id)}${k === "overview" ? "" : "?tab=" + k}"${k === active ? ' aria-current="page"' : ""}>${label}${n ? ` <span class="num">${n}</span>` : ""}</a>`)}</nav>`;
  return `<nav class="area-trail" aria-label="Breadcrumb">${link("researchers", "Researchers")} / ${esc(r.name)}</nav>` + header + nav + `<div class="profile-view">${views[active]()}</div>`;
}
const tabLink = (r, tab, label) => link(`researchers/${r.id}?tab=${tab}`, label);
const chipLinks = ids => `<span class="chips">${each(ids, t => `<a href="#topics/${esc(t)}">${esc(topics[t].name)}</a>`)}</span>`;
const factsRow = rows => `<dl class="facts compact">${each(rows, ([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`)}</dl>`;
function teamDetail(r) {
  const year = w => Number(w.date.slice(0, 4));
  const works = r.works.slice().sort((a, b) => b.date.localeCompare(a.date));
  const ideas = r.ideas || [], reading = readingFor(r);
  const workRow = w => `<div class="row">${w.url ? `<a class="t" href="${esc(w.url)}" target="_blank" rel="noopener">${esc(w.title)} <span aria-hidden="true">↗</span></a>` : `<span class="t">${esc(w.title)}</span>`}
    <span class="m">${esc([w.venue, w.kind, year(w)].join(", "))}${w.citations != null ? cites(w) : ""}${w.authors !== r.name ? " · " + esc(w.authors) : ""}</span>
    ${w.summary ? `<p class="small">${esc(w.summary)}</p>` : ""}
    <p class="small row-links">${w.url ? out(w.url, "Open paper") : `<span class="mute">${w.kind === "Under review" ? "Not linked while under double-blind review" : "No link yet"}</span>`}${w.alsoAt ? each(w.alsoAt, ([n, u]) => out(u, "Also on " + n)) : ""}</p>
    ${paperVenues(w)}</div>`;
  const brief = w => `<a class="row" href="#researchers/${esc(r.id)}?tab=papers"><span class="t">${esc(w.title)}</span><span class="m">${esc([w.venue, w.kind, year(w)].join(", "))}</span></a>`;
  const coauthors = tally(works.flatMap(w => w.authors.split(", ").filter(a => a !== r.name)));
  const years = works.length ? [year(works.at(-1)), year(works[0])] : [];
  const [site, url] = profileLink(r);
  const about = [r.role || r.institution, !r.links && `From their OpenAlex record, checked ${day(R.team.checkedOn, {dateStyle: "long"})}`].filter(Boolean).join(". ");
  const header = head(r.name, about ? about + "." : "Team member.", `<span class="head-links">${each(r.links?.slice(1) || [], ([n, u]) => out(u, n))}${out(url, (r.links ? "" : "Full record on ") + site, "btn")}</span>`) + social("researchers/" + r.id);
  const noPapers = empty(`${r.name.split(" ")[0]}'s papers have no matches in this A* catalog.`);
  return profileShell(r, header, [["overview", "Overview"], ["papers", "Papers", works.length], ["ideas", "Ideas", ideas.length], ["reading", "Reading", reading.length], ["submit", "Submit"]], {
    overview: () => factsRow([["Works", works.length], ["Citations", works.some(w => w.citations != null) ? r.total.toLocaleString("en-US") : "–"], ["Years", !years.length ? "–" : years[0] === years[1] ? years[0] : years.join("–")], ["Ideas", ideas.length]]) +
      `<div class="two"><div>
        ${section("Latest work", works.length ? each(works.slice(0, 3), brief) : noPapers, works.length > 3 ? tabLink(r, "papers", `All ${works.length}`) : "")}
        ${ideas.length ? section("Ideas to work on", each(ideas, (i, n) => `<a class="row" href="#researchers/${esc(r.id)}?tab=ideas"><span class="t">${n + 1}. ${esc(i.title)}</span><span class="m">${esc(i.grounding)}</span></a>`), tabLink(r, "ideas", "Open ideas")) : ""}
      </div><div>
        ${section("Research areas", r.areas.length ? chipLinks(r.areas) : `<p class="mute">Added with their papers.</p>`)}
        ${r.interests ? section("Interests", `<span class="chips">${each(r.interests, x => `<span>${esc(x)}</span>`)}</span>`) : ""}
        ${works.length ? section("Where the work appears", countList(tally(works.map(w => w.venue)).map(([n, c]) => [esc(n), c]))) : ""}
        ${coauthors.length ? section("Collaborators", countList(coauthors.map(([n, c]) => [esc(n), plural(c, "work")]))) : ""}
        ${r.service ? section("Academic service", `<ul class="lines">${each(r.service, x => `<li>${esc(x)}</li>`)}</ul>`) : ""}
      </div></div>`,
    papers: () => section("Papers", works.length ? each(works, workRow) : noPapers, `<span class="num">${works.length}</span>`, "Newest first. Open “Best venues” under a paper to see where it could go."),
    ideas: () => section("Ideas to work on", each(ideas, (i, n) => profileIdea(r, i, n)), "",
      `Written by Claude from ${r.name.split(" ")[0]}'s own papers. Novelty is unverified, so check the literature before starting.`),
    reading: () => section("Papers to read next", each(reading, ({p, hits}) => paperRow(p, false, true).replace("</a>", `<span class="m">Related: ${esc(hits.join(", "))}</span></a>`)), "",
      "Top-cited catalog papers closest to this work, by topic words in the title and shared research areas."),
    submit: () => section("Planned submissions", `<div data-plans="${esc(r.id)}"></div>`, `<button class="btn main" data-plan="new" data-researcher="${esc(r.id)}">Add a paper</button>`, "Shared with the team through GitHub.") + fitSection(r),
  });
}
function researcherDetail(id) {
  if (teamById[id]) return teamDetail(teamById[id]);
  const r = people.get(id);
  if (!r) return notFound();
  const works = rankedPapers(r.works);
  const latest = Math.max(...works.map(yearOf));
  const current = newest(works.filter(p => yearOf(p) >= latest - 1));
  const earlier = works.filter(p => !current.includes(p));
  const focus = tally(works.flatMap(p => p.topics.flatMap(t => subtopicsFor(p, t)))).filter(([n]) => n !== "General & other");
  const recentFocus = tally(current.flatMap(p => p.topics.flatMap(t => subtopicsFor(p, t)))).filter(([n]) => n !== "General & other");
  /* An author can qualify in several areas of one paper, so count each paper once per collaborator. */
  const uniqueCo = tally(works.flatMap(p => [...new Set(Object.values(p.leaders).flat().map(a => a.id))].filter(x => x !== id)))
    .map(([aid, n]) => [people.get(aid), n]).sort(([a, n], [b, m]) => m - n || b.total - a.total).slice(0, 10);
  const citations = works.reduce((s, p) => s + (p.citations || 0), 0);
  const years = [Math.min(...works.map(yearOf)), latest];
  const header = head(r.name, `Works in ${r.areas.map(t => topics[t].name).join(", ")}. This profile covers ${plural(works.length, "published paper")} in the catalog, not a complete record.`, out("https://openalex.org/" + r.id, "Full record on OpenAlex", "btn")) + social("researchers/" + r.id);
  return profileShell(r, header, [["overview", "Overview"], ["papers", "Papers", works.length], ["submit", "Submit"]], {
    overview: () => factsRow([["Papers here", works.length], ["Citations", citations.toLocaleString("en-US")], ["Years", years[0] === years[1] ? years[0] : years.join("–")]]) +
      `<div class="two"><div>
        ${section("Current research", (recentFocus.length ? `<p>Recent focus: ${esc(recentFocus.slice(0, 5).map(([n]) => n).join(", "))}.</p>` : "") + each(current.slice(0, 3), p => paperRow(p, false, true)), works.length > 3 ? tabLink(r, "papers", `All ${works.length}`) : "", `Papers from ${latest - 1}–${latest}, their newest in the catalog.`)}
        ${focus.length ? section("Research themes", `<span class="chips">${each(focus.slice(0, 8), ([n]) => `<span>${esc(n)}</span>`)}</span>`, "", "Subtopics inferred from paper titles.") : ""}
      </div><div>
        ${section("Research areas", `<ul class="lines">${each(r.areas, t => `<li class="count-row">${link("topics/" + t + "?tab=researchers", topics[t].name)}<span class="num mute">${Math.round(r.scores[t]).toLocaleString("en-US")}</span></li>`)}</ul>`, "", "Fractional citations in each area.")}
        ${section("Published in", countList(tally(works.map(venue)).map(([n, c]) => [esc(n), c])))}
        ${uniqueCo.length ? section("Frequent collaborators", countList(uniqueCo.slice(0, 6).map(([a, n]) => [person(a), plural(n, "paper")])), "", "Among top-cited authors in the catalog.") : ""}
      </div></div>`,
    papers: () => section("Current research", each(current, p => paperRow(p, false, true)), `<span class="num">${current.length}</span>`) +
      (earlier.length ? section("Earlier research", each(earlier, p => paperRow(p, false, true)), `<span class="num">${earlier.length}</span>`, "Most cited first.") : ""),
    submit: () => fitSection(r),
  });
}
function updatePeople() {
  const f = Object.fromEntries([...document.querySelectorAll("[data-people]")].map(el => [el.dataset.people, el.value]));
  const q = new URLSearchParams(Object.entries(f).filter(([, v]) => v)).toString();
  history.replaceState(null, "", "#researchers" + (q ? "?" + q : ""));
  $("#people").innerHTML = researcherRows(f);
  document.querySelectorAll("select[data-people]").forEach(el => el.classList.toggle("set", !!el.value));
}

/* ---------- Ideas ---------- */
const ideaFacts = i => [["Baseline", i.baseline], ["Measured by", i.metric], ["Pilot", i.compute], ["Main risk", i.risk]];
function ideaPage() {
  const rows = R.ideas.filter(i => state.ideaStatus === "all" || ideaStatus(i.id) === state.ideaStatus);
  return head("Hypotheses", "Illustrative proposals drawn from the catalog. Novelty is unverified, and shortlisting is a planning note that does not approve an experiment.",
    `<div class="seg" role="group" aria-label="Filter by status">${each(["all", ...STATUSES], s => `<button data-idea-filter="${s}" data-k="i-${s}" aria-pressed="${state.ideaStatus === s}">${s === "all" ? "All" : s}</button>`)}</div>`) +
    (rows.length ? each(rows, i => `<article class="sec idea"><div class="sec-head"><h2>${link("ideas/" + i.id, i.title, "")}</h2>${decide(i.id)}</div>
      <p class="big">${esc(i.hypothesis)}</p>
      <dl class="meta">${each(ideaFacts(i), ([k, v]) => `<div><dt>${k}</dt><dd>${esc(v)}</dd></div>`)}</dl></article>`) : `<div class="sec">${empty(`No hypotheses are ${state.ideaStatus.toLowerCase()}.`)}</div>`);
}
function ideaDetail(id) {
  const i = ideas[id];
  if (!i) return notFound();
  return link("ideas", "← Hypotheses", "back") +
    `<header class="head"><div><h1>${esc(i.title)}</h1><p class="lead">${esc(i.hypothesis)}</p></div>${decide(id)}</header>
    <p class="warn">Novelty unverified. A literature review and human approval come before any experiment.</p>
    <div class="two">${section("Proposed study", defs([...ideaFacts(i).map(([k, v]) => [k, esc(v)]), ["Research area", links("topics", [topics[i.topic]])]]))}
    ${section("Supporting papers", i.papers.length ? paperList(i.papers.map(x => papers[x])) : empty("No supporting papers meet the current publication and author criteria."))}</div>`;
}

/* ---------- Sources ---------- */
function sourcePage() {
  const on = R.sources.filter(s => state.sourceConfig[s.id]).length;
  return head("Sources", `Labs, proceedings and indexes behind the catalog. ${on} of ${R.sources.length} are included in simulated runs, and the switches affect nothing else. ACL scans produce a separate review queue before catalog updates.`) +
    each(GROUPS, g => {
      const rows = R.sources.filter(x => x.group === g);
      return rows.length ? section(g, `<table class="tbl src"><thead><tr><th>Source</th><th>Papers</th><th class="r">In simulation</th></tr></thead><tbody>${each(rows, x => {
        const n = inSource(x.id).length;
        return `<tr><td>${link("sources/" + x.id, x.name, "name")}<p>${esc(x.desc)}</p></td>
          <td class="num" data-l="Papers">${n ? link(papersPath({source: x.id}), n) : '<span class="mute">0</span>'}</td>
          <td class="r" data-l="In simulation"><button class="switch" role="switch" aria-checked="${!!state.sourceConfig[x.id]}" aria-label="Include ${esc(x.name)} in simulated runs" data-action="source-toggle" data-id="${esc(x.id)}" data-k="s-${esc(x.id)}"></button></td></tr>`;
      })}</tbody></table>`) : "";
    });
}
function sourceDetail(id) {
  const s = sources[id];
  if (!s) return notFound();
  const rows = inSource(id);
  const lab = s.group.endsWith("labs");
  const top = new Set(rankedPapers(rows).slice(0,20));
  const others = lab ? rows.filter(p => !top.has(p)) : rows;
  const ts = R.topics.map(t => [t, rows.filter(p => p.topics.includes(t.id)).length]).filter(x => x[1]).sort((a, b) => b[1] - a[1]);
  return link("sources", "← Sources", "back") + head(s.name, s.desc + (lab ? " Papers are ordered by OpenAlex citations within this catalog. Affiliations may cover the wider institution." : ""), out(s.url, "Official site", "btn")) +
    `<div class="two"><div>${lab ? topList("Top papers", rows) : ""}${others.length ? section(lab ? "Remaining papers" : plural(rows.length, "paper"), paperList(others) + venueKey) : ""}${rows.length ? link(papersPath({source:id}), "All " + rows.length + " in reader") : ""}</div>
    ${section("Research areas", ts.length ? `<ul class="lines">${each(ts, ([t, n]) => `<li style="display:flex;justify-content:space-between">${link("topics/" + t.id, t.name)}<span class="num">${n}</span></li>`)}</ul>` : empty("No coverage yet."))}</div>`;
}

/* ---------- Agents and workflow ---------- */
const agentTable = rows => `<table class="tbl agt"><thead><tr><th>Agent</th><th>Produces</th><th>Hands off to</th></tr></thead><tbody>${each(rows, a => `<tr>
  <td>${link("agents/" + a.id, a.name, "name")}<p>${esc(a.description)}</p></td><td data-l="Produces"><div>${each(a.outputs, o => `<div>${esc(o)}</div>`)}</div></td><td data-l="Hands off to">${links("agents", a.next.map(n => agents[n]))}</td></tr>`)}</tbody></table>`;
const inPhase = id => R.agents.filter(a => a.phase === id);
const agentDirectory = () => head("Agents", `${R.agents.length} specified roles, each with fixed inputs, outputs and gates. None are connected to live models.`) +
  each(R.phases, p => section(p.name, agentTable(inPhase(p.id)), "", p.description));
function agentDetail(id) {
  const a = agents[id];
  if (!a) return notFound();
  const prev = R.agents.filter(x => x.next.includes(id));
  const contract = {agent_id: a.id, run_id: "<workflow-run-id>", read_from: a.inputs, write_to: a.outputs, quality_gates: a.gates, execution_status: "planned"};
  return link("agents", "← Agents", "back") + head(a.name, a.description) +
    section("At a glance", defs([["Role", esc(a.role)], ["Phase", esc(phases[a.phase].name)],
      ["Receives from", prev.length ? links("agents", prev) : "Source registry or scan trigger"],
      ["Hands off to", links("agents", a.next.map(n => agents[n]))],
      ["Planned tools", esc(a.tools.join(", "))]])) +
    `<div class="half">${section("Inputs", lines(a.inputs))}${section("Outputs", lines(a.outputs))}</div>
    <div class="half">${section("Procedure", `<ol class="steps">${each(a.steps, s => `<li><span>${esc(s)}</span></li>`)}</ol>`)}${section("Gates", lines(a.gates))}</div>
    <details class="sec"><summary>Message contract</summary><pre>${esc(JSON.stringify(contract, null, 2))}</pre><p class="caveat">Illustrative. No live provider is connected.</p></details>`;
}

/* Drawn from each agent's phase and `next` list, so it stays true to data.js. */
function workflowGraph() {
  const X = [1, 300, 650, 970], W = 220, H = 60, STEP = 96, TOP = 40;
  const pos = {};
  R.phases.forEach((p, c) => inPhase(p.id).forEach((a, r) => { pos[a.id] = {c, r, x: X[c], y: TOP + r * STEP}; }));
  const edges = R.agents.flatMap(a => a.next.map(n => [pos[a.id], pos[n]]));
  const edge = ([a, b]) => {
    if (a.c === b.c && b.r > a.r) return `<path class="e" marker-end="url(#ah)" d="M${a.x + W / 2} ${a.y + H}V${b.y - 2}"/>`;
    if (a.c === b.c) {
      const right = a.c === X.length - 1, x = right ? a.x + W : a.x, bulge = x + (right ? 38 : -38);
      return `<path class="e back-edge" marker-end="url(#ab)" d="M${x} ${a.y + H / 2}C${bulge} ${a.y + H / 2} ${bulge} ${b.y + H / 2 + 12} ${x + (right ? 2 : -2)} ${b.y + H / 2 + 12}"/>`;
    }
    const x1 = a.x + W, y1 = a.y + H / 2, x2 = b.x - 2, y2 = b.y + H / 2 - (b.c > 1 ? 8 : 0), m = (x1 + x2) / 2;
    return `<path class="e" marker-end="url(#ah)" d="M${x1} ${y1}C${m} ${y1} ${m} ${y2} ${x2} ${y2}"/>`;
  };
  const node = a => { const p = pos[a.id]; return `<a href="#agents/${a.id}" aria-label="${esc(a.name + ", " + a.role)}"><rect x="${p.x}" y="${p.y}" width="${W}" height="${H}" rx="6"/><text x="${p.x + 14}" y="${p.y + 26}">${esc(a.name)}</text><text class="ro" x="${p.x + 14}" y="${p.y + 46}">${esc(a.role)}</text></a>`; };
  const gate = (x, y, w, rows) => `<g class="gate"><rect x="${x}" y="${y}" width="${w}" height="${rows.length * 18 + 14}" rx="6"/>${each(rows, (t, i) => `<text x="${x + w / 2}" y="${y + 21 + i * 18}">${t}</text>`)}</g>`;
  const lastCol = inPhase(R.phases[3].id).length, endY = TOP + lastCol * STEP;
  return `<div class="scroll"><svg class="graph" viewBox="0 0 1240 ${TOP + 3 * STEP + H + 4}" role="group" aria-label="Agent handoffs by phase">
    <defs><marker id="ah" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto"><path d="M0 0 8 4 0 8z" style="fill:var(--mute);stroke:none"/></marker><marker id="ab" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto"><path d="M0 0 8 4 0 8z" style="fill:var(--acc);stroke:none"/></marker></defs>
    ${R.phases.map((p, c) => `<text class="ph" x="${X[c]}" y="20">${esc(p.name)}</text>`).join("")}
    ${each(edges, edge)}<path class="e" marker-end="url(#ah)" d="M${X[3] + W / 2} ${endY - STEP + H}V${endY - 2}"/>
    ${each(R.agents, node)}${gate(538, TOP + STEP + 5, 74, ["Human", "approval"])}${gate(X[3], endY, W, ["Human authorizes submission"])}
  </svg></div>`;
}
const workflow = () => head("How ResearchOS works", workspace.active?
  "Discover papers, compare evidence and save a research question. Review it in Projects before planning an experiment.":
  "Explore the proposed agent roles and try the simulation.") +
  section("How agents hand off work", workflowGraph() + `<p class="key"><span><i></i>Handoff</span><span><i class="d"></i>Returned for revision</span><span><i class="g"></i>Human decision</span></p>`, "", "Select an agent to see its inputs, outputs and gates.") +
  `<div class="half">${section("Review outcomes", defs([["Advance", "Scientific validation passes and an authorized person approves."], ["Revise", "The reviewer finds issues and the originating agent gets structured feedback."], ["Reject", "Evidence is insufficient, novelty is missing, the study is infeasible, or the revision budget is spent."]]))}
  ${section("What the orchestrator enforces", lines(["Deterministic state transitions", "Structured JSON input and output contracts", "A shared evidence and artifact store", "Bounded revision loops", "Explicit errors, costs and audit trail"]))}</div>
  <section class="sec"><div class="sec-head"><h2>Available tools</h2></div>${defs([
    ["Research",workspace.active?"Local paper search, source comparisons and rule-based project reviews.":"Paper library, map and submission calendar."],
    ["Simulation","A walkthrough of agent handoffs using sample data."],
    ["Experiments","Plan studies and record results here. Training and submission happen outside ResearchOS."]
  ])}</section>`;

/* ---------- Experiments and publications ---------- */
const publications = () => head("Publications", "No manuscript has been drafted and nothing has been submitted.", link("venues", "See where to submit", "btn")) +
  section("Required before submission", lines(["Validated experiment results and reproducibility report", "Verified bibliography and evidence-backed claims", "Independent internal review and revisions", "Current venue-specific disclosure and formatting requirements", "Human authorization"])) +
  section("Responsible agents", agentTable(inPhase("publication")));

/* ---------- Simulated runs ---------- */
const simSteps = [
  ["scout", "Inspects the selected sources."],
  ["paper-intelligence", "Passes catalog records to analysis."],
  ["topic-intelligence", "Maps records to the taxonomy."],
  ["gap-discovery", "Prepares an illustrative gap dossier."],
  ["research-scientist", "Uses an existing hypothesis as the handoff."],
  ["portfolio-reviewer", "Stops for human review. Novelty is not cleared."],
];
function runHistory() {
  const r = state.run, active = r && r.status !== "Complete";
  const scoped = r && (r.scope === ALL_SCOPE ? R.papers : R.papers.filter(p => p.topics.some(id => topics[id].name === r.scope)));
  const control = !active ? action("Run simulation", "run", "btn main") : r.status === "Running" ? action("Pause", "pause") : action("Resume", "resume", "btn main");
  return head("Runs", "Simulations replay the agent handoffs on catalog data. They query no sources and call no models.", control) +
    (r ? `<div class="two">${section(r.status === "Complete" ? "Latest run, complete" : `Current run, ${r.status.toLowerCase()}`, `<ol class="steps">${each(simSteps.map((s, i) => [...s, i]), ([id, text, i]) => `<li class="${i < r.step ? "done" : i === r.step ? "now" : "todo"}"><div>${link("agents/" + id, agents[id].name, "")}<p>${esc(text)}</p></div></li>`)}</ol>`)}
      ${section("Run details", defs([["Started", esc(stamp(r.started))], ["Scope", esc(r.scope)], ["Sources", r.sourceIds.length], ["Matching papers", scoped.length], ["Compute", "None"], ["Human approval", '<span class="warn">Not granted</span>']]))}</div>`
      : `<div class="sec">${empty("No runs yet. Run a simulation to step through the first six handoffs.")}</div>`) +
    (state.history.length ? section("Completed runs", `<table class="tbl"><thead><tr><th>Started</th><th>Scope</th><th class="r">Sources</th></tr></thead><tbody>${each(state.history.slice().reverse(), x => `<tr><td>${esc(stamp(x.started))}</td><td>${esc(x.scope)}</td><td class="r num" data-l="Sources">${x.sourceIds?.length ?? ""}</td></tr>`)}</tbody></table>`) : "");
}
function startRunDialog() {
  if (state.run && state.run.status !== "Complete") return go("runs");
  const n = R.sources.filter(s => state.sourceConfig[s.id]).length;
  openDialog("Run simulation", `<form class="form" id="runForm"><h2>Run simulation</h2>
    <p class="mute">Steps through the six discovery and ideation handoffs using the ${R.papers.length} catalog papers and ${plural(n, "selected source")}. Nothing is fetched and no model is called.</p>
    <label>Research area<select class="field" id="scope"><option>${ALL_SCOPE}</option>${each(R.topics, t => `<option>${esc(t.name)}</option>`)}</select></label>
    <div class="actions"><button class="btn main" type="submit">Start</button><button class="btn" type="button" data-action="close">Cancel</button></div></form>`);
}
function tick() {
  const r = state.run;
  if (r?.status !== "Running") return;
  r.step++;
  if (r.step >= simSteps.length) {
    r.step = simSteps.length;
    r.status = "Complete";
    state.history.push({...r});
    put("history", state.history);
    toast("Simulation complete. Waiting for human review.");
  }
  put("run", r);
  if (route().page === "runs") render();
  if (r.status === "Running") timer = setTimeout(tick, 1000);
}
function startRun(scope) {
  state.run = {id: Date.now(), started: Date.now(), scope, sourceIds: R.sources.filter(s => state.sourceConfig[s.id]).map(s => s.id), status: "Running", step: 0};
  put("run", state.run);
  $("#dialog").close();
  go("runs");
  clearTimeout(timer);
  timer = setTimeout(tick, 900);
}

/* ---------- Dialog, search, toast ---------- */
function openDialog(label, html) {
  const d = $("#dialog");
  d.setAttribute("aria-label", label);
  d.innerHTML = html;
  if (!d.open) d.showModal();
}
function toast(msg) {
  const el = $("#toast");
  el.textContent = msg;
  el.hidden = false;
  clearTimeout(toast.t);
  toast.t = setTimeout(() => { el.hidden = true; }, 3300);
}
const searchIndex = [
  ["Papers", newest(searchable).map(p => ["papers/" + p.id, p.title, `${venue(p)}, ${firstAuthor(p)}`, paperText(p)])],
  ...showResearchers ? [["Researchers", [...teamPeople, ...allPeople].map(r => ["researchers/" + r.id, r.name, r.areas.map(t => topics[t].name).join(", "), r.name])]] : [],
  ["Models", allModels().map(m => ["models?view=families&q=" + encodeURIComponent(m.name), m.name, `${m.company} · ${archName(m.arch)}`, [m.name, m.company, m.arch, ...m.features].join(" ")])],
  ["Research areas", R.topics.map(t => ["topics/" + t.id, t.name, "", [t.name, ...t.sub, ...subtopicOptions(t.id).map(([name]) => name)].join(" ")])],
  ["Research proposals", proposals.briefs.map(b=>["inventory/"+b.id,b.title,b.venue,b.title+" "+b.question])],
  ["Paper methods", R.workflowData.papers.filter(p=>p.idea).map(p=>["inventory/"+p.id,p.title,p.venue,p.title+" "+p.idea])],
  ["Sources", R.sources.map(s => ["sources/" + s.id, s.name, "", s.name])],
  ["Where to submit", [...R.venues.open, ...R.venues.expected, ...R.venues.rolling].map(v => ["venues/" + v.id, v.name, v.scope, v.name + " " + v.scope])],
  ["Call for reviewers", R.reviewers.calls.map(c => ["reviewers/" + c.id, c.name, c.role, c.name + " reviewer review " + c.scope])],
  ["Agents", R.agents.map(a => ["agents/" + a.id, a.name, "", a.name + " " + a.role])],
];
function openSearch() {
  closeNavigation();
  openDialog("Search", `<input class="pal-in" id="globalSearch" type="text" role="combobox" aria-expanded="true" aria-controls="results" aria-label="Search everything" placeholder="Search papers, ${showResearchers ? "researchers, " : ""}labs, topics" autocomplete="off"><div class="results" id="results" role="listbox" aria-label="Results"></div>`);
  globalSearch("");
}
function globalSearch(q) {
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  const paperWords = paperKeywords(q);
  let n = 0;
  $("#results").innerHTML = searchIndex.map(([group, rows]) => {
    const hits = rows.filter(r => (group==="Papers" ? paperWords : words).every(w => r[3].toLowerCase().includes(w))).slice(0, q ? 6 : 3);
    return hits.length ? `<p>${group}</p>` + each(hits, ([path, title, sub]) => `<a role="option" tabindex="-1" id="opt-${n}" aria-selected="${!n++}" href="#${esc(path)}" data-action="search-result">${esc(title)}${sub ? `<small>${esc(sub)}</small>` : ""}</a>`) : "";
  }).join("") || "<p>Nothing matches.</p>";
  pick(0);
}
function pick(delta) {
  const opts = [...document.querySelectorAll("#results [role=option]")];
  if (!opts.length) return $("#globalSearch").removeAttribute("aria-activedescendant");
  const next = (opts.findIndex(o => o.ariaSelected === "true") + delta + opts.length) % opts.length;
  opts.forEach((o, i) => o.setAttribute("aria-selected", i === next));
  $("#globalSearch").setAttribute("aria-activedescendant", opts[next].id);
  if (delta) opts[next].scrollIntoView({block: "nearest"});
}

/* ---------- Render ---------- */
const NAV = [
  ...(workspace.active?[
    ["discover","Discover","Research"],["projects","Projects"],["experiments","Experiments"],
    ["papers","Paper library","Reference"],["inventory","Idea library"],["topics","Area guides"]
  ]:[
    ["pipeline","Pipeline","Workspace"],["drafts","My drafts"],["experiments","Experiments"],
    ["papers","Papers","Explore"],["inventory","Research ideas"],["topics","Areas"]
  ]),
  ["overview","Map"], ["models","Models"], ["researchers","Researchers"],
  ["venues","Find a venue","Publication"], ["tracker","Submission tracker"], ["workflow","About"]
].filter(([key]) => showResearchers || key !== "researchers");
const navIcons = {
  discover:'<circle cx="10" cy="10" r="8"/><path d="m14 6-2.5 5.5L6 14l2.5-5.5z"/>',
  projects:'<path d="M2 5h6l2 2h8v10H2zM2 10h16"/>',
  pipeline:'<path d="M2 3h16v14H2zM7 3v14m6-14v14M2 8h5m6 3h5"/>',
  drafts:'<path d="M11 4H3v13h13v-7M8 12l1-4 7-7 3 3-7 7z"/>',
  intelligence:'<path d="M2 17h16M4 13V9m6 4V3m6 10V6"/>',
  inventory:'<path d="M8 18h4M7 15v-2a6 6 0 1 1 6 0v2zM10 15V9"/>',
  reviews:'<path d="M3 3h14v12H9l-4 3v-3H3zM7 9l2 2 4-5"/>',
  tracker:'<rect x="3" y="3" width="14" height="14" rx="2"/><path d="M7 3v14m6-14v14"/>',
  experiments: '<path d="M7 2h6M8 2v6L3 16q-1 2 1 2h12q2 0 1-2l-5-8V2M6 12h8"/>',
  researchers: '<circle cx="8" cy="6" r="3"/><path d="M2 17v-1a6 5 0 0 1 12 0v1M14 3a3 3 0 0 1 0 6m1 3q3 1 3 5"/>',
  models: '<path d="m10 2 8 4.5v7L10 18l-8-4.5v-7zM2 6.5l8 4.5 8-4.5M10 11v7"/>',
  overview: '<circle cx="5" cy="6" r="2.5"/><circle cx="15" cy="4" r="2"/><circle cx="12" cy="15" r="2.5"/><path d="m7.5 5.5 5.5-1M6.5 8l4 5M14.5 6l-2 6.5"/>',
  topics: '<rect x="2.5" y="2.5" width="6" height="6" rx="1"/><rect x="11.5" y="2.5" width="6" height="6" rx="1"/><rect x="2.5" y="11.5" width="6" height="6" rx="1"/><rect x="11.5" y="11.5" width="6" height="6" rx="1"/>',
  papers: '<path d="M4 2h8l4 4v12H4zM12 2v4h4M7 10h6M7 13h4"/>',
  venues: '<path d="M10 13V2m-4 4 4-4 4 4M3 12v5h14v-5"/>',
  workflow: '<circle cx="10" cy="10" r="8"/><path d="M10 9v5M10 6v.3"/>'
};
document.querySelector(".brand").href=workspace.active?"#discover":"#topics";
const primaryNav = $("#nav");
primaryNav.innerHTML = each(NAV, ([key, label, group]) =>
  `${group ? `<span class="nav-heading">${group}</span>` : ""}<a href="#${key}"><svg aria-hidden="true" viewBox="0 0 20 20" width="19" height="19">${navIcons[key]}</svg>${label}</a>`);

// Native popovers handle outside clicks, Escape and keyboard focus on small screens.
const mobileNav = matchMedia("(max-width: 860px)");
function syncNavigation() {
  if (mobileNav.matches) primaryNav.setAttribute("popover", "auto");
  else primaryNav.removeAttribute("popover");
}
function closeNavigation() {
  if (primaryNav.popover && primaryNav.matches(":popover-open")) primaryNav.hidePopover();
}
syncNavigation();
mobileNav.addEventListener("change", syncNavigation);
primaryNav.addEventListener("click", event => {
  if (mobileNav.matches && event.target.closest("a") && !event.metaKey && !event.ctrlKey) {
    closeNavigation();
    $("#main").focus({preventScroll: true});
  }
});

const ABOUT = [["workflow", "How it works"], ["agents", "Agents"], ["sources", "Sources"], ["runs", "Simulation"]];
const PAGE_NAMES = Object.fromEntries([...NAV, ["drafts","My drafts"], ["pipeline","Next actions"], ...ABOUT, ["topics", "Research areas"], ["reviewers", "Call for reviewers"], ["tracker", "Submission tracker"], ["experiments", "Experiments"], ["publications", "Publications"]]);
const inAbout = page => ABOUT.some(([k]) => k === page) || page === "publications";
const navKey = page => workspace.active && ["pipeline","drafts"].includes(page) ? "projects" : page === "intelligence" ? "papers" : page === "reviewers" ? "venues" : inAbout(page) ? "workflow" : page;
const WIDE = ["discover","projects","pipeline","drafts","inventory", "intelligence", "reviews", "topics", "workflow", "agents", "venues", "reviewers", "papers", "researchers", "tracker", "models"];
const notFound = () => head("Page not found", "That link does not match anything in this workspace.", link("overview", "Go home", "btn"));
const views = {
  discover:workspace.active?discovery.page:topicPage,
  pipeline:pipelinePage, projects:workspace.active?workspace.page:notFound,
  intelligence:researchViews.intelligence,
  drafts:ideation.view, inventory:researchViews.inventory, reviews:researchViews.reviews,
  overview: () => homePage(), workflow, experiments, publications, runs: runHistory,
  papers: paperPage,
  venues: venuePage,
  reviewers: reviewerPage,
  researchers: id => id ? researcherDetail(id) : researcherPage(),
  tracker: () => trackerPage(),
  models: () => modelsPage(),
  topics: id => id ? topicDetail(id) : topicPage(),
  sources: id => id ? sourceDetail(id) : sourcePage(),
  agents: id => id ? agentDetail(id) : agentDirectory(),
};
function render() {
  const {page, id, query} = route();
  if (page === "papers") {
    if (!id) Object.keys(state.filters).forEach(k => { state.filters[k] = query.get(k) || ""; });
    else if (papers[id] && !filteredPapers().includes(papers[id])) {
      Object.keys(state.filters).forEach(k => { state.filters[k] = ""; });
      if(!papers[id].conference) state.filters.collection="original";
    }
  }
  const focused = document.activeElement?.dataset?.k, scroll = $("#rows")?.scrollTop;
  for (const anchor of primaryNav.querySelectorAll("a")) {
    if (anchor.hash === "#" + navKey(page)) anchor.setAttribute("aria-current", "page");
    else anchor.removeAttribute("aria-current");
  }
  const view = Object.hasOwn(views, page) ? views[page] : notFound;
  const html = view(id);
  const tabs = inAbout(page) && !id ? `<nav class="area-tabs" aria-label="About ResearchOS">${each(ABOUT, ([key, label]) => `<a href="#${key}"${key === page ? ' aria-current="page"' : ""}>${label}</a>`)}</nav>` : "";
  $("#main").innerHTML = /^<div class="(split|home)/.test(html) ? html : `<div class="page${WIDE.includes(page) ? " wide" : ""}">${tabs}${html}</div>`;
  for(const message of researchStore.problems.values()){
    const warning=document.createElement("p");
    warning.className="warn";
    warning.setAttribute("role","alert");
    warning.textContent=message;
    $("#main").prepend(warning);
  }
  startMap();
  startCommunity();
  startTracker();
  startExperimentLogs();
  projectReviews.start();
  discovery.start();
  if(page==="experiments" && query.get("focus")==="results") {
    requestAnimationFrame(()=>{
      const results=$("#experiment-form [name=results]");
      results?.focus();
      results?.scrollIntoView({block:"center"});
    });
  }
  $("#tip").hidden = true;
  if (scroll && $("#rows")) $("#rows").scrollTop = scroll;
  if (focused) document.querySelector(`[data-k="${CSS.escape(focused)}"]`)?.focus({preventScroll: true});
  const name = (id && (page === "researchers" ? findPerson(id) : {papers, topics, ideas, sources, agents}[page]?.[id])) || null;
  const label = PAGE_NAMES[page] || "Not found";
  document.title = (name ? name.title || name.name : label) + " · ResearchOS";
}

/* ---------- Events ---------- */
document.addEventListener("click", e => {
  const b = e.target.closest("[data-idea]");
  if (!b) return;
  const [pid, n] = b.dataset.idea.split("|"), r = teamById[pid], idea = r?.ideas?.[Number(n)];
  if (!idea) return;
  if (b.dataset.do === "share") shareIdea(idea);
  if (b.dataset.do === "track") {
    if (!gh.token) return connectDialog();
    planDialog({researcher: r.id, title: idea.title, abstract: `${idea.problem} ${idea.hypothesis}`, topics: idea.topics, status: "Idea", venue: ""});
  }
});
$("#searchButton").addEventListener("click", openSearch);
$("#skip").addEventListener("click", e => { e.preventDefault(); $("#main").focus(); });

let lastPage = route();
window.addEventListener("hashchange", () => {
  closeNavigation();
  const next = route();
  if (lastPage.page === "papers" && !lastPage.id) state.listY = window.scrollY;
  state.profileY = window.scrollY;
  render();
  /* Switching tabs on the same profile keeps the tab bar where it was instead of jumping to the top. */
  const tabs = next.page === "researchers" && next.id && next.id === lastPage.id && $(".profile-tabs");
  window.scrollTo(0, tabs ? Math.min(state.profileY ?? 0, tabs.offsetTop - 72) : next.page === "papers" && !next.id && lastPage.page === "papers" ? state.listY : 0);
  lastPage = next;
});

document.addEventListener("click", e => {
  if (e.target === $("#dialog")) return $("#dialog").close();
  const b = e.target.closest("[data-action],[data-idea-filter]");
  if (!b) return;
  if (b.dataset.ideaFilter) { state.ideaStatus = b.dataset.ideaFilter; return render(); }
  const {action: act, id, status} = b.dataset;
  if (act === "subtopic") {
    const picker = $('[data-browse="subtopic"]');
    picker.value = b.dataset.value;
    updateTopicFilters();
    $('.subtopic-pills [aria-pressed="true"]')?.focus({preventScroll:true});
    return;
  }
  if (act === "run") startRunDialog();
  if (act === "close" || act === "search-result") $("#dialog").close();
  if (act === "clear-filters") go(papersPath({collection:state.filters.collection}));
  if (act === "source-toggle") { state.sourceConfig[id] = !state.sourceConfig[id]; put("sources", state.sourceConfig); render(); }
  if (act === "decide") { state.ideaDecisions[id] = status; put("ideas", state.ideaDecisions); render(); toast(`Marked as ${status.toLowerCase()} in this browser.`); }
  if (act === "pause") { clearTimeout(timer); state.run.status = "Paused"; put("run", state.run); render(); }
  if (act === "resume") { state.run.status = "Running"; put("run", state.run); render(); clearTimeout(timer); timer = setTimeout(tick, 800); }
});
function updateTopicFilters() {
  const {page,id} = route();
  const q = new URLSearchParams();
  const datesOpen = $(".area-dates")?.open;
  document.querySelectorAll("[data-browse]").forEach(el => {
    if (el.value && el.value !== "top") q.set(el.dataset.browse,el.value);
  });
  history.replaceState(null, "", "#" + page + "/" + id + (q.toString() ? "?" + q : ""));
  render();
  if (datesOpen && $(".area-dates")) $(".area-dates").open = true;
}
document.addEventListener("change", e => {
  if (!e.target.dataset.browse) return;
  updateTopicFilters();
  document.querySelector('[data-browse="' + e.target.dataset.browse + '"]')?.focus({preventScroll:true});
});
document.addEventListener("submit", e => {
  if (e.target.id === "runForm") { e.preventDefault(); startRun($("#scope").value); }
});
document.addEventListener("input", e => {
  if (e.target.id === "globalSearch") globalSearch(e.target.value);
  if (e.target.dataset.people) return updatePeople();
  const key = e.target.dataset.filter;
  if (key) {
    state.filters[key] = e.target.value;
    if (key === "topic") {
      state.filters.subtopic = "";
      $("#paper-subtopics").innerHTML = subtopicPicker(state.filters.topic, "", "filter");
    }
    applyFilters();
  }
});
document.addEventListener("keydown", e => {
  if (e.target.id === "globalSearch") {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); pick(e.key === "ArrowDown" ? 1 : -1); }
    if (e.key === "Enter") { e.preventDefault(); $("#results [aria-selected=true]")?.click(); }
    return;
  }
  if (e.key === "Escape") $("#tip").hidden = true;
  if ($("#dialog").open || $("#paper-preview").open) return;
  if (e.key === "k" && (e.metaKey || e.ctrlKey)) { e.preventDefault(); return openSearch(); }
  if (e.metaKey || e.ctrlKey || e.altKey || ["INPUT", "TEXTAREA", "SELECT"].includes(e.target.tagName)) return;
  if (e.key === "/") { e.preventDefault(); openSearch(); }
  if ((e.key === "j" || e.key === "k") && $(".split") && getComputedStyle($(".split")).display === "grid") stepPaper(e.key === "j" ? 1 : -1);
});

/* Matrix tooltip: names the papers behind a cell. */
function showTip(e) {
  const tip = $("#tip"), a = e.target.closest?.("[data-cell]");
  document.querySelectorAll("#matrix .on").forEach(el => el.classList.remove("on"));
  if (!a) { tip.hidden = true; return; }
  const [s, t] = a.dataset.cell.split("|"), hits = inSource(s).filter(p => p.topics.includes(t));
  a.closest("tr").classList.add("on");
  document.querySelector(`#matrix [data-col="${CSS.escape(t)}"]`).classList.add("on");
  tip.innerHTML = `<b>${esc(sources[s].name)}</b>, ${esc(topics[t].name)}<ul>${each(hits.slice(0, 4), p => `<li>${esc(p.title)}</li>`)}</ul>${hits.length > 4 ? `<p class="mute">and ${hits.length - 4} more</p>` : ""}`;
  tip.hidden = false;
  const c = a.getBoundingClientRect(), b = tip.getBoundingClientRect();
  tip.style.left = Math.max(8, Math.min(innerWidth - b.width - 8, c.left + c.width / 2 - b.width / 2)) + "px";
  tip.style.top = (c.bottom + b.height + 12 > innerHeight ? c.top - b.height - 8 : c.bottom + 8) + "px";
}
document.addEventListener("pointerover", showTip);
document.addEventListener("focusin", showTip);
window.addEventListener("scroll", () => { $("#tip").hidden = true; }, {passive: true, capture: true});

if (state.run?.status === "Running") { state.run.status = "Paused"; put("run", state.run); }
workspace.start();

window.addEventListener("storage",event=>{
  if(route().page==="pipeline" && (!event.key || ["rs:experiments","rs:idea-drafts"].includes(event.key)))render();
});
