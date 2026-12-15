"use strict";

// Local experiment plans reference catalog IDs. No action starts a compute job.
const experimentFields = [
  ["model","Model and checkpoint revision"],["data","Dataset version and splits"],
  ["code","Code commit and environment"],["hardware","GPU, CUDA and driver versions"],
  ["training","Optimizer, learning rate, batch, epochs, precision and seeds"],
  ["evaluation","Baselines, metrics and results"],["cost","Duration, GPU-hours and cost"],
  ["artifacts","Checkpoint locations and run IDs"]
];
const experimentStages = ["Planned","In progress","Completed","On hold"];
const experimentPlans = () => get("experiments",[]);
function experimentTags(p,plans) {
  const linked = plans.filter(x=>x.paperIds.includes(p.id));
  const report=reportedTag(p.id);
  if (!linked.length && !report) return "";
  return `<div class="experiment-tags">${report}${each(linked,x=>link("experiments/"+x.id,
    "Experiment · "+x.title,"paper-area"))}</div>`;
}
function experimentPapers(ids,editable=false) {
  return each(ids,id=>{
    const p=papers[id];
    const title=p ? esc(p.title) : "Unavailable paper · "+esc(id);
    return `<div class="experiment-paper"><div>
      ${editable || !p ? title : link("papers/"+id,p.title,"paper-name")}
      ${p?`<small>${esc(firstAuthor(p))} · ${esc(venue(p))} · ${esc(p.date.slice(0,4))}</small>`:""}</div>
      ${editable?`<input type="hidden" name="paperId" value="${esc(id)}"><button type="button" class="link" data-unlink="${esc(id)}" aria-label="Remove ${title}">Remove</button>`:""}</div>`;
  });
}
function experimentMatches(query,ids) {
  const words=paperKeywords(query);
  const candidates=searchable.filter(p=>!ids.includes(p.id) && words.every(w=>paperText(p).includes(w)));
  candidates.sort((a,b)=>Number(savedPapers.has(b.id))-Number(savedPapers.has(a.id)) || b.date.localeCompare(a.date));
  return each(candidates.slice(0,query?12:4),p=>`<button type="button" class="experiment-paper" data-attach="${esc(p.id)}">
    <span>${esc(p.title)}<small>${savedPapers.has(p.id)?"Saved · ":""}${esc(firstAuthor(p))} · ${esc(venue(p))} · ${esc(p.date.slice(0,4))}</small></span>
    <span class="link">+ Link</span></button>`) || '<p class="mute">No other papers match this search.</p>';
}
function experimentEditor(plan,source,gap) {
  const ids=[...new Set([...(plan?.paperIds||[]),...(source?[source.id]:[])])];
  const back=gap ? "experiments/reported?paper="+source.id+(gap.hypothesis?"&view=ideas":"&view=gaps") : plan ? "experiments/"+plan.id : source ? "papers/"+source.id : "experiments";
  return `${link(back,"← Cancel","back")}
    <h1>${plan?"Edit experiment":"New experiment"}</h1>
    <form class="form experiment-form" id="experiment-form" data-id="${esc(plan?.id)}">
      <label>Experiment name<input class="field" name="title" required maxlength="160" value="${esc(plan?.title ?? gap?.title)}" placeholder="e.g. Compare replay with self-distillation"></label>
      <label>Status<select class="field" name="stage">${each(experimentStages,s=>`<option ${s===plan?.stage?"selected":""}>${s}</option>`)}</select></label>
      <label>Research question or protocol<textarea name="notes" class="field" rows="${gap?9:3}" placeholder="What will you test? Include the baseline and how you’ll measure success.">${esc(plan?.notes ?? (gap?gapDraft(gap):""))}</textarea></label>
      <details class="experiment-config"><summary>Training details and reproducibility</summary>
        ${each(experimentFields,([key,label])=>`<label>${label}<input class="field" name="${key}" value="${esc(plan?.config?.[key])}"></label>`)}
      </details>
      <section><h2>Linked papers</h2><div id="experiment-links">${experimentPapers(ids,true)}</div>
        <label class="library-search">${paperIcon("search")}<input type="search" class="field" id="experiment-query" placeholder="Search papers by title, author or topic" aria-label="Search papers to link" autocomplete="off"></label>
        <div id="experiment-options">${experimentMatches("",ids)}</div></section>
      <p class="warn" role="alert" hidden></p>
      <div class="actions"><button type="submit" class="btn main">${plan?"Save changes":"Create experiment"}</button>${link(back,"Cancel","btn")}</div>
    </form>`;
}
function experiments(id) {
  const plans=experimentPlans(), params=route().query;
  const source=searchable.find(p=>p.id===params.get("paper"));
  if(id==="reported") return reportedPage(source?.id);
  const plan=plans.find(x=>x.id===id);
  if (id==="new" || (plan && params.has("edit"))) {
    const report=reportedExperiments[source?.id];
    const gap=!plan && (report?.proposals?.find(g=>g.key===params.get("proposal")) || report?.gaps?.find(g=>g.key===params.get("gap")));
    const available=source && !plan && !gap ? plans.filter(x=>!x.paperIds.includes(source.id)) : [];
    return `<div class="experiment-page">${available.length?`<section class="experiment-existing"><h2>Link to an existing experiment</h2>
      ${each(available,x=>link("experiments/"+x.id+"?edit=1&paper="+source.id,x.title,"paper-area"))}</section>`:""}
      ${experimentEditor(plan,source,gap)}</div>`;
  }
  if (id && !plan) return empty("Experiment unavailable in this browser.",link("experiments","All experiments"));
  if (plan) return `<div class="experiment-page">${link("experiments","← All experiments","back")}
    ${head(plan.title,plan.stage+" · Updated "+stamp(plan.updated),link("experiments/"+id+"?edit=1","Edit experiment","btn"))}
    ${plan.notes?section("Research question or protocol",`<p class="experiment-notes">${esc(plan.notes)}</p>`):""}
    ${section("Training details",Object.values(plan.config||{}).some(Boolean)?defs(experimentFields.filter(([key])=>plan.config?.[key]).map(([key,label])=>[label,esc(plan.config[key])])):"<p class='mute'>No training configuration recorded yet.</p>",link("experiments/"+id+"?edit=1","Edit settings"))}
    ${experimentLogPanel(plan.id)}
    ${section("Linked papers",experimentPapers(plan.paperIds),link("experiments/"+id+"?edit=1","+ Link paper"))}
    </div>`;
  return `<div class="experiment-page">
    ${head("Experiments","Plan studies and link the papers behind them. Plans stay in this browser. No compute is connected.",link("experiments/new","+ New experiment","btn main"))}
    <h2>From research papers</h2>
    <div class="experiment-list published-studies">${each(Object.keys(reportedExperiments).filter(key=>papers[key]),key=>`<article>
      <div class="experiment-meta"><span>Author results</span> ${esc(firstAuthor(papers[key]))} · ${esc(venue(papers[key]))} · ${esc(papers[key].date.slice(0,4))}</div>
      <h2>${link("experiments/reported?paper="+key,papers[key].title,"paper-name")}</h2>
      <div class="actions">${reportedTag(key)}${link("papers/"+key,"View paper →")}</div>
    </article>`)}</div>
    <h2>My experiments</h2>
    ${plans.length ? `<div class="experiment-list">${each(plans,x=>`<article>
      <div class="experiment-meta"><span>${esc(x.stage)}</span> ${esc(stamp(x.updated))}</div>
      <h2>${link("experiments/"+x.id,x.title,"paper-name")}</h2>
      <details${x.paperIds.length<=3?" open":""}><summary>${plural(x.paperIds.length,"linked paper")}</summary>${experimentPapers(x.paperIds)}</details>
    </article>`)}</div>` : `<section class="experiment-start">
      <p>Open a paper and choose <b>+ Experiment</b> to use it in a new or existing study.</p>
      <div class="actions">${link("papers","Browse papers","btn")}${savedPapers.size?link("papers?saved=1","Saved papers","btn"):""}</div></section>`}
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
  if(!paperIds.length) return fail("Link at least one research paper before saving.");
  const id=form.dataset.id || crypto.randomUUID();
  const config=Object.fromEntries(experimentFields.map(([key])=>[key,data.get(key).trim()]));
  const plan={id,title,paperIds,config,stage:data.get("stage"),notes:data.get("notes").trim(),updated:Date.now()};
  try {
    localStorage.setItem("rs:experiments",JSON.stringify([plan,...experimentPlans().filter(x=>x.id!==id)]));
  } catch {
    return fail("This browser could not save your experiment. Check available storage and try again.");
  }
  go("experiments/"+id);
});
