"use strict";
/* Sortable paper table, used by the Papers page and by the Surveys and Research papers tabs of each area. */

/* Citations per year since publication, counting anything under a year as one year. Softens the head start of older papers. */
const perYear = p => (p.citations || 0) / Math.max(1, (Date.parse(R.citationDate) - when(p)) / 31557600000);
const byText = get => (a, b) => get(a).localeCompare(get(b), "en", {sensitivity: "base", numeric: true});
function matchesCitations(p,filter){
  if(!filter) return true;
  if(filter==="unknown") return p.citations==null;
  return p.citations!=null && (filter==="known" || p.citations>=Number(filter));
}
const citationOrder = compare => (a,b) => a.citations==null || b.citations==null
  ? Number(a.citations==null)-Number(b.citations==null) : compare(a,b);
const SORTS = {
  newest: ["Newest first", (a, b) => when(b) - when(a)],
  oldest: ["Oldest first", (a, b) => when(a) - when(b)],
  cited: ["Most cited", citationOrder((a, b) => (b.citations || 0) - (a.citations || 0))],
  least: ["Least cited", citationOrder((a, b) => (a.citations || 0) - (b.citations || 0))],
  rate: ["Most cited per year", citationOrder((a, b) => perYear(b) - perYear(a))],
  slow: ["Least cited per year", citationOrder((a, b) => perYear(a) - perYear(b))],
  title: ["Title A to Z", byText(p => p.title)],
  titlez: ["Title Z to A", (a, b) => byText(p => p.title)(b, a)],
  author: ["First author A to Z", byText(p => p.authors)],
  authorz: ["First author Z to A", (a, b) => byText(p => p.authors)(b, a)],
  area: ["Area A to Z", byText(p => topics[p.topics[0]]?.name || "~")],
  areaz: ["Area Z to A", (a, b) => byText(p => topics[p.topics[0]]?.name || "~")(b, a)],
  venue: ["Venue A to Z", byText(p => venue(p))],
  venuez: ["Venue Z to A", (a, b) => byText(p => venue(p))(b, a)],
};
const sortPapers = (rows, order) => rows.slice().sort((a, b) => (SORTS[order] || SORTS.newest)[1](a, b) || when(b) - when(a) || byText(p => p.title)(a, b));
/* The menu lists the useful orders. Column headings reach the rest. */
const SORT_MENU = ["oldest", "cited", "rate", "title", "author", "venue", "area"].map(k => [k, SORTS[k][0]]);

/* Heading, sort on first click, sort on second click. */
const COLUMNS = [
  ["title", "Title", "title", "titlez"], ["author", "Authors", "author", "authorz"], ["area", "Area", "area", "areaz"], ["venue", "Published in", "venue", "venuez"],
  ["date", "Date", "newest", "oldest"], ["cites", "Citations", "cited", "least"], ["rate", "Per year", "rate", "slow"],
];
function paperTable(rows, order = "newest", inArea = false) {
  if (!rows.length) return "";
  const cols = COLUMNS.filter(([k]) => !inArea || k !== "area");
  const heading = ([k, name, first, second]) => {
    const on = order === first || order === second, down = ["newest", "cited", "rate", "titlez", "authorz", "areaz", "venuez"].includes(order);
    return `<th scope="col" class="c-${k}"${on ? ` aria-sort="${down ? "descending" : "ascending"}"` : ""}><button data-sort="${order === first ? second : first}" data-k="col-${k}"${k === "rate" ? ' title="Citations divided by years since publication"' : ""}>${name}<span aria-hidden="true">${on ? (down ? "↓" : "↑") : ""}</span></button></th>`;
  };
  const cell = {
    title: p => `<a href="#papers/${esc(p.id)}">${esc(p.title)}</a>${p.survey && !inArea ? ' <span class="kind">Survey</span>' : ""}`,
    author: p => `<span title="${esc(p.authors)}">${esc(firstAuthor(p))}</span>`,
    area: p => p.topics.length ? link("topics/" + p.topics[0], topics[p.topics[0]].name, "quiet") : "",
    venue: p => `<span class="clamp" title="${esc(p.venue)}">${esc(venue(p))}</span>`,
    date: p => esc(showDate(p)),
    cites: p => p.citations?.toLocaleString("en-US") ?? "—",
    rate: p => p.citations==null ? "—" : Math.round(perYear(p)).toLocaleString("en-US"),
  };
  return `<table class="papers"><thead><tr>${each(cols, heading)}</tr></thead><tbody>${each(sortPapers(rows, order), p => `<tr data-open="${esc(p.id)}">${each(cols, ([k]) => `<td class="c-${k}">${cell[k](p)}</td>`)}</tr>`)}</tbody></table>`;
}

/* ---------- Papers page ---------- */
const libraryTable = () => reversed(state.filters) ? empty("From must be on or before To.", action("Clear filters", "clear-filters"))
  : pagedLibrary(filteredPapers()) || empty(state.filters.saved && !savedPapers.size ? "Use the bookmark beside a paper to save it on this device." : "No papers match these filters.", action("Clear filters", "clear-filters"));
function pagedLibrary(rows){
  if(rows.length<=50) return libraryRows(rows);
  const pages=Math.ceil(rows.length/50);
  const page=Math.min(pages,Math.max(1,parseInt(state.filters.p,10)||1));
  const start=(page-1)*50;
  const jump=(n,label)=>link(papersPath({...state.filters,p:n===1?"":String(n)}),label,"btn");
  const pager=`<div class="catalog-pager"><span>${start+1}–${Math.min(start+50,rows.length)} · Page ${page} of ${pages}</span>
    ${page>1?jump(page-1,"← Previous"):""}${page<pages?jump(page+1,"Next →"):""}</div>`;
  return pager+libraryRows(rows.slice(start,start+50))+pager;
}
const yearChoices = [["All years","",""], ["2025–2026","2025-01-01","2026-12-31"],
  ["2026","2026-01-01","2026-12-31"], ["2025","2025-01-01","2025-12-31"]];
const paperSourceChoices = used => [
  ...(state.filters.collection==="original" ? [] : [["proceedings","Discovery · ACL & ICML"]]),
  ...used.map(s=>[s.id,s.name])
];
const activeShelf = () => state.filters.saved || state.filters.collection ||
  (state.filters.source==="proceedings" ? "proceedings" : "");
const venueSelect = () => select("kind", "All venues", [...new Set(libraryPool().map(venue))].sort().map(k=>[k,k]));
function libraryPage() {
  const original=state.filters.collection==="original";
  const used = R.sources.filter(s => libraryPool().some(p => p.sourceIds.includes(s.id)));
  const {source,from,to} = state.filters;
  const shelf=activeShelf();
  const advanced = source || state.filters.category || !yearChoices.some(([,a,b])=>from===a && to===b);
  return `<div class="paper-library">
    <header class="library-title"><h1>Papers</h1><div class="seg" role="group" aria-label="Reading list">
      <button data-shelf="" aria-pressed="${shelf===""}">All A* papers</button>
      <button data-shelf="proceedings" aria-pressed="${shelf==="proceedings"}">Discovery <span>${R.workflowData.papers.length.toLocaleString("en-US")}</span></button>
      <button data-shelf="original" aria-pressed="${original && !state.filters.saved}">Original library</button>
      <button data-shelf="1" aria-pressed="${!!state.filters.saved}">${paperIcon("save")} Saved <span id="saved-count">${savedPapers.size}</span></button>
    </div></header>
    <p class="caveat">${state.filters.saved ? "Bookmarks across both collections." : original ?
      "The original OpenAlex library includes published journal articles and conference papers across venue ranks." :
      `Research from ${out("https://portal.core.edu.au/conf-ranks/","ICORE 2026 A* conferences")} matched to our ten areas by title or abstract. OpenAlex records and a partial sample from ${out("https://aclanthology.org/volumes/2026.acl-long/","ACL")} and ${out("https://proceedings.mlr.press/v306/","ICML")}.`} A dash means citation data is unavailable.</p>
    <div class="library-tools">
    <div class="library-bar">
      <label class="library-search">${paperIcon("search")}<input class="field" type="search" id="f-q" data-filter="q" data-k="f-q" placeholder="Search title, author or venue" aria-label="Search papers" value="${esc(state.filters.q)}" autocomplete="off"></label>
      ${select("topic", "All areas", areaChoices())}
      ${venueSelect()}
      ${select("citations","All citations",citationChoices)}
    </div>
    <div id="paper-subtopics">${subtopicPicker(state.filters.topic, state.filters.subtopic, "filter")}</div>
    <div class="library-years" role="group" aria-label="Publication years">
      ${each(yearChoices,
        ([label,from,to]) => `<button data-years="${from},${to}" aria-pressed="${state.filters.from === from && state.filters.to === to}">${label}</button>`)}
    </div>
    <details class="library-more"${advanced ? " open" : ""}><summary>${paperIcon("filter")} Filters</summary>
      <div class="library-bar">${select("source", "All sources", paperSourceChoices(used))}${select("category", "All categories", [["survey", "Surveys only"], ["research", "Research only"]])}${dateFields(state.filters, "filter")}</div>
      <p class="range-note">${dateHint}</p></details>
    </div>
    <div class="library-count"><p id="paperCount" role="status">${libraryCount()}</p>${action("Reset", "clear-filters", "link")}${select("order", "Newest first", SORT_MENU)}</div>
    <div id="library">${libraryTable()}</div>
    <p class="caveat">Citations are from OpenAlex, ${esc(day(R.citationDate, {dateStyle: "long"}))}. Per year divides them by the time since publication, so it is approximate for papers dated only by year.</p></div>`;
}
const libraryCount = () => `${countText()} papers`;

document.addEventListener("click", e => {
  const years = e.target.closest("[data-years]");
  if (years) {
    [state.filters.from, state.filters.to] = years.dataset.years.split(",");
    for (const key of ["from", "to"]) $(`[data-filter="${key}"]`).value = state.filters[key];
    applyFilters();
    return;
  }
  const b = e.target.closest("[data-sort]");
  if (b) {
    const menu = $('[data-browse="order"]'), order = b.dataset.sort;
    if (menu) {
      if (![...menu.options].some(o => o.value === order)) menu.add(new Option(SORTS[order][0], order));
      menu.value = order;
      menu.dispatchEvent(new Event("change", {bubbles: true}));
      return;
    }
    const key = b.dataset.k;
    state.filters.order = order === "newest" ? "" : order;
    applyFilters();
    document.querySelector(`[data-k="${key}"]`)?.focus({preventScroll: true});
    return;
  }
  const row = e.target.closest("tr[data-open]");
  if (row && !row.closest("#topic-results") && !e.target.closest("a, button") && !String(getSelection())) go("papers/" + row.dataset.open);
});

/* Paper library and quick preview. Links still support opening the reader in another tab. */
function paperIcon(name) {
  const paths = {
    save:"M6 3h12v18l-6-4-6 4z", search:"M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0zm-2 5 6 6",
    filter:"M3 7h4m4 0h10M3 17h10m4 0h4M7 5h4v4H7zM13 15h4v4h-4z",
    close:"M6 6l12 12M6 18 18 6", prev:"M15 5l-7 7 7 7", next:"M9 5l7 7-7 7",
    copy:"M9 9h11v12H9zM5 16H3V3h11v2", open:"M14 4h6v6M9 15 20 4M10 5H4v15h15v-6"
  };
  return `<svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" stroke-linecap="round"><path d="${paths[name]}"/></svg>`;
}
function savePaperButton(p) {
  const saved = savedPapers.has(p.id);
  return `<button class="icon-btn paper-save" data-save-paper="${esc(p.id)}" aria-pressed="${saved}" aria-label="Save ${esc(p.title)}" title="${saved ? "Remove from saved" : "Save paper"}">${paperIcon("save")}</button>`;
}
function syncPaperSaves() {
  if ($("#saved-count")) $("#saved-count").textContent = savedPapers.size;
  document.querySelectorAll("[data-shelf]").forEach(b => b.setAttribute("aria-pressed", b.dataset.shelf === activeShelf()));
  document.querySelectorAll("[data-save-paper]").forEach(b => {
    const saved = savedPapers.has(b.dataset.savePaper);
    b.setAttribute("aria-pressed", saved);
    b.title = saved ? "Remove from saved" : "Save paper";
  });
}
function libraryRows(rows) {
  if (!rows.length) return "";
  const order = state.filters.order || "newest";
  const plans = experimentPlans();
  const headings = [["Paper","title","titlez"],["Research area","area","areaz"],["Published","newest","oldest"],["Citations","cited","least"]];
  return `<table class="paper-list" aria-label="Papers"><thead><tr>${each(headings, ([label,a,b])=>{
    const active = a===order || b===order;
    const desc = ["newest","cited","titlez","areaz"].includes(order);
    return `<th scope="col"${active ? ` aria-sort="${desc?"descending":"ascending"}"` : ""}><button data-k="col-${a}" data-sort="${order===a?b:a}">${label} ${active ? desc ? "↓":"↑":""}</button></th>`;
  })}<th scope="col" aria-label="Actions"></th></tr></thead><tbody>${each(rows,p=>{
    const areas = each(p.topics,area=>link(
      papersPath({...state.filters,topic:area,subtopic:"",p:""}),topics[area].name,"paper-area"));
    return `<tr data-preview="${esc(p.id)}"><td><a class="paper-name" href="#papers/${esc(p.id)}" aria-haspopup="dialog">${esc(p.title)}</a>
      <div class="paper-byline">${p.survey ? '<span>Survey</span>' : ""}${esc(firstAuthor(p))} · ${esc(venue(p))}</div>${experimentTags(p,plans)}</td>
      <td><div class="paper-areas">${areas}</div></td>
      <td>${esc(showDate(p))}</td><td class="paper-cites">${p.citations==null ? '<span title="Citation count unavailable">—</span>' : `${p.citations.toLocaleString("en-US")}<small>${Math.round(perYear(p)).toLocaleString("en-US")}/yr</small>`}</td>
      <td><div class="paper-buttons">${savePaperButton(p)}<a class="icon-btn" href="${esc(p.url)}" target="_blank" rel="noopener" title="Open publisher page" aria-label="Open publisher page for ${esc(p.title)}">${paperIcon("open")}</a></div></td></tr>`;
  })}</tbody></table>`;
}
function paperAuthors(p) {
  const names = p.authors.split(", ");
  if (names.length <= 6) return `<p class="authors">${esc(p.authors)}</p>`;
  return `<details class="authors"><summary>${esc(names.slice(0,3).join(", "))} <span class="link">+ ${names.length-3} more</span></summary><p>${esc(p.authors)}</p></details>`;
}
function analysisPath(p){
  const params=new URLSearchParams(Object.entries(state.filters).filter(([,v])=>v));
  if(params.has("from")) params.set("start",params.get("from"));
  params.set("from","papers");
  return "intelligence/"+p.record.id+"?"+params;
}
function paperActions(p) {
  const info = R.paperDetails?.[p.id];
  const key=p.record?researchViews.sourceId(p.record):p.id;
  const origin=encodeURIComponent(location.hash.slice(1));
  const indexed=typeof discovery!=="undefined" && discovery.byId.get(researchViews.sourceId(p));
  return `<div class="actions paper-actions">${out(p.url,"Read paper","btn main")}
    ${info?.pdf && info.version==="publishedVersion" ? out(info.pdf,"Published PDF","btn") : ""}
    <button class="btn" data-cite="${esc(p.id)}">${paperIcon("copy")} Copy citation</button>
    ${link("drafts/new?source="+encodeURIComponent(key)+"&return="+origin,p.record?.idea?"Use as draft":"Start a draft","btn")}
    ${indexed?.topics.length?link("discover/"+indexed.id+"?area="+indexed.topics[0],"Analyze paper","btn"):p.record?link(analysisPath(p),"View analysis","btn"):""}
    ${link("experiments/new?paper="+p.id+"&return="+origin,"+ Experiment","btn")}
    ${savePaperButton(p)}</div>
    ${experimentTags(p,experimentPlans())}`;
}
function paperExcerpt(p) {
  const text = R.paperDetails?.[p.id]?.excerpt || p.record?.idea;
  const reference = p.evidenceUrl ? out(p.evidenceUrl,"OpenAlex","link small") : out(p.url,"Proceedings","link small");
  const event=p.record?.event_start ? `<p>Conference dates · ${esc(p.record.event_start)} to ${esc(p.record.event_end)}</p>` : "";
  const evidence=Object.entries(p.record?.evidence||{}).map(([k,v])=>[k,esc(v)]);
  return `<section class="paper-excerpt"><h2>${text ? "Abstract excerpt" : "Source"}${reference}</h2>
    <p>${text ? esc(text) : "No abstract excerpt is available. Open the publisher page for the full record."}</p>
    ${event}${evidence.length?`<details><summary>Additional abstract excerpts</summary>${defs(evidence)}</details>`:""}
    ${text?.endsWith("…") ? out(p.url,"Continue at publisher","link small") : ""}</section>`;
}
const preview = document.querySelector("#paper-preview");
let previewList = [], previewIndex = 0;
function showPaperPreview(index) {
  const p = previewList[index];
  if (!p) return;
  previewIndex = index;
  const nav = (key,step,disabled) => `<button class="icon-btn" data-step="${step}" aria-label="${step<0?"Previous":"Next"} paper" ${disabled?"disabled":""}>${paperIcon(key)}</button>`;
  preview.innerHTML = `<header><span>Paper ${index+1} of ${previewList.length}</span>
    ${nav("prev",-1,index===0)}${nav("next",1,index===previewList.length-1)}
    <button class="icon-btn" data-dismiss aria-label="Close preview" autofocus>${paperIcon("close")}</button></header>
    <article tabindex="-1"><div class="preview-tags">${p.survey?"Survey":"Research"} · ${esc(p.kind)} · ${esc(showDate(p))}</div>
      <h2 id="preview-title">${esc(p.title)}</h2>${paperAuthors(p)}
      <p class="preview-venue">${esc(p.venue)}</p>
      ${paperActions(p)}
      <div class="preview-metrics">${p.citations==null ? "Citation count unavailable" : `<span><b>${p.citations.toLocaleString("en-US")}</b> citations</span><span><b>${Math.round(perYear(p)).toLocaleString("en-US")}</b> per year</span>`}</div>
      ${paperExcerpt(p)}
      <div class="preview-topics">${each(p.topics,id=>link(papersPath({topic:id}),topics[id].name,"paper-area"))}</div>
      ${link("papers/"+p.id,"Full details and related papers →","link preview-full")}</article>`;
  if (!preview.open) preview.showModal();
  else {
    const next = preview.querySelector("article");
    next.focus({preventScroll:true});
    next.scrollTop = 0;
  }
}
preview.addEventListener("click", e=>{
  const step = e.target.closest("[data-step]");
  if (step) showPaperPreview(previewIndex + Number(step.dataset.step));
  if (e.target===preview || e.target.closest('[data-dismiss],a[href^="#"]')) preview.close();
});
preview.addEventListener("keydown", e=>{
  if (["ArrowLeft","ArrowRight","j","k"].includes(e.key) && !e.ctrlKey && !e.metaKey && !e.altKey) {
    e.preventDefault();
    showPaperPreview(previewIndex + (["ArrowLeft","k"].includes(e.key) ? -1 : 1));
  }
});
window.addEventListener("hashchange",()=>preview.close());
document.addEventListener("click", async e=>{
  const shelf = e.target.closest("[data-shelf]");
  if (shelf) {
    const target=shelf.dataset.shelf;
    if(target==="proceedings") go("papers?source=proceedings");
    else if(target==="original") go("papers?collection=original");
    else if(target==="1") go(papersPath({...state.filters,saved:"1",p:""}));
    else go("papers");
    return;
  }
  const save = e.target.closest("[data-save-paper]");
  if (save) {
    const id = save.dataset.savePaper;
    if (!savedPapers.delete(id)) savedPapers.add(id);
    put("saved-papers", [...savedPapers,...hiddenBookmarks]);
    if ($("#library") && state.filters.saved) applyFilters();
    else {
      syncPaperSaves();
      if ($("#rows") && state.filters.saved) {
        $("#rows").innerHTML = paperRows(id);
        $("#paperCount").textContent = countText();
      }
    }
    return;
  }
  const cite = e.target.closest("[data-cite]");
  if (cite) {
    const p = papers[cite.dataset.cite];
    const citation = `${p.authors} (${p.date.slice(0,4)}). ${p.title}. ${p.venue}. ${p.url}`;
    try {
      await navigator.clipboard.writeText(citation);
      cite.textContent="Copied";
      setTimeout(()=>{cite.innerHTML=paperIcon("copy")+" Copy citation";},1800);
    } catch {
      const old = cite.parentElement.nextElementSibling;
      if (old?.matches("textarea")) return old.select();
      const field=document.createElement("textarea");
      field.className="field";
      field.readOnly=true;
      field.setAttribute("aria-label","Citation to copy");
      field.value=citation;
      cite.parentElement.after(field);
      field.select();
    }
    return;
  }
  const results = e.target.closest("#topic-results");
  if (results && !e.ctrlKey && !e.metaKey && !e.altKey && !e.shiftKey && !String(getSelection())) {
    const anchor = e.target.closest("a");
    const target = anchor || e.target.closest("tr[data-open]")?.querySelector(".c-title a");
    if (!target?.hash.startsWith("#papers/")) return;
    e.preventDefault();
    const group = target.closest(".lab-group,.ranked,.reading-picks,table") || results;
    const ids = [...new Set([...group.querySelectorAll('a[href^="#papers/"]')].map(a=>a.hash.slice(8)))];
    previewList = ids.map(id=>papers[id]).filter(Boolean);
    showPaperPreview(previewList.findIndex(p=>p.id===target.hash.slice(8)));
    return;
  }
  const row = e.target.closest("[data-preview]");
  if (!row || e.target.closest("button,a:not(.paper-name)") || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || String(getSelection())) return;
  e.preventDefault();
  previewList = filteredPapers();
  showPaperPreview(previewList.findIndex(p=>p.id===row.dataset.preview));
});
