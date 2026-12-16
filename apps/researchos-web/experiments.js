"use strict";

// Local experiment plans reference catalog IDs or stable proceedings keys. No action starts a compute job.
const experimentFields = [
  ["model","Model and checkpoint revision"],["data","Dataset version and splits"],
  ["code","Code commit and environment"],["hardware","GPU, CUDA and driver versions"],
  ["training","Optimizer, learning rate, batch, epochs, precision and seeds"],
  ["evaluation","Baselines, metrics and results"],["cost","Duration, GPU-hours and cost"],
  ["artifacts","Checkpoint locations and run IDs"]
];
const experimentStages = ["Planned","In progress","Completed","On hold"];
const experimentPlans = () => researchStore.read("experiments");
// Resolve saved proceedings keys even when a paper also has an OpenAlex ID.
function experimentSource(id){
  const full=typeof ideaStudio!=="undefined" && ideaStudio.sources.get(id);
  if(full)return full;
  const row=researchViews.bySource.get(id);
  if(typeof discovery!=="undefined" && discovery.byId.has(id))return discovery.byId.get(id);
  return Object.hasOwn(papers,id) ? papers[id] : row && papers[row.catalog_id];
}
function paperPath(p){
  if(p.discovery)return "discover/"+p.id+"?area="+(p.topics[0]||"all");
  return p.record ? "intelligence/"+p.record.id : "papers/"+p.id;
}
function experimentIncludes(plan,p){
  return plan.paperIds.some(id=>id===p.id || (p.url && experimentSource(id)?.url===p.url));
}
function experimentTags(p,plans) {
  const linked = plans.filter(x=>experimentIncludes(x,p));
  const report=reportedTag(p.id);
  if (!linked.length && !report) return "";
  return `<div class="experiment-tags">${report}${each(linked,x=>link("experiments/"+x.id,
    "Experiment · "+x.title,"paper-area"))}</div>`;
}
function experimentPapers(ids,editable=false) {
  return each(ids,id=>{
    const p=experimentSource(id);
    const title=p ? esc(p.title) : "Unavailable paper · "+esc(id);
    return `<div class="experiment-paper"><div>
      ${p?.pdf?out(p.url,p.title):editable || !p ? title : link(paperPath(p),p.title,"paper-name")}
      ${p?.pdf?`<small>${esc(p.venue)} · ${out(p.pdf+"#page="+p.page,"Method")}</small>`:p?`<small>${esc(firstAuthor(p))} · ${esc(venue(p))} · ${esc(p.date.slice(0,4))}</small>`:""}
      ${p?.record?out(p.record.url,"Proceedings"):""}
      ${p?.record?.idea?`<details><summary>Published abstract excerpt</summary><p>${esc(p.record.idea)}</p></details>`:""}
      </div>
      ${editable?`<input type="hidden" name="paperId" value="${esc(id)}"><button type="button" class="link" data-unlink="${esc(id)}" aria-label="Remove ${title}">Remove</button>`:""}</div>`;
  });
}
function experimentMatches(query,ids) {
  const words=paperKeywords(query);
  const linked=new Set(ids.map(id=>experimentSource(id)?.url));
  const candidates=searchable.filter(p=>!linked.has(p.url) &&
    words.every(w=>paperText(p).includes(w)));
  candidates.sort((a,b)=>Number(savedPapers.has(b.id))-Number(savedPapers.has(a.id)) || b.date.localeCompare(a.date));
  return each(candidates.slice(0,query?12:4),p=>`<button type="button" class="experiment-paper" data-attach="${esc(p.id)}">
    <span>${esc(p.title)}<small>${savedPapers.has(p.id)?"Saved · ":""}${esc(firstAuthor(p))} · ${esc(venue(p))} · ${esc(p.date.slice(0,4))}</small></span>
    <span class="link">+ Link</span></button>`) || '<p class="mute">No other papers match this search.</p>';
}
function reportStudy(id,kind,key){
  const report=reportedExperiments[id];
  const study=(kind==="gap"?report?.gaps:report?.proposals)?.find(s=>s.key===key);
  if(!study)return null;
  return {study,id,kind,key,path:"experiments/reported?paper="+id+"&view="+(kind==="gap"?"gaps":"ideas")};
}
function experimentEditor(plan,source,draft,study) {
  const original=plan?.ideaId && ideation.find(plan.ideaId);
  const changed=original && plan.draftVersion && original.updated!==(plan.reviewedVersion || plan.draftVersion);
  const protocol=draft ? [draft.question,draft.hypothesis,draft.test,draft.risk, draft.metric && "Primary measure · "+draft.metric, draft.guard && "Must not decline · "+draft.guard].filter(Boolean).join("\n\n") : study ? gapDraft(study.study) : "";
  const linked=draft ? draft.keys.map(k=>experimentSource(k).id) : [];
  const ids=[...new Set([...linked,...(plan?.paperIds||[]),...(source?[source.id]:[])])];
  const origin=route().query.get("return") || "";
  const fromWorkflow=source?.record && ["intelligence","inventory"].some(page=>
    origin.startsWith(page+"/"+source.record.id+"?"));
  const fromLibrary=source && /^(papers|topics)([/?]|$)/.test(origin);
  const back=plan ? "experiments/"+plan.id : draft ? workspace.active?"projects/"+draft.projectId+"?review=1":"drafts/"+draft.id : study ? study.path : fromWorkflow || fromLibrary ? origin : source ? paperPath(source) : "experiments";
  const suggested=draft ? draft.title : study ? study.study.title : source ? ("Study of "+source.title).slice(0,160) : "";
  return `${fromWorkflow?researchViews.steps(source.record,origin):""}
    <h1>${plan?"Edit experiment":"New experiment"}</h1>
    ${workspace.active?workspace.trail(route().query.get("focus")==="results"?"results":"experiment",draft||original,plan):""}
    <p class="caveat">Plans are saved locally. Saving a plan does not run training.</p>
    <form data-review-run="${esc(plan?.reviewRun)}" data-reviewed-version="${esc(plan?.reviewedVersion)}" data-version="${esc(plan?.updated)}" data-draft-version="${esc(plan?.draftVersion || draft?.updated)}" class="form experiment-form" id="experiment-form" data-study="${esc(study && [study.id,study.kind,study.key].join("|"))}" data-idea="${esc(plan?.ideaId || draft?.id)}" data-id="${esc(plan?.id)}">
      ${changed?`<section class="research-review"><h2>Updated source draft</h2>
        <p>${esc(original.question)}</p><p>${esc(original.hypothesis)}</p><p>${esc(original.test)}</p>
        <label><input type="checkbox" name="reviewed" value="${original.updated}"> I compared the updated draft with this protocol.</label></section>`:""}
      ${plan?.ideaId && !original?'<label><input type="checkbox" name="detach"> Remove the unavailable draft link and keep this experiment.</label>':""}
      <label>Experiment name<input class="field" name="title" required maxlength="160" value="${esc(plan?.title ?? suggested)}" placeholder="e.g. Compare replay with self-distillation"></label>
      <label>Status<select class="field" name="stage">${each(experimentStages,s=>`<option ${s===plan?.stage?"selected":""}>${s}</option>`)}</select></label>
      <label>Research question or protocol<textarea name="notes" class="field" rows="4" placeholder="What will you change? Specify the baseline, held-out split, primary metric and what would disprove your hypothesis.">${esc(plan?.notes ?? protocol)}</textarea></label>
      <label>Pilot results and evidence (optional)<textarea class="field" name="results" rows="4" placeholder="Record the run ID, baseline, observed result, uncertainty and evidence link. What did you learn?">${esc(plan?.results)}</textarea></label>
      <details class="experiment-config"><summary>Training details and reproducibility</summary>
        ${each(experimentFields,([key,label])=>`<label>${label}<input class="field" name="${key}" value="${esc(plan?.config?.[key])}"></label>`)}
      </details>
      <section><h2>Linked papers</h2><div id="experiment-links">${experimentPapers(ids,true)}</div>
        <label class="library-search">${paperIcon("search")}<input type="search" class="field" id="experiment-query" placeholder="Search catalog and discovery papers" aria-label="Search papers to link" autocomplete="off"></label>
        <div id="experiment-options">${experimentMatches("",ids)}</div></section>
      <p class="warn" role="alert" hidden></p>
      <div class="actions"><button type="submit" class="btn main">${plan?"Save changes":"Create experiment"}</button>${link(back,"Cancel","btn")}</div>
    </form>`;
}
function experiments(id) {
  const plans=experimentPlans(), params=route().query;
  const source=experimentSource(params.get("paper"));
  if(id==="reported") return reportedPage(source?.id);
  const plan=plans.find(x=>x.id===id);
  if (id==="new" || (plan && params.has("edit"))) {
    const draft=id==="new" && params.has("idea") ? ideation.find(params.get("idea")) : null;
    if(id==="new" && params.has("idea") && (!draft || !draft.keys.every(k=>experimentSource(k))))
      return empty("Update the idea and its sources before planning.",link("drafts","My ideas"));
    if(params.has("paper") && !source) return empty("This paper is no longer in the current sample.",link("papers","Find another paper"));
    const kind=params.has("gap")?"gap":"proposal";
    const study=plan?.study ? reportStudy(...plan.study) : !plan && reportStudy(source?.id,kind,params.get(kind));
    if(!plan && params.has(kind) && !study) return empty("This study is unavailable.",link("experiments","All experiments"));
    const drafts=!plan && !source && !draft ? researchStore.read("idea-drafts") : [];
    const available=source && !plan && !study ? plans.filter(x=>!experimentIncludes(x,source)) : [];
    return `<div class="experiment-page">${available.length?`<section class="experiment-existing"><h2>Link to an existing experiment</h2>
      ${each(available,x=>link("experiments/"+x.id+"?edit=1&paper="+source.id,x.title,"paper-area"))}</section>`:""}
      ${drafts.length?`<details class="experiment-existing" id="experiment-draft"><summary>Start from a saved draft (${drafts.length})</summary>
      <p>Choose a draft to open a fresh plan with its papers, hypothesis and test.</p>
      ${each(drafts,d=>link("experiments/new?idea="+d.id,d.title,"row link"))}</details>`:""}
      ${experimentEditor(plan,source,draft,study)}</div>`;
  }
  if (id && !plan) return empty("Experiment unavailable.",link("experiments","All experiments"));
  const linkedDraft=plan?.ideaId && ideation.find(plan.ideaId);
  const resultsView=workspace.active && params.get("view")==="results";
  if (plan) return `<div class="experiment-page">${link("experiments","← All experiments","back")}
    ${head(plan.title,plan.stage+" · Updated "+stamp(plan.updated),link("experiments/"+id+"?edit=1","Edit experiment","btn"))}
    ${workspace.active?workspace.trail(resultsView?"results":"experiment",linkedDraft,plan)+workspace.projectLink(plan):researchTrail("experiment",linkedDraft,plan)}
    ${linkedDraft && plan.draftVersion && linkedDraft.updated!==(plan.reviewedVersion || plan.draftVersion)?
      `<p class="caveat">The draft has changed since this experiment was planned. Select Draft to compare the changes.</p>`:""}
    ${section("Pilot results",plan.results?`<p class="experiment-notes">${esc(plan.results)}</p><small>Self-reported · Unverified</small>`:
      '<p class="mute">No results recorded for this experiment.</p>',link("experiments/"+id+"?edit=1&focus=results",plan.results?"Edit results":"Record pilot results"))}
    ${!resultsView && plan.notes?section("Research question or protocol",`<p class="experiment-notes">${esc(plan.notes)}</p>`):""}
    ${!resultsView && Object.values(plan.config||{}).some(Boolean)?section("Training details",defs(experimentFields.filter(([key])=>plan.config?.[key]).map(([key,label])=>[label,esc(plan.config[key])]))):""}
    ${experimentLogPanel(plan.id)}
    ${resultsView?"":section("Linked papers",experimentPapers(plan.paperIds))}
    </div>`;
  return `<div class="experiment-page">
    ${head("Experiments","Plan studies and link the papers behind them. Plans are saved locally. No compute is connected.",link("experiments/new","+ New experiment","btn main"))}
    ${plans.length ? `<div class="experiment-list">${each(plans,x=>`<article>
      <div class="experiment-meta"><span>${esc(x.stage)}</span> ${esc(stamp(x.updated))}</div>
      <h2>${link("experiments/"+x.id,x.title,"paper-name")}</h2>
      <details><summary>${plural(x.paperIds.length,"linked paper")}</summary>${experimentPapers(x.paperIds)}</details>
    </article>`)}</div>` : `<section class="experiment-start">
      <p>Start from a draft to bring its hypothesis, test and papers into the plan.</p>
      <div class="actions">${link("drafts","My drafts","btn")}${link(workspace.active?"discover":"papers","Browse papers","btn")}${savedPapers.size?link("papers?saved=1","Saved papers","btn"):""}</div></section>`}
    <h2>Published experiments</h2>
    <div class="experiment-list published-studies">${each(Object.keys(reportedExperiments).filter(key=>papers[key]),key=>`<article>
      <div class="experiment-meta"><span>Author results</span> ${esc(firstAuthor(papers[key]))} · ${esc(venue(papers[key]))} · ${esc(papers[key].date.slice(0,4))}</div>
      <h2>${link("experiments/reported?paper="+key,papers[key].title,"paper-name")}</h2>
      <div class="actions">${reportedTag(key,true)}${link("papers/"+key,"View paper →")}</div>
    </article>`)}</div>
    <details class="experiment-guide"><summary>Experiment stages and responsible agents</summary>
    ${section("Stages",defs([["Protocol","Define the hypothesis, budget and baseline."],["Pilot","Run a small controlled comparison."],["Validation","Reproduce the result and check the claims."]]))}
    ${section("Responsible agents",agentTable(inPhase("execution")))}</details></div>`;
}
const experimentIds = form=>new FormData(form).getAll("paperId");
document.addEventListener("keydown",e=>{
  if (e.target.id==="experiment-query" && e.key==="Enter" && !e.isComposing) {
    e.preventDefault();
    $("#experiment-options button")?.focus();
  }
});
document.addEventListener("input",e=>{
  if (e.target.id==="experiment-query") $("#experiment-options").innerHTML=experimentMatches(e.target.value,experimentIds(e.target.form));
});
document.addEventListener("click",e=>{
  const b=e.target.closest("#experiment-form [data-attach],#experiment-form [data-unlink]");
  if (!b) return;
  const ids=new Set(experimentIds(b.form));
  b.form.querySelector("[role=alert]").hidden=true;
  if (b.dataset.attach) ids.add(b.dataset.attach);
  else ids.delete(b.dataset.unlink);
  $("#experiment-links").innerHTML=experimentPapers([...ids],true);
  $("#experiment-options").innerHTML=experimentMatches($("#experiment-query").value,[...ids]);
  $("#experiment-query").focus({preventScroll:true});
});
document.addEventListener("submit",e=>{
  const form=e.target;
  if(form.id!=="experiment-form") return;
  e.preventDefault();
  const data=new FormData(form), paperIds=experimentIds(form), title=data.get("title").trim();
  const fail=msg=>{const el=form.querySelector("[role=alert]"); el.hidden=false; el.textContent=msg;};
  if(!title) return fail("Enter an experiment name.");
  if(!paperIds.some(id=>experimentSource(id))) return fail("Link at least one research paper before saving.");
  const id=form.dataset.id || crypto.randomUUID();
  const config=Object.fromEntries(experimentFields.map(([key])=>[key,data.get(key).trim()]));
  const plan={id,title,paperIds,config,ideaId:form.dataset.idea || undefined,stage:data.get("stage"),notes:data.get("notes").trim(),updated:Date.now()};
  plan.results=data.get("results").trim();
  if(form.dataset.reviewRun)plan.reviewRun=form.dataset.reviewRun;
  if(form.dataset.draftVersion)plan.draftVersion=Number(form.dataset.draftVersion);
  const study=form.dataset.study?.split("|");
  plan.study=study && paperIds.includes(study[0]) ? study : undefined;
  const reviewed=data.get("reviewed") || form.dataset.reviewedVersion;
  if(reviewed)plan.reviewedVersion=Number(reviewed);
  if(data.has("detach"))plan.ideaId=plan.draftVersion=plan.reviewedVersion=plan.reviewRun=undefined;
  researchStore.submit(form,"experiments",plan,fail,"experiments/");
});
