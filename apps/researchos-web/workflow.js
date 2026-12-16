"use strict";

// Combine the two checked publication sources while preserving each analysis record.
const researchViews = (() => {
  const data = window.RS.workflowData;
  const records = new Map(data.papers.map(p => [p.id,p]));
  const analyzed = data.papers.filter(p => p.cluster != null);
  const methods = analyzed.filter(p=>p.idea);
  const areaName = id => topics[id]?.name || id;
  const source = (url,title) => /^https:\/\//i.test(url) ? out(url,title) : esc(title);
  const venues = [...new Set(data.papers.map(p=>p.venue))];
  const venueFilter = ["venue","All venues",venues.map(v=>[v,v])];
  const stages = [["papers","Papers"],["intelligence","Analyze"],["inventory","Methods"],["experiments","Plan"]];
  // Only carry filters supported by the destination. Detail links retain the original result page.
  function listPath(page,query=route().query) {
    const params = new URLSearchParams();
    if(page==="inventory")params.set("view","papers");
    for(const key of ["q","area","venue"]) {
      const value=query.get(key);
      if(value) params.set(key,value);
    }
    return page+(params.size?"?"+params:"");
  }
  function detailPath(page,p,context=route()) {
    const {page:current,query}=context;
    const params=new URLSearchParams(query);
    if(page!==current && !params.has("from")) params.set("from",current);
    return page+"/"+p.id+(params.size?"?"+params:"");
  }
  function papersFrom(query){
    const params=new URLSearchParams(query);
    if(params.get("from")!=="papers"){
      params.delete("p");
      params.delete("kind");
    }
    if(params.has("venue")) params.set("kind",params.get("venue").split(" ")[0]);
    if(params.has("area")) params.set("topic",params.get("area"));
    for(const key of ["venue","area","cluster","view"]) params.delete(key);
    if(query.has("start")) params.set("from",query.get("start"));
    else params.delete("from");
    params.delete("start");
    return "papers"+(params.size?"?"+params:"");
  }
  function backLink(){
    const {page,query}=route(), params=new URLSearchParams(query);
    const from=params.get("from");
    const origin=stages.slice(0,3).find(([key])=>key===from)?.[0] || page;
    if(origin==="inventory") params.set("view","papers");
    if(origin==="papers") return link(papersFrom(query),"← Papers","back");
    params.delete("from");
    const names={papers:"Papers",intelligence:"Intelligence",inventory:"Paper methods"};
    return link(origin+(params.size?"?"+params:""),"← "+names[origin],"back");
  }
  function steps(p,origin="") {
    if(typeof workspace!=="undefined" && workspace.active)return "";
    const {page}=route();
    const context=origin ? {page:origin.split("/")[0],query:new URLSearchParams(origin.split("?")[1])} : route();
    return '<nav class="flow-steps" aria-label="Research steps">'+each(stages,([key,name],i)=>{
      const label=(i+1)+"  "+name;
      if(key===page) return '<span aria-current="step">'+label+'</span>';
      if(key==="experiments") return link(p?planPath(p):"experiments/new",label);
      if(key==="inventory" && p && !p.idea) return '<span title="No method extracted">—  '+name+'</span>';
      if(key==="papers") return link(papersFrom(context.query),label);
      return link(p?detailPath(key,p,context):listPath(key),label);
    })+'</nav>';
  }
  const wrap = (html,p) => '<div class="flow">'+steps(p)+html+'</div>';
  // Database row numbers can change on refresh. Persist the proceedings identifier.
  const sourceId = p => "pub-"+p.url.slice(8).replace(/\/$/,"").replaceAll("/","-");
  const bySource = new Map(data.papers.map(p=>[sourceId(p),p]));
  function mergePapers(catalog){
    const all=new Map(catalog.map(p=>[p.id,p]));
    const urls=new Map(catalog.map(p=>[p.url,p]));
    for(const [key,row] of bySource){
      const match=all.get(row.catalog_id) || urls.get(row.url);
      const conference=row.venue.split(" ")[0];
      const source=conference==="ACL"?"acl":"pmlr";
      const paper=match || {id:key,title:row.title,authors:row.authors.join(", "),conference,
        venue:row.venue,kind:"Proceedings",date:row.published,url:row.url,leaders:{},
        dateKind:row.published.length===7?"proceedings-month":"exact",citations:null,
        survey:/\b(survey|systematic review)\b/i.test(row.title),topics:[],sourceIds:[]};
      all.set(paper.id,{...paper,record:row,topics:[...new Set([...paper.topics,...row.topics])],
        sourceIds:[...new Set([...paper.sourceIds,source])]});
    }
    return [...all.values()];
  }
  const planPath = p => "experiments/new?paper="+sourceId(p)+"&return="+
    encodeURIComponent(route().page+"/"+p.id+"?"+route().query);
  function createIdea(p){
    const {page,id,query}=route();
    const origin=page+(id?"/"+id:"")+(query.size?"?"+query:"");
    return link("drafts/new?source="+encodeURIComponent(sourceId(p))+"&return="+encodeURIComponent(origin),"Use as draft","btn main");
  }
  function planActions(p){
    const plans=typeof experimentPlans==="function" ? experimentPlans().filter(x=>
      experimentIncludes(x,p)) : [];
    return '<div class="actions flow-bridge">'+
      (p.idea ? createIdea(p) : "")+
      link(planPath(p),"Plan experiment",plans.length || p.idea?"btn":"btn main")+
      proposals.connection(p)+each(plans,x=>link("experiments/"+x.id,"Open "+x.title,"btn"))+'</div>';
  }
  const format = n => n.toLocaleString("en-US");
  const facts = entries => '<dl class="flow-stats">'+each(entries,([name,value])=>
    `<div><dt>${esc(name)}</dt><dd>${esc(format(value))}</dd></div>`)+'</dl>';
  const areaChoices = () => R.topics.map(a=>[a.id,a.name]);
  const period = () => `Partial sample · ICORE 2026 A* · ${data.run.start_date} to ${data.run.end_date} · ACL and ICML proceedings`;
  const item = (meta,title,body,side="") => `<article class="flow-item"><div class="flow-line"><small>${esc(meta)}</small>${side}</div><h2>${title}</h2>${body}</article>`;
  const controls = (filters,placeholder) => {
    const q=route().query;
    return `<div class="flow-controls">
      <input class="field" type="search" data-flow="q" aria-label="${esc(placeholder)}" placeholder="${esc(placeholder)}" value="${esc(q.get("q"))}">
      ${each(filters,([key,name,rows])=>`<select class="field" data-flow="${key}" aria-label="${name}">
        <option value="">${name}</option>${each(rows,([id,title])=>`<option value="${esc(id)}" ${String(id)===q.get(key)?"selected":""}>${esc(title)}</option>`)}
      </select>`)}<span data-flow-reset ${[...q.keys()].some(k=>k!=="view")?"":"hidden"}>${link(route().page==="inventory"?"inventory?view=papers":route().page,"Reset")}</span></div>`;
  };
  function list(rows,display){
    const {page,query}=route();
    const size=12, pages=Math.max(1,Math.ceil(rows.length/size));
    const n=Math.max(1,Math.min(pages,parseInt(query.get("p"),10)||1)), start=(n-1)*size;
    const next=(num,title)=>{
      const params=new URLSearchParams(query);
      params.set("p",num);
      return link(page+"?"+params,title,"btn");
    };
    if (!rows.length) return empty("No matches. Try another filter or search term.");
    const pagination=`<div class="flow-line"><span class="mute small" role="status">${start+1}–${Math.min(start+size,rows.length)} of ${format(rows.length)}</span>
        <div class="actions">${n>1?next(n-1,"← Previous"):""}${n<pages?next(n+1,"Next →"):""}</div></div>`;
    return pagination+each(rows.slice(start,start+size),display);
  }

  function results(page) {
    const {query}=route(), area=query.get("area"), kind=query.get("kind");
    const choice = (key,value) => !query.get(key) || query.get(key)===String(value);
    const words=(query.get("q")||"").toLowerCase().trim().split(/\s+/).filter(Boolean);
    const matches = (...values) => {
      if(!words.length) return true;
      const text=values.join(" ").toLowerCase();
      return words.every(w=>text.includes(w));
    };
    const inScope = p => (!area||p.topics.includes(area)) && choice("venue",p.venue) &&
      matches(p.title,p.venue,...p.authors,p.published,p.idea);
    if(page==="inventory"){
      const rows=methods.filter(inScope);
      return list(rows,p=>item(p.venue+" · "+p.published,link("inventory/"+p.id+"?"+query,p.title,"flow-title"),
        `<blockquote>${esc(p.idea)}</blockquote><div class="actions">${createIdea(p)}${proposals.connection(p)}</div>`,source(p.url,"Source paper")));
    }
    const rows=analyzed.filter(p=>inScope(p)&&choice("cluster",p.cluster)&&
      (!kind||kind==="idea"&&p.idea));
    return list(rows,p=>item(p.venue+" · "+data.clusters[p.cluster],
      link("intelligence/"+p.id+"?"+query,p.title,"flow-title"),
      `<p>${esc(p.idea||(p.has_abstract?"No proposal sentence extracted.":"Title only · Abstract unavailable."))}</p>`));
  }
  const listing = (filters,hint) => controls(filters,hint)+`<div id="flow-results">${results(route().page)}</div>`;
  function intelligence(id){
    if(id){
      const p=records.get(Number(id));
      if(p?.cluster==null) return notFound();
      return wrap(backLink()+head(p.title,p.venue+" · "+p.published,source(p.url,"Open paper"))+
        section("Paper analysis",defs([["Cluster",link("intelligence?cluster="+p.cluster,data.clusters[p.cluster])],
          ["Abstract excerpt",esc(p.idea||(p.has_abstract?"No proposal sentence extracted.":"Unavailable. Cluster assigned from the title."))]]))+
        planActions(p)+
        section("Related titles",each(p.related,r=>link(detailPath("intelligence",records.get(r.id)),r.score.toFixed(2)+" · "+records.get(r.id).title,"row link"))||empty("No close title matches.")),p);
    }
    const {coverage,changes,midpoint}=data.trends;
    const counts = new Map();
    for(const p of analyzed) counts.set(p.cluster,(counts.get(p.cluster)||0)+1);
    const clusters=Object.entries(data.clusters).map(([id,name])=>[id,name,counts.get(Number(id))||0]).sort((a,b)=>b[2]-a[2]);
    return wrap(head("Research intelligence",period(),link(listPath("inventory"),"Paper methods →","btn"))+
      facts([["Proceedings",analyzed.length],["Title clusters",clusters.length],["Abstract excerpts",methods.length]])+
      `<details class="flow-note"><summary>Publication trends · ${changes.length?"Compare periods":"Insufficient coverage for growth estimates"}</summary>
        <p>Earlier and later paper counts, split on ${esc(midpoint)}. Growth comparisons require the same conference in both periods.</p>
        ${defs(Object.entries(coverage).map(([name,[a,b]])=>[name,format(a)+" → "+format(b)]))}
        ${each(changes,c=>`<p>${esc(c.venue)} · ${esc(data.clusters[c.cluster])} · ${esc(c.points)} percentage points</p>`)}</details>
        <p class="caveat">Clusters use titles. Excerpts are matched to the source abstracts.</p>`+
      listing([venueFilter,["kind","All proceedings",[["idea","With abstract excerpts"]]],
        ["cluster","All clusters",clusters.map(([k,n,count])=>[k,n+" ("+count+")"])],["area","All areas",areaChoices()]],"Search titles and evidence"));
  }
  function inventory(id){
    const brief=proposals.find(id);
    if(brief) return proposals.detail(brief);
    const {query}=route();
    if(!id && query.get("view")!=="papers" && !query.has("q") && !query.has("venue") && !query.has("p"))
      return proposals.overview(query.get("area"));
    if(id){
      const p=records.get(Number(id));
      if(!p?.idea) return notFound();
      return '<div class="flow idea-page">'+backLink()+
        head(p.title,p.venue+" · "+p.published,source(p.url,"Source paper"))+
        section("What the authors propose",`<p class="big">${esc(p.idea)}</p>`)+
        (Object.values(p.evidence).some(text=>text && text!==p.idea) ? section("More from the abstract",
          each([...new Set(Object.values(p.evidence))].filter(text=>text && text!==p.idea),text=>`<blockquote>${esc(text)}</blockquote>`)) : "")+
        planActions(p)+section("Paper details",defs([["Authors",esc(p.authors.join(", "))],["Related work",link(detailPath("intelligence",p),"Explore similar papers")],
          ["Areas",each(p.topics,t=>link("topics/"+t,areaName(t),"paper-area"))||"Unclassified"]]))+"</div>";
    }
    return '<div class="flow idea-page">'+
      head("Research ideas","Find a method from a published paper and use it to start a draft.",link("drafts/new","+ New draft","btn"))+
      proposals.tabs(query.get("area"))+
      `<div class="flow-line idea-guide"><span>${format(methods.length)} abstract excerpts · ACL and ICML</span>${ideation.exampleLink()}</div>`+
      listing([["area","All areas",areaChoices()],venueFilter],"Search methods, titles or authors")+"</div>";
  }
  function reviews(id){
    if(id) return notFound();
    return wrap(head("Experiment reviews","No verified experiment reviews are available.",link("experiments","Experiments →","btn")));
  }
  document.addEventListener("input",e=>{
    const key=e.target.dataset.flow;
    if(!key) return;
    const {page,query}=route();
    if(page==="inventory") query.set("view","papers");
    if(e.target.value) query.set(key,e.target.value); else query.delete(key);
    query.delete("p");
    history.replaceState(null,"","#"+page+(query.size?"?"+query:""));
    $("[data-flow-reset]").hidden=![...query.keys()].some(k=>k!=="view");
    $("#flow-results").innerHTML=results(page);
  });
  return {mergePapers,papersFrom,intelligence,inventory,reviews,steps,sourceId,bySource};
})();

// Use saved relationships, never the position of an item in the current list.
function researchTrail(stage,draft,plan){
  if(workspace.active)return workspace.trail(stage,draft,plan);
  const study=plan?.study && reportStudy(...plan.study);
  const paper=plan && experimentSource(plan.paperIds[0]);
  const first=study ? ["ideas",study.kind==="gap"?"Open questions":"Study ideas",study.path] :
    draft ? ["ideas",draft.origin?"Original idea":"Research ideas",draft.origin || "inventory"] :
    paper && !paper.pdf ? ["papers","Source paper",paperPath(paper)] : ["papers","Papers","papers"];
  const steps=[
    first,...(draft?[["draft","My draft","drafts/"+draft.id]]:[]),
    ["experiment","Experiment",plan && "experiments/"+plan.id],
    ["tracker","Submission plan",plan && "tracker?experiment="+plan.id]
  ];
  return `<nav class="research-trail" aria-label="Research workflow">${each(steps,([key,label,path],i)=>{
    const text=(i+1)+"  "+label;
    return key===stage?`<span aria-current="step">${text}</span>`:path?link(path,text):`<span>${text}</span>`;
  })}</nav>`;
}

function ideaResume(){
  const draft=researchStore.read("idea-drafts")[0], plan=experimentPlans()[0];
  const latest=plan && (!draft || plan.updated>=draft.updated) ? plan : draft;
  if(!latest)return "";
  const experiment=latest===plan;
  return `<aside class="research-resume"><div><small>Continue working · ${experiment?esc(plan.stage):"Saved draft"}</small>
    <strong>${esc(latest.title)}</strong></div>
    ${link((experiment?"experiments/":"drafts/")+latest.id,experiment?"Open experiment →":"Resume draft →","btn")}</aside>`;
}
