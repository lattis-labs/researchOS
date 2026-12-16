"use strict";

const proposals = (() => {
  const key = n => "pub-aclanthology.org-2026.acl-long."+n;
  const source = n => researchViews.bySource.get(key(n));
  const briefs = researchBriefs.filter(b=>b.papers.every(([n,name])=>{
    const p=source(n);
    return p?.idea && (p.title+" "+p.idea).includes(name);
  })).map(b=>({...b,keys:b.papers.map(([n])=>key(n))}));
  const find = id => briefs.find(b=>b.id===id);
  const forKeys = keys => briefs.find(b=>keys.length===2 && b.keys.every(k=>keys.includes(k)));
  const path = b => "inventory/"+b.id;
  function connection(p){
    const b=briefs.find(b=>b.keys.includes(researchViews.sourceId(p)));
    return b?link(path(b),"Related proposal · "+b.title):"";
  }
  const areaLinks = b => each(b.areas,t=>link("inventory?area="+t,topics[t].name,"paper-area"));
  function tabs(area){
    const {page,query}=route();
    const filter=area?"area="+encodeURIComponent(area):"";
    const active=page==="drafts"?"drafts":query.get("view")==="papers"||["q","venue","p"].some(k=>query.has(k))?"papers":
      query.get("view")==="generate"||query.has("subtopic")?"generate":"browse";
    const options=[
      ["browse","Browse ideas","inventory"+(filter?"?"+filter:"")],
      ["generate","Generate ideas","inventory?view=generate"+(filter?"&"+filter:"")],
      ["papers","Paper methods","inventory?view=papers"+(filter?"&"+filter:"")],
      ...(typeof workspace!=="undefined" && workspace.active?[]:[["drafts","My drafts","drafts"]])
    ];
    return `<nav class="area-tabs idea-tabs" aria-label="Research ideas">${each(options,([key,label,href])=>
      `<a href="#${esc(href)}" ${key===active?'aria-current="page"':""}>${label}</a>`)}</nav>`;
  }
  function overview(area){
    const q=route().query;
    if(q.has("study")){
      const d=ideaStudio.fromQuery(q);
      return d?ideaStudio.detail(d):empty("This paper or study is no longer available.",link("inventory?view=generate","Choose another paper"));
    }
    if(!R.topics.some(t=>t.id===area))area="";
    const generate=q.get("view")==="generate" || q.has("subtopic");
    const intro='<div class="flow idea-page">'+head("Research ideas",
      generate?"Choose a paper to get three possible experiments. Open one to make it your own.":"Review a proposal and its supporting papers before drafting your idea.",
      link("drafts/new","+ New draft","btn"))+tabs(area);
    if(generate)return intro+ideaStudio.panel(area)+"</div>";
    const rows=briefs.filter(b=>!area||b.areas.includes(area));
    const back=area?"?area="+encodeURIComponent(area):"";
    const studies=Object.keys(reportedExperiments).filter(id=>reportedExperiments[id].proposals && papers[id] && (!area || papers[id].topics.includes(area)));
    return intro+(typeof workspace!=="undefined" && workspace.active?"":ideaResume())+each(studies,id=>`<aside class="research-resume">
      <div><small>Paper study · ${reportedExperiments[id].gaps.length} open questions</small>
      <strong>${esc(papers[id].title)}</strong></div>
      <div class="actions">${link("experiments/reported?paper="+id+"&view=gaps","Explore gaps")}
      ${link("experiments/reported?paper="+id+"&view=ideas","Review "+reportedExperiments[id].proposals.length+" ideas →","btn")}</div>
    </aside>`)+`<div class="idea-filter"><h2>Curated proposals <small>${rows.length}</small></h2>
      <select class="field" id="brief-area" aria-label="Filter proposals by research area">
      <option value="">All research areas</option>${each(R.topics,t=>`<option value="${esc(t.id)}" ${area===t.id?"selected":""}>${esc(t.name)}</option>`)}</select></div>
      <div class="proposal-grid">${each(rows,b=>`<article class="brief-row">
        <div class="paper-areas">${areaLinks(b)}</div>
        <h2>${link(path(b)+back,b.title,"flow-title")}</h2>
        <p>${esc(b.question)}</p>
        <small>Based on ${esc(b.papers.map(([,name])=>name).join(" and "))}</small>
        <footer><small>Target · ${esc(b.venue)}</small></footer>
      </article>`)}</div>
      ${rows.length?"":empty("No curated proposals in this area yet.",link("inventory?view=generate&area="+encodeURIComponent(area),"Generate from a paper","btn"))}</div>`;
  }

  function related(b){
    const rows=searchable.filter(p=>!b.keys.includes(researchViews.sourceId(p.record||p)))
      .map(p=>({p,terms:b.search.filter(word=>p.title.toLowerCase().includes(word))}))
      .filter(r=>r.terms.length>=2).sort((a,c)=>c.terms.length-a.terms.length).slice(0,4);
    return section("Check for competing work",
      `<p>Search terms · ${esc(b.search.join(", "))}</p><p class="caveat">Local A* titles matching at least two terms. Check the full methods and search beyond this sample before claiming novelty.</p>`+
      (each(rows,({p})=>link("papers/"+p.id,p.title,"row link"))||"<p>No additional title matched two terms.</p>")+
      link("papers?q="+encodeURIComponent(b.search[0]),"Broaden search in Papers →"));
  }
  function detail(b){
    const area=route().query.get("area");
    const draftPath="drafts/new?brief="+b.id+(area?"&area="+encodeURIComponent(area):"");
    const cards=each(b.papers,([n,name,summary,section])=>{
      const p=source(n);
      return `<article class="idea-source"><small>${esc(p.venue)} · ${esc(section)}</small><h3>${esc(name)}</h3>
        <p>${esc(summary)}</p>${out(p.url,p.title)}
        <details><summary>Author excerpt</summary><blockquote>${esc(p.idea)}</blockquote></details></article>`;
    });
    return '<div class="flow idea-page">'+link("inventory"+(route().query.get("area")?"?area="+encodeURIComponent(route().query.get("area")):""),"← Browse ideas","back")+
      head(b.title,"Proposed study · Target venue "+b.venue,link(draftPath,"Use as draft","btn main"))+
      section("Research question",`<p>${esc(b.gap)}</p><p class="big">${esc(b.question)}</p>`)+
      section("What the papers established",'<div class="idea-sources">'+cards+'</div>')+
      section("Proposed contribution",`<p>${esc(b.hypothesis)}</p><p>${esc(b.contribution)}</p>`)+
      section("First experiment",`<p>${esc(b.test)}</p><p><b>Potential confound</b> · ${esc(b.risk)}</p>`)+
      section("How to measure success",objective(b)+
        '<p class="caveat">No pilot results yet. Save a draft to record measurements. A positive result still needs independent review.</p>')+
      related(b)+"</div>";
  }
  function objective(d){
    return defs([["Primary measure",esc(d.metric)],["Must not decline",esc(d.guard)]])+
      "<p>Reward is the gain in percentage points over the strongest baseline at the same budget. A drop in the protected measure cancels any positive reward. Use paired runs and report a 95% confidence interval for the gain.</p>";
  }
  function evaluate(values){
    const {base,trial,before,after}=values;
    if(![base,trial,before,after].every(n=>Number.isFinite(n)&&n>=0&&n<=100)) return null;
    const gain=trial-base, protectedOK=after>=before;
    return {gain,reward:protectedOK?gain:Math.min(0,gain),protectedOK};
  }
  function reward(d){
    if(!d.metric || !d.guard) return "";
    const result=workspace.active?workspace.find("pilots",d.id):get("pilot-"+d.id,null);
    const current=result?.version===d.updated ? result:null;
    const score=current && evaluate(current);
    const input=(name,label)=>`<label>${label}<input type="number" class="field" name="${name}" step="any" min="0" max="100" required value="${esc(current?.[name])}"></label>`;
    return section("Pilot results",objective(d)+
      `<div class="idea-guide">${score?`<strong>Reward · ${score.reward.toFixed(2)} percentage points</strong>
      <p>Reported gain · ${score.gain.toFixed(2)} points. ${score.protectedOK?"Protected measure held.":"Protected measure declined. Revise the approach."}</p>
      <p>${esc(current.note)}</p><small>Self-reported pilot · Awaiting verification</small>`:"Awaiting matched pilot results"}</div>
      ${result && !current?`<details><summary>Previous draft’s pilot record</summary>
        <p>Earlier measurements do not apply to the current revision. Recording a new pilot replaces this record.</p>
        <p>Primary · ${esc(result.base)}% to ${esc(result.trial)}% · Protected · ${esc(result.before)}% to ${esc(result.after)}%</p><p>${esc(result.note)}</p></details>`:""}
      <details class="pilot-entry"><summary>${score?"Update":"Record"} pilot results</summary>
      <form id="idea-pilot" data-pilot-version="${esc(result?.updated)}" data-id="${esc(d.id)}" data-version="${d.updated}">
      <p>${esc(d.metric)}</p><div class="idea-sources">${input("base","Baseline (%)")}${input("trial","Proposed (%)")}</div>
      <p>${esc(d.guard)}</p><div class="idea-sources">${input("before","Baseline (%)")}${input("after","Proposed (%)")}</div>
      <label>Run IDs, matched budget and uncertainty<textarea class="field" rows="3" name="note" required>${esc(current?.note)}</textarea></label>
      <button class="btn" type="submit">Save pilot results</button><p role="alert" hidden></p></form></details>`);
  }
  document.addEventListener("change",e=>{
    if(e.target.id==="brief-area") go("inventory"+(e.target.value?"?area="+encodeURIComponent(e.target.value):""));
  });
  document.addEventListener("submit",async e=>{
    const f=e.target;
    if(f.id!=="idea-pilot") return;
    e.preventDefault();
    const fail=message=>{const el=f.querySelector("[role=alert]");el.textContent=message;el.hidden=false;};
    const d=ideation.find(f.dataset.id);
    if(!d || d.updated!==Number(f.dataset.version)) return fail("This draft changed. Reload it before recording results.");
    const values=Object.fromEntries(["base","trial","before","after"].map(k=>[k,f.elements.namedItem(k).valueAsNumber]));
    const note=f.elements.namedItem("note").value.trim();
    if(!evaluate(values)||!note) return fail("Enter four percentages and the pilot evidence.");
    const result={...values,note,version:d.updated};
    try{
      if(workspace.active)await workspace.save("pilots",{...result,id:d.id,updated:Date.now()},Number(f.dataset.pilotVersion)||null);
      else localStorage.setItem("rs:pilot-"+d.id,JSON.stringify(result));
    }catch(error){return fail(error.message);}
    if(!f.isConnected)return;
    render();
    $(".pilot-entry").scrollIntoView({block:"center"});
  });
  return {briefs,connection,find,forKeys,overview,detail,tabs,evaluate,reward,objective};
})();
