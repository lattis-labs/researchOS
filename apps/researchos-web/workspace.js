"use strict";

const workspace = (() => {
  const active=document.documentElement.dataset.workspace==="sqlite";
  const kinds=["idea-drafts","experiments","pilots","logs"];
  const labels=["Draft","Experiment","Pilot","Run log"];
  let records=null;
  const rows=kind=>records?.[kind] || [];
  const find=(kind,id)=>rows(kind).find(row=>row.id===id);
  async function request(action,data={}){
    const response=await fetch("/api/"+action,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(data)});
    if(!response.headers.get("content-type")?.includes("application/json"))throw new Error("Workspace server unavailable.");
    const result=await response.json();
    if(!response.ok)throw new Error(result.error);
    return result;
  }
  async function update(action,data){
    records=await request(action,data);
    if(action!=="state")channel?.postMessage("changed");
  }
  const channel=active && typeof BroadcastChannel!=="undefined"?new BroadcastChannel("rs-projects"):null;
  if(channel)channel.onmessage=()=>{
    if(["projects","pipeline"].includes(route().page))start();
  };
  async function start(){
    if(active){
      try{await Promise.all([update("state"),discovery.init()]);}
      catch(error){
        $("#main").innerHTML=empty("Cannot load the project database. "+error.message, '<button class="btn" data-retry-db>Retry</button>');
        return;
      }
    }
    render();
  }
  function controls(){
    return `<div class="actions"><button class="btn" data-export-projects>${active?"Export projects":"Export browser records"}</button>
      ${active?'<label class="btn">Import records<input type="file" hidden accept=".json" id="import-projects"></label>':""}</div>`;
  }
  async function backup(){
    if(active)return {format:"researchos-1",...records};
    const drafts=researchStore.read("idea-drafts"), plans=experimentPlans();
    if(researchStore.problems.size)throw new Error("Check browser storage before exporting.");
    const pilots=[];
    for(const draft of drafts){
      const pilot=JSON.parse(localStorage.getItem("rs:pilot-"+draft.id));
      if(pilot)pilots.push({...pilot,id:draft.id,updated:pilot.version});
    }
    const logs=(await accessLogs(false,s=>s.getAll())).map(log=>({...log,id:log.key,updated:log.created}));
    return {format:"researchos-1","idea-drafts":drafts,experiments:plans,pilots,logs};
  }
  function projectLink(row){
    if(!active || !row?.projectId)return "";
    const draft=!!row.keys;
    return link("projects/"+row.projectId,draft?"Review draft →":"Open project",draft?"btn main":"btn");
  }
  function trail(stage,draft,plan,source=""){
    const origin=source||draft?.origin||"";
    const fromDiscovery=/^discover[/?]/.test(origin);
    const filters=new URLSearchParams(fromDiscovery?origin.split("?")[1]:"");
    const evidence=fromDiscovery && (origin.startsWith("discover/") || filters.has("report"))?origin:null;
    for(const key of ["report","reports","job","idea"])filters.delete(key);
    if(!filters.has("area"))filters.set("area","all");
    const project=draft?.projectId || plan?.projectId;
    const experiment=plan && "experiments/"+plan.id;
    const stages=[
      ["areas","Discover","discover"],
      ["papers","Papers","discover?"+filters],
      ["evidence","Evidence",evidence],
      ["draft","Draft",draft && "drafts/"+draft.id],
      ["review","Review",project && "projects/"+project+"?review=1"],
      ["experiment","Experiment",experiment],
      ["results","Results",experiment && experiment+(plan.results?.trim()?"?view=results":"?edit=1&focus=results")],
      ["tracker","Submission",plan && "tracker?experiment="+plan.id]
    ];
    return `<nav class="workspace-steps" aria-label="Research pipeline">${each(stages,([key,label,path],i)=>{
      const text=`<b>${i+1}</b><span>${label}</span>`;
      if(stage===key)return `<span aria-current="step">${text}</span>`;
      return path?`<a href="#${esc(path)}">${text}</a>`:`<span aria-disabled="true">${text}</span>`;
    })}</nav>`;
  }
  function tabs(activePage){
    return `<nav class="area-tabs project-tabs" aria-label="Workspace">${each([["projects","Projects"],["drafts","Drafts"],["pipeline","Next actions"]],([key,name])=>
      `<a href="#${key}" ${key===activePage?'aria-current="page"':""}>${name}</a>`)}</nav>`;
  }
  function home(list){
    const start=`<section class="project-start"><div><h2>Start from a research area</h2>
      <p>Compare papers, choose a question and save it as a project.</p>
      <div class="actions">${link("discover","Discover papers →","btn main")}${link("drafts/new","Write an idea","btn")}</div>
      </div></section>`;
    return '<div class="project-home">'+head("Projects",list.length?"Open a project to review the idea, track experiments and plan submission.":"Your saved ideas, reviews and experiments will appear here.",list.length?link("drafts/new","+ New project","btn main"):"")+
      tabs("projects")+
      (list.length?each(list,([key,items])=>{
        const draft=items.find(i=>i.kind==="idea-drafts")?.row;
        const plans=items.filter(i=>i.kind==="experiments").map(i=>i.row);
        const next=pipelineRows(draft?[draft]:[],plans,experimentSource)[0];
        return `<article class="research-resume"><div><small>${esc(stamp(latest(items)))} · ${plural(plans.length,"experiment")}</small>
          <strong>${esc(items[0].row.title)}</strong>
          <p>${esc(next?.reason||"Review the draft and choose a test.")}</p></div>
          ${link("projects/"+key,"Open project →","btn")}</article>`;
      }):start)+

      '<details class="project-help"><summary>Import or export records</summary><p>To move older work, open <a class="link" href="http://localhost:8000/#pipeline" target="_blank" rel="noopener">Pipeline on port 8000</a> in the original browser and export your records. Import the file here. Exports include records and logs. History stays in the database.</p>'+controls()+'</details></div>';
  }
  function page(id){
    const projects=new Map();
    for(const kind of kinds)for(const row of rows(kind)){
      if(!projects.has(row.projectId))projects.set(row.projectId,[]);
      projects.get(row.projectId).push({kind,row});
    }
    if(!id){
      const list=[...projects].sort((a,b)=>latest(b[1])-latest(a[1]));
      return home(list);
    }
    const items=projects.get(id);
    if(!items)return empty("Project unavailable.",link("projects","All projects"));
    const draft=items.find(i=>i.kind==="idea-drafts")?.row;
    const papers=[...new Set(items.flatMap(({row})=>row.keys || row.paperIds || []))];
    const plans=items.filter(i=>i.kind==="experiments").map(i=>i.row);
    const next=pipelineRows(draft?[draft]:[],plans,experimentSource)[0];
    const reviewing=route().query.has("review");
    const others=plans.filter(p=>reviewing || p!==next?.plan);
    const task=next?.stage==="attention"||next?.plan?`<aside class="research-resume project-task">
      <div><small>Next action · ${esc(next.plan?.stage||"Draft")}</small>${next.plan && next.path!=="experiments/"+next.plan.id?`<strong>${link("experiments/"+next.plan.id,next.plan.title===items[0].row.title?"Open experiment":next.plan.title)}</strong>`:""}<p>${esc(next.reason)}</p></div>
      ${link(next.path,next.action+" →","btn main")}</aside>`:"";
    const review=projectReviews.panel(id,items);
    return link("projects","← Projects","back")+head(items[0].row.title,draft?.question || "Experiment project")+
      trail("review",draft,next?.plan)+
      (reviewing?"":task)+(plans.length&&!reviewing?`<details class="project-help"><summary>Reviews</summary>${review}</details>`:review)+
      (draft && plans.length && !reviewing?link("experiments/new?idea="+draft.id,"+ Plan another experiment"):"")+
      (others.length?`<section><h2>${reviewing?"Experiments":"Other experiments"}</h2>${each(others,p=>`<p>${link("experiments/"+p.id,p.title)} · ${esc(p.stage)}${p.results?" · Results recorded":""}</p>`)}</section>`:"")+
      '<details class="project-help"><summary>Records and version history</summary>'+each(items,({kind,row})=>{
        const path=kind==="idea-drafts" || kind==="pilots"?"drafts/"+row.id:"experiments/"+(row.plan||row.id);
        return `<article class="project-record"><div class="research-resume"><div><small>${labels[kinds.indexOf(kind)]} · ${esc(stamp(row.updated))}</small>
          <strong>${link(path,row.title||row.name||"Pilot measurements")}</strong></div>
          <button class="btn" data-history="${kind}" data-record="${esc(row.id)}">History</button></div><div class="versions"></div></article>`;
      })+'</details>'+`<details class="project-help"><summary>Source papers (${papers.length})</summary>${experimentPapers(papers)}</details>`;
  }
  const latest=items=>Math.max(...items.map(i=>i.row.updated));
  document.addEventListener("change",async e=>{
    if(e.target.id!=="import-projects" || !e.target.files.length)return;
    try{
      const data=JSON.parse(await e.target.files[0].text());
      if(data.format!=="researchos-1")throw new Error("Choose a ResearchOS export.");
      if(!confirm("Import these records into SQLite? Existing revisions will be preserved."))return;
      for(const log of data.logs || []){
        if(log.kind==="GPU")parseGPU(log.text);
        else parseTrainer(log.text);
      }
      await update("import",data);
      render();
      toast("Import complete.");
    }catch(error){alert(error.message);}
    finally{e.target.value="";}
  });
  document.addEventListener("click",async e=>{
    const b=e.target.closest("[data-export-projects],[data-history],[data-restore],[data-retry-db]");
    if(!b)return;
    b.disabled=true;
    try{
      if(b.hasAttribute("data-retry-db"))return await start();
      if(b.hasAttribute("data-export-projects")){
        const data=await backup();
        const a=document.createElement("a");
        a.href=URL.createObjectURL(new Blob([JSON.stringify(data)],{type:"application/json"}));
        a.download="researchos-"+Date.now()+".json";
        a.click();
        setTimeout(()=>URL.revokeObjectURL(a.href),10000);
      }else if(b.dataset.history){
        const box=b.closest("article").querySelector(".versions");
        if(box.childElementCount){box.replaceChildren();return;}
        const kind=b.dataset.history,id=b.dataset.record;
        const versions=await request("history",{kind,id});
        box.innerHTML=each(versions,(row,i)=>`<details><summary>${i?"Revision "+(versions.length-i):"Current"} · ${esc(stamp(row.updated))}</summary>
          <pre>${esc(JSON.stringify(row,null,2))}</pre>${i?`<button class="btn" data-restore="${kind}" data-record="${esc(id)}" data-revision="${row.updated}" data-current="${versions[0].updated}">Restore this revision</button>`:""}</details>`);
      }else if(confirm("Restore this version as a new revision? All existing revisions will be kept.")){
        await update("restore",{kind:b.dataset.restore,id:b.dataset.record,revision:Number(b.dataset.revision),version:Number(b.dataset.current)});
        render();
        toast("Restored as a new revision.");
      }
    }catch(error){alert(error.message);}
    finally{b.disabled=false;}
  });
  return {active,trail,start,rows,find,page,controls,tabs,projectLink,request,save:(kind,row,version)=>update("save",{kind,row,version})};
})();
