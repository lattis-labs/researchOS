"use strict";

// Keep existing storage keys. A failed read must never become an empty write.
const researchStore = (() => {
  const problems=new Map();
  const fields={"idea-drafts":"keys",experiments:"paperIds"};
  function valid(key,row){
    const ids=row?.[fields[key]];
    return typeof row?.id==="string" && row.id && typeof row.title==="string" &&
      Number.isFinite(row.updated) && Array.isArray(ids) && ids.every(id=>typeof id==="string") &&
      (!row.study || (Array.isArray(row.study) && row.study.length===3));
  }
  function read(key){
    if(typeof workspace!=="undefined" && workspace.active)return workspace.rows(key);
    const label=key==="idea-drafts"?"drafts":"experiments";
    try{
      const raw=localStorage.getItem("rs:"+key);
      const records=raw===null?[]:JSON.parse(raw);
      if(!Array.isArray(records) || !records.every(r=>valid(key,r)) ||
        new Set(records.map(r=>r.id)).size!==records.length) throw new Error();
      problems.delete(key);
      return records;
    }catch{
      problems.set(key,"Cannot read saved "+label+". Saving is paused for this list to protect existing data. Check browser storage before retrying.");
      return [];
    }
  }
  async function save(key,row,version){
    if(typeof workspace!=="undefined" && workspace.active){
      const old=workspace.find(key,row.id);
      return workspace.save(key,{...old,...row},version);
    }
    function commit(){
      const records=read(key);
      if(problems.has(key))throw new Error(problems.get(key));
      const old=records.find(r=>r.id===row.id);
      if((old?.updated ?? null)!==version)
        throw new Error("This record changed in another tab. Copy your edits before reloading the latest version.");
      if(!valid(key,row))throw new Error("Check the title and linked sources before saving.");
      if(key==="experiments" && row.ideaId && !old){
        const draft=read("idea-drafts").find(d=>d.id===row.ideaId);
        if(!draft || draft.updated!==row.draftVersion)
          throw new Error("The source draft changed. Copy your edits and reopen the plan from the latest draft.");
      }
      const updated=Math.max(Date.now(),(old?.updated || 0)+1);
      const next=[{...old,...row,updated},...records.filter(r=>r.id!==row.id)];
      try{localStorage.setItem("rs:"+key,JSON.stringify(next));}
      catch{throw new Error("Could not save in this browser. Check available storage and retry. Your edits are still in the form.");}
    }
    if(globalThis.navigator?.locks)return navigator.locks.request("rs:research-records",commit);
    return commit();
  }
  async function submit(form,key,row,fail,path){
    const button=form.querySelector('[type="submit"]');
    if(button.disabled)return;
    button.disabled=true;
    const label=button.textContent;
    button.textContent="Saving…";
    const pending=event=>{event.preventDefault();event.returnValue=true;};
    window.addEventListener("beforeunload",pending);
    try{
      await save(key,row,form.dataset.version?Number(form.dataset.version):null);
    }catch(error){
      button.disabled=false;
      button.textContent=label;
      fail(error.message);
      return;
    }finally{
      window.removeEventListener("beforeunload",pending);
    }
    if(!form.isConnected)return;
    const project=typeof workspace!=="undefined" && workspace.active && key==="idea-drafts" && workspace.find(key,row.id)?.projectId;
    go(project?"projects/"+project+"?review=1":path+row.id);
  }
  return {read,submit,save,problems};
})();

function pipelineRows(drafts,plans,resolve){
  const byId=new Map(drafts.map(d=>[d.id,d]));
  const used=new Set(plans.map(p=>p.ideaId));
  const rows=[];
  for(const draft of drafts){
    if(used.has(draft.id))continue;
    const missing=!draft.keys.length || !draft.keys.every(resolve);
    rows.push({draft,updated:draft.updated,stage:missing?"attention":"draft",
      reason:missing?"A source is unavailable.":"No experiment planned yet.",
      action:missing?"Repair sources":"Plan experiment",
      path:missing?"drafts/"+draft.id+"?edit=1":"experiments/new?idea="+draft.id});
  }
  for(const plan of plans){
    const draft=byId.get(plan.ideaId), path="experiments/"+plan.id;
    function add(stage,reason,action,target=path){
      rows.push({plan,draft,updated:Math.max(plan.updated,draft?.updated||0),stage,reason,action,path:target});
    }
    if(!plan.paperIds.length || !plan.paperIds.every(resolve))
      add("attention","Linked paper unavailable.","Repair links",path+"?edit=1");
    else if(plan.ideaId && !draft)
      add("attention","Original draft unavailable. The saved protocol is preserved.","Review links",path+"?edit=1");
    else if(draft && plan.draftVersion && draft.updated!==(plan.reviewedVersion || plan.draftVersion))
      add("attention","Source draft changed. Check the saved protocol.","Compare draft",path+"?edit=1");
    else if(plan.stage==="On hold")add("hold","Experiment paused.","Review plan");
    else if(!plan.notes?.trim())add("plan","Define the protocol and baseline.","Edit protocol",path+"?edit=1");
    else if(plan.results?.trim() && plan.stage!=="Completed")add("results","Results recorded. Check the experiment status.","Review status",path+"?edit=1");
    else if(plan.stage==="Planned")add("plan","Review the setup before running.","Review setup",path+"?edit=1");
    else if(!plan.results?.trim())add("results","Record observations and supporting evidence.","Record results",path+"?edit=1&focus=results");
    else add("review","Results recorded. Verify claims before sharing.","Review submission","tracker?experiment="+plan.id);
  }
  return rows.sort((a,b)=>b.updated-a.updated);
}

function pipelinePage(){
  const rows=pipelineRows(researchStore.read("idea-drafts"),experimentPlans(),experimentSource);
  const stages={all:"All",attention:"Needs attention",draft:"Drafts",plan:"Planning",results:"Results",review:"Submission review",hold:"On hold"};
  const filter=route().query.get("stage");
  const current=Object.hasOwn(stages,filter)?filter:"all";
  const visible=stage=>rows.filter(row=>stage==="all" || row.stage===stage);
  return `<div class="pipeline">${head(workspace.active?"Next actions":"Research pipeline","See what each draft or experiment needs next.",workspace.active?"":link("inventory","Explore ideas →","btn main"))}
    ${workspace.active?workspace.tabs("pipeline"):workspace.controls()}
    <nav class="stage-filter" aria-label="Pipeline stage">${each(Object.entries(stages),([key,name])=>
      `<a href="#pipeline?stage=${key}" ${key===current?'aria-current="page"':""}>${name} <b>${visible(key).length}</b></a>`)}</nav>
    ${each(visible(current),({plan,draft,updated,stage,reason,action,path})=>`<article>
      <div><small><b class="${stage}">${stages[stage]}</b>${plan?" · "+esc(plan.stage):""} · ${esc(stamp(updated))}</small>
      <h2>${link(plan?"experiments/"+plan.id:"drafts/"+draft.id,(plan||draft).title,"paper-name")}</h2>
      <p>${reason}</p>
      ${plan && draft?link("drafts/"+draft.id,plan.title===draft.title?"Source draft":"Source draft · "+draft.title):""}</div>
      ${workspace.active && stage==="draft"?workspace.projectLink(draft):link(path,action+" →","btn")}</article>`) || (rows.length ? empty("No work in this stage.",link("pipeline","Show all")):
      section("Start with a research question","<p>Choose a paper or a proposed study. Save a draft or an experiment to see its next step here.</p>"+
        link(workspace.active?"discover":"papers","Find a paper","btn")+" "+link("drafts/new","Create a draft","btn")))}
  </div>`;
}
