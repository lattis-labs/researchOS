"use strict";

// Drafts store publication keys, so reordering a discovery run cannot change their sources.
const ideation = (() => {
  const sources = new Map([...researchViews.bySource,...(typeof ideaStudio==="undefined"?[]:ideaStudio.sources)]);
  // Keep the proceedings key for papers already used in drafts. Metadata-only
  // catalog entries can support manual proposals without inventing an excerpt.
  const choicesByUrl=new Map();
  function registerPapers(rows){
    for(const p of rows) if(!sources.has(p.id)) sources.set(p.id,p);
    for(const [key,p] of sources) if(p.url && !choicesByUrl.has(p.url)) choicesByUrl.set(p.url,[key,p]);
  }
  registerPapers([]);
  const drafts = () => researchStore.read("idea-drafts");
  const find = id => drafts().find(d=>d.id===id);
  const fields = [
    ["title","Idea title","Give your proposed change a short name."],
    ["question","What do you want to find out?","Which assumption, setting or comparison would you test?"],
    ["hypothesis","What would you change and why?","If we change …, we expect … because …"],
    ["test","How would you test it?","Compare against a baseline on a held-out dataset. Name the metric and the result that would challenge your prediction."]
  ];
  const example=proposals.find("citation-style");
  const starter=keys=>proposals.forKeys(keys) || null;
  const exampleLink = () => example?link("drafts/new?example=1","Try the citation example →"):"";
  const publicationFields=[
    ["gap","What is still unknown?"],
    ["venue","Target venue"],
    ["contribution","Why this contribution fits the venue"],
    ["risk","What else could explain the result?"],
    ["metric","Primary measure, such as response accuracy"],
    ["guard","Measure to protect, such as accuracy on earlier tasks"]
  ];
  const paperCard = (key,editable) => {
    const p=sources.get(key);
    return `<article class="idea-source">
      <div class="flow-line"><small>${p?esc(p.venue):"Source unavailable in this sample"}</small>
      ${editable?`<button type="button" class="link" data-remove-idea="${esc(key)}">Remove</button>`:""}</div>
      ${p?out(p.url,p.title):esc(key)}
      ${p?.pdf && p.page?out(p.pdf+"#page="+p.page,"Method · PDF page "+p.page):""}
      ${p?.idea?`<blockquote>${esc(p.idea)}</blockquote>`:p?.discovery?link("discover/"+p.id+"?area="+(p.topics[0]||"all"),"Review paper evidence"):p?"<small>Read the original paper before writing your proposal. No method excerpt is available here.</small>":""}
      ${editable?`<input type="hidden" name="source" value="${esc(key)}">`:""}</article>`;
  };
  function choices(q,keys){
    const words=q.trim().toLowerCase().split(/\s+/);
    const paired=proposals.briefs.find(b=>b.keys.includes(keys[0]));
    const related=new Set(sources.get(keys[0])?.related?.map(r=>r.id));
    const matches=[...choicesByUrl.values()].filter(([key,p])=>{
      const text=[p.title,p.idea,p.venue,...(p.topics || [])].join(" ").toLowerCase();
      return !keys.some(k=>sources.get(k)?.url===p.url) && words.every(w=>text.includes(w));
    });
    const priority=([k,p])=>paired?.keys.includes(k)?2: Number(related.has(p.id));
    if(!q) matches.sort((a,b)=>priority(b)-priority(a));
    return each(matches.slice(0,5),([key,p])=>`<button class="experiment-paper" type="button" data-add-idea="${esc(key)}"><span>${esc(p.title)}<small>${esc(p.venue)}</small></span><span class="link">+ Add</span></button>`) || empty("No matching papers. Try a different keyword.");
  }
  function editor(d){
    const q=route().query, brief=proposals.find(q.get("brief")) || (q.get("example")==="1"?example:null);
    if(q.has("brief") && !brief) return notFound();
    const study=q.has("study")?ideaStudio.fromQuery(q):null;
    if(q.has("study")&&!study)return notFound();
    let candidate;
    if(!d && q.has("candidate")){
      try{candidate=JSON.parse(sessionStorage.getItem("discovery:"+q.get("source")));}catch{}
      if(!candidate)return empty("Reopen the paper to rebuild this proposal.",link("discover","Discover papers"));
    }
    const initial=d || study || brief || candidate || {};
    const projects=typeof workspace!=="undefined" && workspace.active;
    const keys=initial.keys || q.getAll("source").filter(k=>sources.get(k)?.url).slice(0,1);
    const first=sources.get(keys[0]);
    if(!d && q.has("source") && !first)return empty("Source unavailable. Choose a different paper.",link("papers","Browse papers"));
    const origin=q.get("return") || "";
    const area=q.get("area");
    const back=d?"drafts/"+d.id:study?"inventory?"+q:
      brief?"inventory/"+brief.id+(area?"?area="+encodeURIComponent(area):""):
      /^(discover|papers|inventory|intelligence|topics)([/?]|$)/.test(origin)?origin:
      first?(researchViews.bySource.has(keys[0])?"inventory/":"papers/")+first.id:"drafts";
    return head(d?"Edit draft":study||brief?"Customize your draft":"New draft",
      projects?"":initial.title?"Review the sources and edit the proposal. Save it in My drafts to plan your experiment.":"Select a source paper, then describe what you would change and how you would test it.")+
      (projects?workspace.trail("draft",d,null,d?.origin||back):"")+
      `<form id="idea-editor" data-gap="${esc(initial.gapId)}" data-version="${esc(d?.updated)}" data-origin="${esc(d?.origin || (study||brief||candidate||origin.startsWith("discover/") ? back : ""))}" data-id="${esc(d?.id)}">
      <section><h2>${projects?"":"1. "}Source papers</h2><p class="caveat">Choose one or two papers.</p>
      <div class="idea-sources">${each(keys,k=>paperCard(k,true))}</div>
      <details id="idea-picker" ${keys.length?"":"open"} ${keys.length>=2?"hidden":""}>
        <summary class="link">${keys.length?"Add a second paper":"Choose a paper"}</summary>
        <input type="search" class="field" aria-label="Find a source paper" placeholder="Search by paper title, method or area" id="idea-search">
        <div id="idea-options">${choices("",keys)}</div>
      </details></section>
      <section><h2>${projects?"":"2. "}Your proposal</h2>
      <div class="idea-starter" ${starter(keys)&&!initial.title?"":"hidden"}><button type="button" class="btn" id="idea-suggest" ${keys.length?"":"disabled"}>Fill from related proposal</button>
        <small id="idea-advice">This pair has a curated proposal. Only empty fields will be filled.</small></div>
      ${initial===example?'<p class="caveat">Editable example. The comparison below is a proposed test. Its novelty and outcome are unknown.</p>':""}
      ${each(fields,([key,label,hint])=>`<label>${label}${key==="title"?
        `<input name="title" class="field" required maxlength="160" placeholder="${hint}" value="${esc(initial.title)}">`:
        `<textarea class="field" name="${key}" rows="${key==="test"?5:3}" placeholder="${hint}" required>${esc(initial[key])}</textarea>`}</label>`)}
      </section>
      <details class="draft-optional"><summary>Optional · Venue, limitations and pilot measures</summary>
      <p class="caveat">Name two measures to track after a pilot. Leave both blank to skip scoring.</p>
      ${each(publicationFields,([key,label])=>`<label>${label}${["gap","risk","contribution"].includes(key)?
        `<textarea class="field" name="${key}" rows="3">${esc(initial[key])}</textarea>`:
        `<input class="field" name="${key}" value="${esc(initial[key])}">`}</label>`)}
      </details><p class="warn" role="alert" hidden></p>
      <div class="actions"><button type="submit" class="btn main">${projects?"Save and review →":"Save draft"}</button>${link(back,"Cancel","btn")}${projects?"":"<small>Saved locally</small>"}</div></form>`;
  }
  function view(id){
    const wrap=html=>'<div class="flow idea-page">'+html+'</div>';
    if(id==="new") return wrap(editor());
    if(!id){
      const rows=drafts(), plans=experimentPlans();
      return wrap(head("My drafts","Research proposals and pilot measurements.",link("drafts/new","+ New draft","btn main"))+
        (workspace.active?workspace.tabs("drafts"):proposals.tabs())+
        (rows.length?each(rows,d=>`<article class="flow-item"><small>${plural(plans.filter(p=>p.ideaId===d.id).length,"experiment")} · Updated ${esc(stamp(d.updated))}</small><h2>${link("drafts/"+d.id,d.title)}</h2><p>${esc(d.question)}</p></article>`):
        empty("No drafts yet. Start with one or two source papers.",link(workspace.active?"discover":"papers","Find papers","btn")))+
        '<div class="actions idea-links">'+link("inventory","Browse ideas","btn")+exampleLink()+'</div>');
    }
    const d=find(id);
    if(!d) return empty("This idea is unavailable.",link("drafts","My ideas"));
    if(route().query.has("edit")) return wrap(editor(d));
    const ready=d.keys.every(k=>sources.get(k)?.url);
    const plans=experimentPlans().filter(p=>p.ideaId===id);
    return wrap(link("drafts","← My drafts","back")+head(d.title,"Draft · Novelty and results have not been verified.",link("drafts/"+id+"?edit=1","Edit idea","btn"))+
      researchTrail("draft",d,plans[0])+
      '<div class="actions idea-links">'+(workspace.active?link("projects/"+d.projectId,plans.length?"Open project →":"Review draft →","btn main"):"")+
      (workspace.active?"":ready?link("experiments/new?idea="+id,plans.length?"+ Another experiment":"Plan experiment →",plans.length||workspace.active?"btn":"btn main"):"Update missing sources before planning.")+'</div>'+
      (plans.length?section("Linked experiments",each(plans,p=>`<div class="research-resume"><div><small>${esc(p.stage)}${p.results?" · Results recorded":""}</small><strong>${esc(p.title)}</strong></div>${link("experiments/"+p.id,"Open experiment →","btn")}</div>`)):"")+
      (workspace.active && d.origin && !d.origin.startsWith("discover")?link(d.origin,"View original idea"):"")+
      section("Research question",`<p class="big">${esc(d.question)}</p>`)+
      `<details class="project-help"><summary>Source papers (${d.keys.length})</summary><div class="idea-sources">${each(d.keys,k=>paperCard(k,false))}</div></details>`+
      (d.gap?section("What remains open",`<p>${esc(d.gap)}</p>`):"")+
      section("My hypothesis",`<p class="experiment-notes">${esc(d.hypothesis)}</p>`)+
      section("First experiment",`<p class="experiment-notes">${esc(d.test)}</p>`)+
      (d.risk?section("Alternative explanation",`<p>${esc(d.risk)}</p>`):"")+
      (d.venue||d.contribution?section("Publication target",`<h3>${esc(d.venue)}</h3><p>${esc(d.contribution)}</p>`):"")+
      proposals.reward(d));
  }
  const keysOf = form=>new FormData(form).getAll("source");
  document.addEventListener("input",e=>{
    if(e.target.id==="idea-search") $("#idea-options").innerHTML=choices(e.target.value,keysOf(e.target.form));
  });
  document.addEventListener("keydown",e=>{
    if(e.target.id==="idea-search" && e.key==="Enter"){e.preventDefault();$("#idea-options button")?.focus();}
  });
  document.addEventListener("click",e=>{
    if(e.target.id==="idea-suggest"){
      const form=e.target.form, proposal=starter(keysOf(form));
      if(!proposal){
        const match=proposals.briefs.find(b=>b.keys.includes(keysOf(form)[0]));
        $("#idea-advice").innerHTML=match?link("inventory/"+match.id,"Review the related proposal →"):link("inventory","Browse supported paper pairs →");
        return;
      }
      for(const [key] of [...fields,...publicationFields]){
        const input=form.elements.namedItem(key);
        if(!input.value.trim()) input.value=proposal[key];
      }
      form.elements.namedItem("title").focus();
      return;
    }
    const b=e.target.closest("[data-add-idea],[data-remove-idea]");
    if(!b) return;
    const form=b.form, keys=new Set(keysOf(form));
    if(b.dataset.addIdea && keys.size<2) keys.add(b.dataset.addIdea);
    else keys.delete(b.dataset.removeIdea);
    $(".idea-sources").innerHTML=each([...keys],k=>paperCard(k,true));
    $("#idea-search").value="";
    $("#idea-options").innerHTML=choices("",[...keys]);
    $(".idea-starter").hidden=!starter([...keys]);
    $("#idea-suggest").disabled=!keys.size;
    $("#idea-advice").textContent="Fill empty fields from this paper pair’s curated proposal.";
    $("#idea-picker").hidden=keys.size===2;
    $("#idea-picker").open=!keys.size;
    $("#idea-picker summary").textContent=keys.size?"Add a second paper":"Choose a paper";
    form.querySelector("[role=alert]").hidden=true;
  });
  document.addEventListener("submit",e=>{
    const form=e.target;
    if(form.id!=="idea-editor") return;
    e.preventDefault();
    const data=new FormData(form),keys=keysOf(form);
    const fail=msg=>{const el=form.querySelector("[role=alert]");el.textContent=msg;el.hidden=false;};
    if(!keys.length || keys.length>2 || !keys.every(k=>sources.get(k)?.url)) {
      $("#idea-picker").open=true;
      fail("Choose one or two available papers.");
      $("#idea-search").focus();
      return;
    }
    const d={id:form.dataset.id||crypto.randomUUID(),updated:Date.now(),keys,gapId:form.dataset.gap||undefined,origin:form.dataset.origin || undefined};
    for(const [key] of fields){
      d[key]=data.get(key).trim();
      if(!d[key]) return fail("Complete the proposal before saving.");
    }
    for(const [key] of publicationFields) d[key]=data.get(key).trim();
    if(Boolean(d.metric)!==Boolean(d.guard)) {form.querySelector(".draft-optional").open=true;return fail("Set both pilot measures or leave both blank.");}
    researchStore.submit(form,"idea-drafts",d,fail,"drafts/");
  });
  return {view,find,starter,exampleLink,registerPapers};
})();
