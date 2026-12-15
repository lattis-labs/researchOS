"use strict";

/* Small geometric illustrations for the area directory. */
function areaArt(id) {
  const repeat = (n, draw) => Array.from({length:n}, (_,i)=>draw(i)).join("");
  const ellipse = (rx,ry,a,x=60,y=54) =>
    `<ellipse cx="${x}" cy="${y}" rx="${rx}" ry="${ry}" transform="rotate(${a} ${x} ${y})"/>`;
  const path = d => `<path d="${d}"/>`;
  const dot = (x,y,r=3) => `<circle cx="${x}" cy="${y}" r="${r}" fill="currentColor"/>`;
  const patterns = {
    "continual-learning": () => repeat(19,i=>ellipse(35,19,-35,40+i*2.3,43+i*1.2)),
    reasoning: () => repeat(17,i=>path(`M12 ${79-i*2.6} Q55 ${106-i*7} 62 54 T108 ${28+i*2.6}`))+dot(62,54),
    "post-training": () => repeat(13,i=>path(`M15 ${24+i*4}l45 -14 45 14-45 22z`)),
    agents: () => repeat(6,i=>ellipse(45,18,i*30))+repeat(6,i=>dot(60+45*Math.cos(i*Math.PI/3),54+45*Math.sin(i*Math.PI/3)))+dot(60,54,5),
    distillation: () => repeat(18,i=>path(`M15 ${12+i*4.9} C57 ${8+i*5.4} 55 ${44+i*1.2} 103 ${44+i*1.2}`)),
    efficiency: () => repeat(14,i=>path(`M${10+i*4} ${88-i*1.5}l26 -36 -12 0 27 -35`)),
    evaluation: () => repeat(10,i=>ellipse(4+i*4,4+i*4,0))+path("M17 59l33 24 59-70")+dot(50,83,4)+dot(109,13),
    personalization: () => repeat(17,i=>ellipse(42-i*2,43-i*2,i*14,60+Math.cos(i*.3)*i*.85,54+Math.sin(i*.3)*i*.85)),
    retrieval: () => repeat(12,i=>ellipse(34-i*1.9,34-i*1.9,0,49,43))+repeat(6,i=>path(`M${67+i*3} ${71-i*2}l27 27`)),
    architecture: () => repeat(7,i=>path(`M${16+i*6} ${34-i*3}l48 23v42l-48 -23z`))
  };
  return `<svg class="area-art" viewBox="0 0 120 108" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.1" stroke-linejoin="round">${patterns[id]?.() || repeat(9,i=>ellipse(44,12,i*20))}</svg>`;
}

function areaPath(id, params = {}) {
  const q = new URLSearchParams(Object.entries(params).filter(([,v])=>v)).toString();
  return "topics/"+id+(q ? "?"+q : "");
}

const areaFamilies = {
  "Training":["continual-learning","post-training","distillation"],
  "Capabilities":["reasoning","agents","personalization","retrieval"],
  "Model design":["architecture","efficiency"],
  "Evaluation":["evaluation"]
};
const areaFamily = id => Object.keys(areaFamilies).find(k=>areaFamilies[k].includes(id)) || "Other";

// Draw each cover locally, including a stable pattern for new catalog entries.
function areaCover(id) {
  const seed = [...id].reduce((s,c)=> (s*31+c.charCodeAt(0))>>>0,0);
  const strokes = Array.from({length:34},(_,i)=>{
    const t=i/33;
    const y=12+t*96;
    const curves={
      distillation:`M-5 ${t*154-16} C125 ${t*182-28} 135 ${48+12*t} 226 ${48+12*t} S320 ${t*105} 400 ${t*105}`,
      "continual-learning":`M-8 ${y} C89 ${y-145*t} 108 ${190-64*t} 201 ${y-4} S315 ${-80+160*t} 391 ${y}`,
      "post-training":`M-8 ${142-t*60} C135 ${145-208*t} 179 ${106+20*t} 266 ${62-80*t} S360 ${55*t} 400 ${100*t}`,
      reasoning:`M-8 ${y} Q100 ${-130+220*t} 190 ${85-50*t} T400 ${y}`,
      evaluation:`M-5 ${2+y} C71 ${y} 102 ${y-90} 144 ${y-24} S225 ${y+64} 268 ${y-14} S340 ${y-86} 410 ${y}`,
      personalization:`M-5 ${115-95*t} Q87 ${60+130*t} 171 ${70-60*t} T400 ${y}`
    };
    if (id==="architecture") return `<path d="M-4 ${y+16}l120 -65 90 54 80 -48 108 55"/>`;
    if (id==="retrieval" || id==="agents") return `<ellipse cx="${(id==="agents"?110:236)+55*t}" cy="56" rx="${23+165*t}" ry="${9+68*t}" transform="rotate(${id==="agents"?-16:22} 180 55)"/>`;
    return `<path d="${curves[id]||`M-8 ${y} C125 ${(seed%90)-150*t} 232 ${160*t} 400 ${110-y}`}"/>`;
  }).join("");
  return `<svg class="area-cover" viewBox="0 0 380 112" preserveAspectRatio="none" fill="none" stroke="currentColor" stroke-width="1.15" aria-hidden="true">${strokes}</svg>`;
}
function areaFacets(){
  const counts = new Map();
  for (const t of R.topics) {
    const key=areaFamily(t.id);
    counts.set(key,(counts.get(key)||0)+1);
  }
  const active=route().query.get("family");
  return `<div class="area-facets" role="group" aria-label="Filter by research theme">${each([["All",R.topics.length],...[...counts].sort()],([name,n])=>
    `<button data-family="${esc(name)}" aria-pressed="${name===(counts.has(active)?active:"All")}">${esc(name)} <span>${n}</span></button>`)}</div>`;
}

// The catalog is static for the lifetime of the page. Index paper counts once.
let indexedAreas;
function areaIndex() {
  if (indexedAreas?.length === R.topics.length) return indexedAreas;
  const groups = new Map(R.topics.map(t=>[t.id,[]]));
  for (const paper of searchable) for (const id of paper.topics) groups.get(id)?.push(paper);
  indexedAreas = R.topics.map(t=>{
    const rows = groups.get(t.id);
    const subs = subtopicOptions(t.id,rows).map(([name])=>name).filter(n=>n!=="General & other");
    const text = [t.name,t.description,...(t.sub||[]),...subs,EXPLAIN[t.id]?.question].join(" ").toLowerCase().replace(/-/g," ");
    return {t,subs,text,count:rows.length,surveys:rows.filter(p=>p.survey).length};
  });
  return indexedAreas;
}
function areaCards(query, sort) {
  const words = paperKeywords(query);
  const score = name => words.filter(w=>name.toLowerCase().replace(/-/g," ").includes(w)).length;
  const family = route().query.get("family");
  const filterFamily = family && R.topics.some(t=>areaFamily(t.id)===family);
  const matches = areaIndex().filter(row=>(!filterFamily || areaFamily(row.t.id)===family) && words.every(w=>row.text.includes(w))).map(row=>({
    ...row, score:score(row.t.name),
    subs:[...row.subs].sort((a,b)=>score(b)-score(a) || Number(b==="Self-distillation")-Number(a==="Self-distillation"))
  }));
  matches.sort((a,b)=> b.score-a.score || (sort==="name" ? a.t.name.localeCompare(b.t.name) :
    sort==="surveys" ? b.surveys-a.surveys : b.count-a.count));
  if (!matches.length) return empty("No areas match this search.", '<button class="btn" data-clear-area>Clear search</button>');
  const limit = 12, pages = Math.ceil(matches.length/limit);
  const page = Math.min(pages,Math.max(1,parseInt(route().query.get("page"),10)||1));
  const offset = (page-1)*limit;
  const list = get("areaView","cards")==="list";
  return `<div class="directory-controls"><span>${pages>1 ? `${offset+1}–${Math.min(offset+limit,matches.length)} of ` : ""}${plural(matches.length,"area")}</span>
    <div role="group" aria-label="Directory layout"><button data-layout="cards" aria-pressed="${!list}">Cards</button><button data-layout="list" aria-pressed="${list}">List</button></div></div>
    <div class="area-directory${list?" area-list-view":""}">${each(matches.slice(offset,offset+limit),({t,subs,count,surveys})=>`
    <article class="area-tile" data-tint="${esc(t.color)}">
      <a class="area-intro" href="#${areaPath(t.id)}">
        ${list?areaArt(t.id):`<div class="cover-band">${areaCover(t.id)}<span>↗</span></div>`}
        <div class="area-title"><h2>${esc(t.name)}</h2><p>${esc(EXPLAIN[t.id]?.question || t.description)}</p></div>
      </a>
      <footer>${link(areaPath(t.id,{tab:"ranked"}),plural(count,"paper"),"")}${link(areaPath(t.id,{tab:"surveys"}),plural(surveys,"survey"),"")}
      ${subs.length && !list?`<button class="topic-toggle" aria-expanded="${!!query.trim()}" aria-label="Subtopics in ${esc(t.name)}">Topics <span>${query.trim()?"−":"＋"}</span></button>`:""}</footer>
      ${!list?`<div class="area-shortcuts" ${query.trim()?"":"hidden"}>${each(subs,sub=>link(areaPath(t.id,{subtopic:sub}),sub,"paper-area"))}
      ${link(areaPath(t.id,{tab:"research"}),plural(count-surveys,"research paper")+" →","link")}</div>`:""}

    </article>`)}</div>
    ${pages>1?`<nav class="directory-pages" aria-label="Area pages"><button class="btn" data-area-page="${page-1}" ${page===1?"disabled":""}>← Previous</button>
    Page ${page} of ${pages}<button class="btn" data-area-page="${page+1}" ${page===pages?"disabled":""}>Next →</button></nav>`:""}`;
}
function topicPage() {
  const params = route().query, query = params.get("find") || "", sort = params.get("by") || "";
  return `<div class="area-index">
    <header class="area-index-head"><h1>Research areas</h1>
      <a href="#papers" class="link">All ${searchable.length} papers →</a></header>
    <div class="area-toolbar">
      <label class="library-search">${paperIcon("search")}<input class="field" type="search" id="area-query" autocomplete="off" aria-label="Search areas and subtopics" placeholder="Find an area or subtopic" value="${esc(query)}"></label>
      <select class="field" id="area-sort" aria-label="Sort areas">${each([["","Most papers"],["surveys","Most surveys"],["name","Name A–Z"]], ([v,label])=>`<option value="${v}"${sort===v?" selected":""}>${label}</option>`)}</select>
    </div>
    ${areaFacets()}
    <div id="area-matches" aria-live="polite">${areaCards(query,sort)}</div>
    <details class="area-coverage"><summary>Compare sources by research area</summary>
      <p class="mute">Select a count to browse papers for that source and area. A paper can belong to several areas.</p><div class="area-matrix"></div></details>
    <p class="caveat">Counts cover all ${searchable.length} published papers in the library. Some papers belong to multiple areas.</p>
  </div>`;
}
document.addEventListener("toggle",e=>{
  if (e.target.matches(".area-coverage[open]") && !e.target.querySelector("#matrix"))
    e.target.querySelector(".area-matrix").innerHTML = matrix();
},true);
function filterAreas(page=1) {
  const query = $("#area-query").value, sort = $("#area-sort").value;
  const params = new URLSearchParams();
  const family=$(".area-facets [aria-pressed=true]")?.dataset.family;
  if (family && family!=="All") params.set("family",family);
  if (page>1) params.set("page",page);
  if (query) params.set("find",query);
  if (sort) params.set("by",sort);
  history.replaceState(null,"","#topics"+(params.size?"?"+params:""));
  $("#area-matches").innerHTML = areaCards(query,sort);
}
document.addEventListener("input",e=>{
  if (e.target.matches("#area-query,#area-sort")) filterAreas();
});
document.addEventListener("change",e=>{
  if (e.target.id==="area-switch") go(areaPath(e.target.value));
});
document.addEventListener("click",e=>{
  const theme = e.target.closest("[data-family]");
  if (theme) {
    theme.parentElement.querySelectorAll("button").forEach(b=>b.setAttribute("aria-pressed",b===theme));
    filterAreas();
  }
  const toggle = e.target.closest(".topic-toggle");
  if (toggle) {
    const panel=toggle.closest("article").querySelector(".area-shortcuts");
    panel.hidden=!panel.hidden;
    toggle.setAttribute("aria-expanded",!panel.hidden);
    toggle.querySelector("span").textContent=panel.hidden?"＋":"−";
  }
  const layout = e.target.closest(".directory-controls [data-layout]");
  if (layout) {
    put("areaView",layout.dataset.layout);
    filterAreas(Number(route().query.get("page")));
    $(".directory-controls [aria-pressed=true]").focus({preventScroll:true});
  }
  const pager = e.target.closest("[data-area-page]");
  if (pager) {
    filterAreas(Number(pager.dataset.areaPage));
    $(".area-intro").focus({preventScroll:true});
    $(".directory-controls").scrollIntoView({block:"start"});
  }
  if (e.target.closest("[data-clear-area]")) {
    $("#area-query").value="";
    document.querySelectorAll("[data-family]").forEach(b=>b.setAttribute("aria-pressed",b.dataset.family==="All"));
    filterAreas();
    $("#area-query").focus();
  }
});

function subtopicPills(id, selected, rows) {
  const options = [["", rows.length], ...subtopicOptions(id,rows)];
  if (selected && !options.some(([name])=>name===selected)) options.push([selected,0]);
  return `<select class="field area-subtopic" data-browse="subtopic" aria-label="Filter by subtopic">
    ${each(options, ([name,count])=>`<option value="${esc(name)}"${selected===name?" selected":""}>${esc(name || "All subtopics")} (${count})</option>`)}
    </select><div class="subtopic-pills" role="group" aria-label="Filter by subtopic">
    ${each(options, ([name,count])=>`<button type="button" data-action="subtopic" data-value="${esc(name)}"
      data-k="sub-${esc(name)}" aria-pressed="${selected===name}" aria-controls="topic-results">${esc(name || "All")} <span>${count}</span></button>`)}
  </div>`;
}

function topicDetail(id) {
  const t = topics[id];
  if (!t) return notFound();
  const linked = R.ideas.filter(i => i.topic === id);
  const q = route().query;
  const tabs = [["overview","Overview"],["ranked","Top papers"],["surveys","Surveys"],["research","Research papers"]];
  if (showResearchers) tabs.push(["researchers","Researchers"]);
  const f = {tab:tabs.some(([k])=>q.get("tab")===k) ? q.get("tab") : "overview",
    subtopic:q.get("subtopic") || "", from:q.get("from") || "", to:q.get("to") || "",
    view:q.get("view") || "top", order:Object.hasOwn(SORTS,q.get("order")) ? q.get("order") : "cited"};
  if (f.tab==="overview" && (f.subtopic || f.from || f.to || f.view!=="top" || !EXPLAIN[id])) f.tab="ranked";
  const category = {surveys:"survey", research:"research"}[f.tab] || "";
  if (f.subtopic && !subtopicOptions(id).some(([label])=>label===f.subtopic)) f.subtopic = "";
  const orders = [["newest",SORTS.newest[0]],...SORT_MENU];
  if (!orders.some(([k])=>k===f.order)) orders.push([f.order,SORTS[f.order][0]]);
  const period = inTopic(id).filter(p=>inRange(p,f));
  const rows = period.filter(p=>!category || (category==="survey")===p.survey);
  const visible = period.filter(p=>!f.subtopic || subtopicsFor(p,id).includes(f.subtopic));
  const surveys = visible.filter(p=>p.survey).length;
  const counts = {ranked:visible.length,surveys,research:visible.length-surveys};
  const tabLink = ([key,label]) => {
    const href = key==="overview" ? areaPath(id) : areaPath(id,{...f,tab:key,view:f.view==="latest" && key!=="ranked" ? "top" : f.view});
    return `<a href="#${esc(href)}"${key===f.tab?' aria-current="page"':""}>${label}${counts[key]!=null?` <span>${counts[key]}</span>`:""}</a>`;
  };
  const views = category ? [["top","Table"],["labs","By institution"]] :
    [["top","Top cited"],["latest","Newest first"],["labs","By institution"]];
  const options = (items,value) => each(items,([k,n])=>`<option value="${esc(k)}"${k===value?" selected":""}>${esc(n)}</option>`);
  const library = papersPath({topic:id, category, subtopic:f.subtopic, from:f.from, to:f.to});
  return `<div class="area-detail" data-tint="${esc(t.color)}">
    <nav class="area-trail" aria-label="Research areas">${link("topics","← All areas")}
      <select id="area-switch" class="field" aria-label="Switch research area">${options(R.topics.map(x=>[x.id,x.name]),id)}</select></nav>
    <header class="area-hero"><div><h1>${esc(t.name)}</h1><p>${esc(EXPLAIN[id]?.definition || t.description)}</p></div>${areaArt(id)}</header>
    <nav class="area-tabs" aria-label="Area views">${each(tabs.filter(([key])=>key!=="overview" || EXPLAIN[id]),tabLink)}</nav>
    ${f.tab==="overview" ? explainer(id)+readingGuide(id,f,visible)+
      (linked.length ? section("Hypotheses", each(linked, ideaMini)) : "") : `
    <input type="hidden" data-browse="tab" value="${esc(f.tab)}">
    ${subtopicPills(id,f.subtopic,rows)}
    <div class="area-filters">
      ${f.tab==="researchers" ? `<input type="hidden" data-browse="view" value="${esc(f.view)}">` :
        `<select class="field" data-browse="view" aria-label="View">${options(views,f.view)}</select>`}
      ${category && f.view!=="labs" ? `<select class="field" data-browse="order" aria-label="Sort papers">${options(orders,f.order)}</select>` : ""}
      <details class="area-dates"${f.from || f.to ? " open" : ""}><summary>Dates</summary>
        <div class="dates">${dateFields(f,"browse")}</div></details>
      ${link(areaPath(id,{tab:f.tab}),"Reset")}
      ${link(library,"Open in Papers →","link area-library")}
    </div>
    <div id="topic-results">${readingGuide(id,f,visible)}${topicResults(id,f)}</div>
    <details class="ranking-note"><summary>How papers are selected</summary>
      <p class="caveat">Areas include every topic-matched journal and proceedings paper with publication evidence in this catalog. Author rankings apply to the map and researcher profiles. OpenAlex snapshot from ${R.citationDate}. Paper rankings use total citations. Subtopics are inferred from titles and may overlap. ${dateHint}</p></details>`}
    </div>`;
}

/* The reading order is editorial. Citation rankings below use the catalog counts. */
const continualGuide = [
  ["oa-W7125915072","SDFT · ICML 2026","Start here for LLMs. The model learns from its own responses using a teacher that also sees the demonstration."],
  ["oa-W7224536374","Replay · Findings of EMNLP 2026","Compare demonstration-based training with self-distillation on replay data during continual pre-training."],
  ["oa-W4402754092","Online learning · CVPR 2024","See how reverse self-distillation handles a stream of visual tasks."],
  ["oa-W4403534333","Survey · IEEE TNNLS","Review the broader family of knowledge distillation methods for retaining earlier tasks."],
];
const recentDistillation = [
  ["2612.08430","Trust-region Constraint Improves Continual Learning of Self-distillation Fine-tuning"],
  ["2610.05872","Off-Policy Merging Beats On-Policy Self-Distillation for Continual Learning"],
  ["2609.24646","iSDFT: Information-Proximal Self-Distillation for Continual Learning in LLMs"],
  ["2607.01763","Denser ≠ Better: Limits of On-Policy Self-Distillation for Continual Post-Training"]
];
function readingGuide(id,f,rows) {
  if (!["continual-learning","distillation"].includes(id) || !["overview","ranked"].includes(f.tab) ||
      f.view!=="top" || (f.subtopic && f.subtopic!=="Self-distillation") || f.from || f.to) return "";
  const picks = continualGuide.filter(([key])=>rows.some(p=>p.id===key));
  if (!picks.length) return "";
  const path = papersPath({topic:"continual-learning",subtopic:"Self-distillation",order:"cited"});
  return `<section class="reading-guide">
    <header><h2>Self-distillation for continual learning</h2>${link(path,"All matching papers →")}</header>
    <div class="reading-picks">${each(picks,([key,label,why])=>`<a href="#papers/${key}" aria-haspopup="dialog">
      <small>${esc(label)}</small><h3>${esc(papers[key].title)}</h3><p>${esc(why)}</p></a>`)}</div>
    <details><summary>Related preprints · 2026</summary>
      <p>These arXiv versions are outside the published paper rankings.</p>
      ${each(recentDistillation,([id,title])=>out("https://arxiv.org/abs/"+id,title))}
    </details></section>`;
}
