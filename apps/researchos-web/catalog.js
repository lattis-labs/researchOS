"use strict";
const modelTabs = families => `<header class="library-title"><h1>Models</h1>
  <nav class="seg" aria-label="Model catalogs">
  <a href="#models"${families ? "" : ' aria-current="page"'}>All models</a>
  <a href="#models?view=families"${families ? ' aria-current="page"' : ""}>Model families</a></nav></header>`;

function modelsPage() {
  const {query} = route();
  return query.get("view") === "families" || ["arch","access","q"].some(k => query.has(k))
    ? familyPage() : catalogPage();
}
const hubNumber = n => Number.isFinite(n) ? n.toLocaleString("en-US") : "—";
const hubCompact = new Intl.NumberFormat("en", {notation:"compact",maximumSignificantDigits:3});
const labLabels = {alibaba:"Qwen · Alibaba",openai:"OpenAI",google:"Google · Gemini & Gemma",anthropic:"Anthropic",
  deepseek:"DeepSeek",meta:"Meta",xai:"xAI",nvidia:"NVIDIA",zai:"Z.ai",moonshot:"Moonshot",mistral:"Mistral"};
const labLabel = lab => labLabels[lab] || lab[0].toUpperCase() + lab.slice(1);
const labGroups = Object.entries(window.RS.catalog.groups).sort(([a,x],[b,y]) => {
  const rank = k => ({alibaba:1,openai:2,google:3,anthropic:4})[k] || 5;
  return rank(a)-rank(b) || y.length-x.length || a.localeCompare(b);
});
const catalogModels = labGroups.flatMap(([lab, models]) => models.map(m => ({...m, lab})));
const providerId = route => route.id.split("/", 1)[0];
const providerLabels = {bedrock:"AWS Bedrock", vertex:"Google Vertex AI", google:"Google",
  alibaba:"Alibaba", azure:"Azure", deepinfra:"DeepInfra", minimaxi:"MiniMax", tensorx:"TensorX",
  thinkingmachines:"Thinking Machines"};
const providerLabel = id => providerLabels[id] || labLabel(id);
const providerOptions = [...new Set(catalogModels.flatMap(m => (m.routes || []).map(providerId)))]
  .map(id => [id,providerLabel(id)]).sort((a,b) => a[1].localeCompare(b[1]));

function forProvider(items, provider) {
  if (!provider) return items;
  // Preserve price order without modifying the shared catalog when switching providers.
  return items.flatMap(m => {
    const routes = m.routes?.filter(r => providerId(r) === provider);
    return routes?.length ? [{...m, routes}] : [];
  });
}
// Catalog dates are independent of which provider happens to be cheapest.
function catalogDate(m) {
  return m.repositoryDate || m.routes?.map(r => r.listed).filter(Boolean).sort()[0] || "";
}
const catalogYears = [...new Set(catalogModels.map(m => catalogDate(m).slice(0,4)).filter(Boolean))].sort().reverse();

function compareCatalogDates(a, b, order) {
  const left = catalogDate(a), right = catalogDate(b);
  if (!left || !right) return Number(!left) - Number(!right);
  return order === "newest" ? right.localeCompare(left) : left.localeCompare(right);
}
const modelPrice = value => value == null ? "—" : "$" + (value*1e6).toLocaleString("en-US",{maximumFractionDigits:6});
const paramLabel = (value, nominal) => value ? `<span title="${hubNumber(value)}">${hubCompact.format(value)}</span>` :
  nominal ? "≈" + hubCompact.format(nominal) : "—";
function modelReferences(m) {
  const repo = "https://huggingface.co/" + m.repo;
  const links = [];
  if (m.repo) links.push(out(repo,"Hugging Face"), out(repo+"/tree/main","Files"));
  if (m.docs) links.push(out(m.docs,"Provider docs"));
  if (m.spec) links.push(out(m.spec,"Architecture"));
  for (const paper of m.papers || []) links.push(out("https://arxiv.org/abs/"+paper,"arXiv "+paper));
  if (!links.length)return "—";
  return `<div class="model-links" role="group" aria-label="References for ${esc(m.id)}">${links.join("")}</div>`;
}
function endpointDetails(m) {
  const rows = m.routes || [];
  return `<div class="model-detail">
    ${catalogDate(m) ? `<p>${m.repositoryDate ? "Hugging Face repository created" : "First matching Requesty listing"} · ${esc(catalogDate(m))}</p>` : ""}
    ${m.nominal ? `<p>Model size · ${paramLabel(null,m.nominal)} parameters</p>` : ""}
    ${m.active || m.activeLabel ? `<p>Active parameters per token · ${paramLabel(m.active,m.activeLabel)}</p>` : ""}
    ${m.total ? `<p>Safetensors · ${hubNumber(m.total)} parameters</p>` : ""}
    <p>${esc([m.task,m.arch,m.license,m.status].filter(Boolean).join(" · "))}</p>
    ${rows.length?out("https://www.requesty.ai/models","Requesty catalog"):""}
    ${each(rows,r=>`<div class="route-spec"><strong>${esc(r.id)}</strong>
      <p>Context ${hubNumber(r.context_window)} · Output limit ${hubNumber(r.max_output_tokens)}</p>
      <p>USD per 1M tokens · Input ${modelPrice(r.input_price)} · Output ${modelPrice(r.output_price)} · Cached ${modelPrice(r.cached_price)}</p>
      <p>${esc(r.features.join(" · "))}</p></div>`)}
    </div>`;
}
const catalogColumns = [
  ["Model","name","namez"],["Lab","lab","labz"],["Provider","provider","providerz"],
  ["Year","newest","oldest"],["Parameters","size","small"],["Context","context","short"],
  ["Max output","output","low"],["References"]
];
function modelHeading([label,a,b],order) {
  if (!a) return `<th scope="col">${label}</th>`;
  const active = order===a || order===b;
  const desc = ["newest","size","context","output","namez","labz","providerz"].includes(order);
  return `<th scope="col"${active?` aria-sort="${desc?"descending":"ascending"}"`:""}><button data-model-sort="${order===a?b:a}">${label}${active?desc?" ↓":" ↑":""}</button></th>`;
}
function catalogRow(m,index) {
  const r = m.routes?.[0];
  return `<tr data-model-index="${index}">
    <td><button class="paper-name" aria-haspopup="dialog">${esc(m.id)}</button>
      <div class="paper-byline">${esc(m.task || m.arch || m.status || (r ? "Chat" : "Provider catalog"))}</div></td>
    <td><button class="paper-area" data-model-lab="${esc(m.lab)}">${esc(labLabel(m.lab))}</button></td>
    <td>${r ? esc(providerLabel(providerId(r))) + `<small>${plural(m.routes.length,"endpoint")}</small>` : "—"}</td>
    <td title="Repository creation or first matching endpoint listing">${esc(catalogDate(m).slice(0,4) || "—")}</td>
    <td data-label="Parameters">${paramLabel(m.nominal ? null : m.total, m.nominal)}</td>
    <td data-label="Context">${hubNumber(r?.context_window)}</td><td data-label="Max output">${hubNumber(r?.max_output_tokens)}</td>
    <td>${modelReferences(m)}</td></tr>`;
}

function matchingModels(f) {
  const terms = f.find.toLowerCase().split(/\s+/).filter(Boolean);
  const rows = forProvider(catalogModels, f.provider).filter(m => {
    if (f.lab && m.lab !== f.lab) return false;
    if (f.year && catalogDate(m).slice(0,4) !== f.year) return false;
    if (f.scope === "routes" && !m.routes || f.scope === "size" && !m.total && !m.nominal || f.scope === "repo" && !m.repo) return false;
    if (!terms.length) return true;
    const text = [labLabel(m.lab),m.id,m.task,m.repo,m.arch,m.license,
      ...(m.routes || []).flatMap(r => [r.id,providerLabel(providerId(r))])].join(" ").toLowerCase();
    return terms.every(t => text.includes(t));
  });
  const column = catalogColumns.find(([,a,b])=>f.by && (a===f.by || b===f.by))?.[1];
  const field = m => {
    const r = m.routes?.[0];
    switch (column) {
      case "size": return m.nominal || m.total;
      case "context": return r?.context_window;
      case "output": return r?.max_output_tokens;
      case "name": return m.id;
      case "lab": return labLabel(m.lab);
      case "provider": return r && providerLabel(providerId(r));
      default: return r ? 1e12 : m.downloads || 0;
    }
  };
  const direction = ["small","short","low","name","lab","provider"].includes(f.by) ? 1 : -1;
  return rows.sort((a,b) => {
    const x=field(a), y=field(b);
    if ((x==null)!==(y==null)) return x==null ? 1 : -1;
    const order = column==="newest" ? compareCatalogDates(a,b,f.by) :
      direction*(typeof x==="string" ? x.localeCompare(y,"en",{numeric:true}) : (x||0)-(y||0));
    return order || a.id.localeCompare(b.id, "en", {numeric:true});
  });
}
const modelPageSizes = [5, 10, 25, 50, 100];
function catalogResults(f, rows=matchingModels(f)) {
  if (!rows.length) return empty("No models match these filters.");
  const size = modelPageSizes.includes(Number(f.size)) ? Number(f.size) : 50;
  const pages = Math.ceil(rows.length / size);
  const page = Math.min(pages, Math.max(1, Math.floor(Number(f.page)) || 1));
  const start = (page - 1) * size;
  const pager = `<div class="catalog-pager">
    <span role="status">${start+1}–${Math.min(start+size,rows.length)} of ${rows.length} · Page ${page} of ${pages}</span>
    <button class="btn" data-model-page="${page-1}" ${page===1 ? "disabled" : ""}>Previous</button>
    <button class="btn" data-model-page="${page+1}" ${page===pages ? "disabled" : ""}>Next</button>
    </div>`;
  const lab = !f.lab && f.provider && labGroups.find(([id]) => id === f.provider);
  const shortcut = lab ? `<a class="link" href="#models?lab=${esc(lab[0])}">Browse all ${lab[1].length} models from ${esc(labLabel(lab[0]))}</a>` : "";
  return `${shortcut}${pager}
    <table class="paper-list catalog-list" aria-label="Models"><thead><tr>${each(catalogColumns,col=>modelHeading(col,f.by))}</tr></thead>
    <tbody>${each(rows.slice(start,start+size),(m,i)=>catalogRow(m,start+i))}</tbody></table>
    ${pages > 1 ? pager : ""}`;
}
function catalogPage() {
  const q = route().query;
  const f = {page:q.get("page"), size:q.get("size") || "", find:q.get("find") || "", year:q.get("year") || "", lab:q.get("lab") || "", provider:q.get("provider") || "", scope:q.get("scope") || "", by:q.get("by") || ""};
  const menu = (key,label,items) => `<select class="field" name="${key}" aria-label="${label}">${each(items,([value,name])=>
    `<option value="${esc(value)}"${value===f[key] ? " selected" : ""}>${esc(name)}</option>`)}</select>`;
  const rows=matchingModels(f);
  return `<div class="paper-library model-library">${modelTabs(false)}
    <div id="catalog-controls">
      <div class="library-tools"><div class="library-bar">
      <label class="library-search">${paperIcon("search")}<input type="search" name="find" class="field" aria-label="Search models" placeholder="Search models, labs or tasks" autocomplete="off" value="${esc(f.find)}"></label>
      ${menu("lab","Lab",[["","All labs"],...labGroups.map(([k,v])=>[k,labLabel(k)+" ("+v.length+")"])])}
      ${menu("provider","Provider",[["","All providers"],...providerOptions])}</div>
      <input type="hidden" name="year" value="${esc(f.year)}">
      <div class="library-years" role="group" aria-label="Model year">${each(["",...catalogYears],y=>`<button data-model-year="${esc(y)}" aria-pressed="${f.year===y}">${esc(y||"All years")}</button>`)}</div>
      <details class="library-more"${f.scope||f.size?" open":""}><summary>${paperIcon("filter")} Filters</summary>
        <div class="library-bar">${menu("scope","Coverage",[["","All sources"],["routes","Requesty endpoints"],["size","Known or labeled size"],["repo","Hugging Face links"]])}
        ${menu("size","Rows per page",modelPageSizes.map(n=>[n===50 ? "" : String(n), n+" per page"]))}</div>
      </details></div>
      <div class="library-count"><p id="model-count" role="status">${plural(rows.length,"model")}</p>
      <button class="link" data-catalog-reset>Reset</button>
      ${menu("by","Sort all matching models",[["","API models first"],["newest","Newest first"],["oldest","Oldest first"],["size","Largest first"],["small","Smallest first"],["context","Longest context"],["short","Shortest context"],["output","Largest output"],["low","Smallest output"],["name","Name A–Z"],["namez","Name Z–A"],["lab","Lab A–Z"],["labz","Lab Z–A"],["provider","Provider A–Z"],["providerz","Provider Z–A"]])}</div>
    </div>
    <div id="catalog-results">${catalogResults(f,rows)}</div>
    <dialog id="model-preview" aria-labelledby="model-title"></dialog></div>`;
}
function catalogFilters() {
  return Object.fromEntries([...$("#catalog-controls").querySelectorAll("[name]")].map(el=>[el.name,el.value]));
}
function showModel(index) {
  const box = $("#model-preview");
  const rows = matchingModels(catalogFilters()), m = rows[index];
  if (!m) return;
  const nav=(label,key,n)=>`<button class="icon-btn" data-model-go="${n}" aria-label="${label} model" ${rows[n]?"":"disabled"}>${paperIcon(key)}</button>`;
  box.innerHTML=`<header><span>Model ${index+1} of ${rows.length}</span>
    ${nav("Previous","prev",index-1)}${nav("Next","next",index+1)}
    <button class="icon-btn" data-dismiss aria-label="Close preview" autofocus>${paperIcon("close")}</button></header>
    <article tabindex="-1"><div class="preview-tags">${esc(labLabel(m.lab))}</div>
    <h2 id="model-title">${esc(m.id)}</h2>${modelReferences(m)}${endpointDetails(m)}</article>`;
  if (!box.open) box.showModal();
  else box.querySelector("article").focus({preventScroll:true});
}

function updateCatalog(page = 1) {
  const f = catalogFilters();
  if (page > 1) f.page = page;
  const query = new URLSearchParams(Object.entries(f).filter(([,v])=>v)).toString();
  history.replaceState(null,"","#models"+(query ? "?"+query : ""));
  const rows=matchingModels(f);
  $("#model-count").textContent=plural(rows.length,"model");
  document.querySelectorAll("[data-model-year]").forEach(b=>b.setAttribute("aria-pressed",b.dataset.modelYear===(f.year||"")));
  $("#catalog-results").innerHTML = catalogResults(f,rows);
}
document.addEventListener("input", e=>{if(e.target.closest("#catalog-controls")) updateCatalog();});
document.addEventListener("click", e=>{
  const nav=e.target.closest("[data-model-go]");
  if (nav) return showModel(Number(nav.dataset.modelGo));
  if (e.target.closest("#model-preview [data-dismiss]") || e.target.id==="model-preview") return $("#model-preview").close();
  for (const [attr,key] of [["year","year"],["lab","lab"],["sort","by"]]) {
    const b=e.target.closest(`[data-model-${attr}]`);
    if (!b) continue;
    $(`#catalog-controls [name="${key}"]`).value=b.getAttribute("data-model-"+attr);
    updateCatalog();
    if (key==="by") $(".catalog-list [aria-sort] button").focus({preventScroll:true});
    if (key==="lab") $("#catalog-controls").scrollIntoView({block:"start"});
    return;
  }
  const row=e.target.closest("[data-model-index]");
  if (row && !e.target.closest("a") && (!e.detail || !window.getSelection().toString())) {
    row.querySelector(".paper-name").focus({preventScroll:true});
    return showModel(Number(row.dataset.modelIndex));
  }
  const pager = e.target.closest("[data-model-page]");
  if (pager) {
    updateCatalog(Number(pager.dataset.modelPage));
    $("#catalog-results").scrollIntoView({block:"start"});
    return;
  }
  if (!e.target.closest("[data-catalog-reset]")) return;
  $("#catalog-controls").querySelectorAll("[name]").forEach(el=>el.value="");
  updateCatalog();
  $("#catalog-controls").scrollIntoView({block:"start"});
});
