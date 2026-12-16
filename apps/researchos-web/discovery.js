"use strict";

// The proceedings index is separate from saved projects and the hand-picked library.
const discovery=(()=>{
  const byId=new Map(), groups=new Map(), venues=["ACL","ICML","EMNLP"];
  let ready,failed="",activePaper;
  const format=n=>n.toLocaleString("en-US");
  const path=(page,params)=>page+(params.size?"?"+params:"");
  const paperUrl=(id,params)=>path("discover/"+id,params);
  function index(rows){
    const known=new Map(searchable.map(p=>[p.url,p]));
    for(const t of R.topics)groups.set(t.id,[]);
    groups.set("all",rows);
    for(const p of rows){
      const prior=known.get(p.url);
      if(p.citations==null && prior?.citations!=null){
        p.citations=prior.citations;p.asOf=R.citationDate;
      }
      p.topics=[...new Set([...p.topics,...(prior?.topics||[])])].filter(id=>groups.has(id));
      p.discovery=true;
      p.year=p.date.slice(0,4);
      p.subs={};
      for(const area of p.topics){
        const labels=Object.entries(subtopicRules[area]||{}).filter(([,re])=>re.test(p.title)).map(([k])=>k);
        if(p.labels?.[area] && !labels.includes(p.labels[area]))labels.push(p.labels[area]);
        p.subs[area]=labels.length?labels:["General & other"];
        groups.get(area).push(p);
      }
      byId.set(p.id,p);
    }
    ideation.registerPapers(rows);
  }
  async function init(){
    if(!workspace.active)return;
    if(!ready)ready=workspace.request("discovery-index").then(index).catch(e=>{failed=e.message;});
    await ready;
  }
  function home(q){
    const mode=q.get("sort")==="volume"?"volume":"growth";
    const totals={};
    for(const p of byId.values()){
      const key=p.conference+p.year;
      totals[key]=(totals[key]||0)+1;
    }
    const rows=R.topics.map(t=>{
      const papers=groups.get(t.id), tagged=papers.filter(p=>p.classified.includes(t.id));
      const share=year=>100*venues.reduce((sum,v)=>sum+tagged.filter(p=>p.year===year && p.conference===v).length/totals[v+year],0)/venues.length;
      const a=share("2025"),b=share("2026");
      return {t,a,b,growth:b-a,volume:tagged.filter(p=>p.year==="2026").length,papers};
    }).sort((a,b)=>b[mode]-a[mode]);
    const max=Math.max(...rows.map(x=>Math.max(x.a,x.b)),1);
    return head("Discover AI research","Choose an area to explore papers, inspect evidence and develop a research question.",link("discover?reports=1","Saved research","btn"))+
      workspace.trail("areas")+`<section class="discover-board"><header><div><h2>Research activity</h2>
      <p>${format(byId.size)} papers · ACL, ICML and EMNLP · 2025–2026</p></div>
      <div class="actions">${link("discover?area=all","Search all papers","btn")}${link("discover","Fastest growth",mode==="growth"?"btn main":"btn")}${link("discover?sort=volume","Most papers",mode==="volume"?"btn main":"btn")}</div></header>
      <div class="trend-row trend-head"><span>Research area</span><span>Share of papers</span><span>Change</span><span>2026 papers</span></div>
      ${each(rows,({t,a,b,growth,volume},i)=>`<a class="trend-row" href="#discover?area=${esc(t.id)}">
        <strong><span>${i+1}</span>${esc(t.name)}</strong>
        <div><small>${a.toFixed(2)}% → ${b.toFixed(2)}%</small><i style="width:${a/max*100}%"></i><i style="width:${b/max*100}%"></i></div>
        <b>${growth>0?"+":""}${growth.toFixed(2)} pp</b><span>${format(volume)} →</span></a>`)}
      </section><details class="project-help"><summary>How is growth measured?</summary>
      <p>Each venue has equal weight. We compare its share of papers tagged by the same title and abstract rules each year, then average the three changes in percentage points (pp). Volume counts tagged 2026 papers. This measures activity in these proceedings only. The reading list also includes additional topic matches from the existing library and PDF analysis.</p>
      ${each(venues,v=>`<p>${v} · 2025 — ${format(totals[v+"2025"])} · 2026 — ${format(totals[v+"2026"])}</p>`)}</details>`;
  }
  function list(q,area){
    const all=groups.get(area),subs=new Map();
    for(const p of all)for(const sub of p.subs[area]||[])subs.set(sub,(subs.get(sub)||0)+1);
    const counts=[...subs].sort((a,b)=>b[1]-a[1]).map(([s,n])=>[s,s+" ("+n+")"]);
    const select=(key,label,items)=>`<select class="field" aria-label="${label}" data-discover="${key}">
      ${each(items,([v,l])=>`<option value="${esc(v)}" ${q.get(key)===v?"selected":""}>${esc(l)}</option>`)}</select>`;
    const words=paperKeywords(q.get("q")||"");
    const matches=all.filter(p=>(!q.get("sub")||p.subs[area]?.includes(q.get("sub"))) &&
      (!q.get("venue")||p.conference===q.get("venue")) && (!q.get("year")||p.year===q.get("year")) &&
      (!q.has("full")||p.full) && words.every(w=>(p.title+" "+p.authors).toLowerCase().replace(/-/g," ").includes(w)));
    matches.sort((a,b)=>(q.get("order")==="cited"?(b.citations??-1)-(a.citations??-1):q.get("order")==="new"?0:Number(b.full)-Number(a.full))||b.date.localeCompare(a.date)||a.title.localeCompare(b.title));
    const pages=Math.max(1,Math.ceil(matches.length/15)),page=Math.min(Math.max(Number.parseInt(q.get("page"),10)||1,1),pages);
    const pageRows=matches.slice((page-1)*15,page*15);
    const nav=(n,label)=>{
      const params=new URLSearchParams(q);
      params.set("page",n);
      return n>0 && n<=pages?link(path("discover",params),label,"btn"):"";
    };
    return head(topics[area]?.name || "All proceedings",EXPLAIN[area]?.question || topics[area]?.description || "Search across both years, including papers without a topic assignment.",area==="all"?"":link("topics/"+area,"Learn the concept","btn"))+
      workspace.trail("papers")+`<form class="discover-filters">
      ${select("area","Research area",[["all","All areas"],...R.topics.map(t=>[t.id,t.name])])}
      ${area==="all"?"":select("sub","Subtopic",[["","All subtopics"],...counts])}
      ${select("venue","Conference",[["","All venues"],...venues.map(v=>[v,v])])}
      ${select("year","Year",[["","Both years"],["2026","2026"],["2025","2025"]])}
      ${select("order","Sort by",[["","PDF evidence first"],["new","Newest"],["cited","Most cited"]])}
      <input class="field" name="q" type="search" placeholder="Title or author" aria-label="Title or author" value="${esc(q.get("q"))}">
      <button class="btn">Search</button>
      <label><input data-discover="full" type="checkbox" ${q.has("full")?"checked":""}> PDF evidence only</label>
      ${[...q.keys()].some(k=>k!=="area")?link("discover?area="+area,"Reset"):""}</form>
      <div class="discover-count"><span>${plural(matches.length,"paper")} · ${format(matches.filter(p=>p.full).length)} with PDF evidence · ${format(matches.filter(p=>p.citations!=null).length)} with citation counts</span>
      </div>
      <p role="status" class="mute" id="batch-status"></p>
      ${synthesisUI.toolbar(pageRows,matches,q.get("sub")||topics[area]?.name||"All proceedings")}
      <div class="discover-table">${each(pageRows,p=>`<article><div>${synthesisUI.pick(p)}
        <small>${esc(p.venue)} · ${p.full?"PDF evidence":"Abstract & metadata"}${p.labels?.[area]?" · Abstract match":""}</small>
        <h3>${link(paperUrl(p.id,q),p.title,"paper-name")}</h3><small>${esc(p.authors.split(", ").slice(0,3).join(", "))}${p.authors.split(", ").length>3?" et al.":""}</small></div>
        <div>${p.citations==null?"Citations unavailable":format(p.citations)+" citations"}</div>
        </article>`)||empty("No matches. Try another subtopic or venue.")}</div>
      ${pages>1?`<div class="actions">${nav(page-1,"← Previous")} Page ${page} of ${pages} ${nav(page+1,"Next →")}</div>`:""}`;
  }
  const fieldNames=["problem","existing methods","method","experimental setup","comparison","findings","limitations","future work"];
  function evidence(p){
    return `<div class="discover-evidence">${each(fieldNames,k=>{
      const x=p.evidence[k];
      return `<section><h3>${k.charAt(0).toUpperCase()+k.slice(1)}</h3>
        ${x?`<p>${esc(x.text)}</p><small>${x.page?out(p.pdf+"#page="+x.page,"PDF · p. "+x.page):"Abstract"}${x.selection==="tied"?" · Multiple possible passages":""}</small>`:"<small>No passage extracted. Check the full paper.</small>"}</section>`;
    })}</div>`;
  }
  function candidate(p){
    const a=p.proposal;
    if(!a)return empty("Method or findings unavailable. Inspect the source before proposing a study.");
    const prior=p.prior, gap=p.evidence.limitations || p.evidence["future work"];
    return `<section class="review-decision"><small>Proposed research question · Novelty unverified</small><h2>${esc(a.question)}</h2>
      <p>${esc(a.hypothesis)}</p></section>
      ${gap?`<h3>Source passage to verify</h3><blockquote>${esc(gap.text)} ${gap.page?out(p.pdf+"#page="+gap.page,"p. "+gap.page):"Abstract"}</blockquote>`:"<p>This question comes from a topic-specific test. No limitation was extracted from this paper.</p>"}
      <details class="project-help"><summary>Related studies (${p.screened}) · Add a comparator</summary><p>Found ${p.screened} same-area papers sharing title terms. ${p.overlap} also match at least two terms in the proposed test. This is a keyword screen. Check the closest methods before claiming novelty.</p>
      ${prior?`<aside class="project-task research-resume"><div><small>Prior assessment of the source gap · ${esc(prior.status)}</small><strong>${out(prior.url,prior.title)}</strong><p>${esc(prior.rationale)}</p></div></aside>`:""}
      ${each(p.related,r=>`<article class="related-check"><h3>${out(r.url,r.title)}</h3>
        <small>Shared terms · ${esc(r.terms.join(", "))}</small>
        ${r.method?`<p>Method · ${esc(r.method)}</p>`:""}${r.finding?`<p>Finding · ${esc(r.finding)}</p>`:""}
        <label><input type="radio" name="prior-study" value="${esc(r.id)}"> Include this paper as a comparator in my draft</label></article>`)}
      </details><h2>Proposed test</h2><p>${esc(a.test)}</p><p>${esc(a.budget)}</p>
      <div class="cost-check"><label>GPU-hours per evaluation<input class="field" type="number" min="0" step="any" name="hours"></label>
      <label>Available GPU-hours<input class="field" type="number" min="0" step="any" name="available"></label>
      <output aria-live="polite">Enter your estimates to check the 12 evaluations. Training costs are separate.</output></div>
      <p>${esc(a.risk)}</p>
      <div class="actions"><button class="btn main" data-use-study>Draft this idea →</button></div>`;
  }
  function detail(p,q){
    const meta=byId.get(p.id),idea=q.has("idea");
    const next=new URLSearchParams(q);
    const analysis=new URLSearchParams(q);
    analysis.delete("idea");
    next.set("idea","1");
    return head(p.title,p.venue+" · "+p.date)+workspace.trail(idea?"draft":"evidence",null,null,paperUrl(p.id,analysis))+
      `<div class="discover-meta"><p>${esc(p.authors)}</p><div class="actions">${out(p.url,"Proceedings")}${out(p.pdf,"Read PDF")}
      ${meta.citations==null?"Citation count unavailable":out(meta.source||"https://openalex.org/"+(p.catalog||"").replace("oa-",""),format(meta.citations)+" citations · "+meta.asOf)}
      ${p.doi?out("https://doi.org/"+p.doi,"DOI"):""}</div></div>`+
      (idea?candidate(p):`<div class="research-resume"><div><strong>${p.full?"PDF passages available":"Abstract analysis"}</strong>
       <p>Automatically selected excerpts can miss context. Verify each claim against the paper.</p></div>
       <div class="actions">${!p.full?'<button class="btn main" data-read-full>Analyze full PDF</button>':""}
       </div></div>
       ${reportedTag(meta.catalog||"")}
       <details><summary>Read abstract</summary><p>${esc(p.abstract||"Abstract unavailable.")}</p></details>
       ${evidence(p)}
       <div class="actions">${p.proposal?link(paperUrl(p.id,next),"Explore a question →","btn main"):""}
       ${link("drafts/new?"+new URLSearchParams({source:p.id,return:paperUrl(p.id,q)}),"Write my own draft","btn")}</div>`);
  }
  function page(id){
    const q=route().query,area=q.get("area");
    if(failed)return empty(failed,link("topics","Browse the available library"));
    if(q.has("report")||q.has("reports")||q.has("job"))return synthesisUI.page();
    if(!groups.has(area))return '<div class="discover">'+home(q)+'</div>';
    if(!id)return '<div class="discover">'+list(q,area)+'</div>';
    if(!byId.has(id) || (area!=="all" && !byId.get(id).topics.includes(area)))return empty("Paper unavailable in this area.",link("discover","All areas"));
    return '<div class="discover" data-read-paper><p role="status">Reading source evidence…</p></div>';
  }
  async function start(full=false){
    synthesisUI.start();
    const box=document.querySelector("[data-read-paper]");
    if(!box)return;
    const {id,query}=route(),area=query.get("area")==="all"?byId.get(id)?.topics[0]:query.get("area");
    try{
      const p=await workspace.request(full?"read-pdf":"read-paper",{id,area});
      if(!box.isConnected)return;
      byId.get(id).full=p.full;
      activePaper=p;
      box.innerHTML=detail(p,query);
    }catch(e){
      const msg=document.createElement("p");
      msg.setAttribute("role","alert");msg.textContent=e.message;box.prepend(msg);
      const b=box.querySelector("[data-read-full]");
      if(b){b.disabled=false;b.textContent="Retry PDF";}
      box.querySelector("[role=status]")?.remove();
    }
  }
  function filter(key,value){
    const q=route().query;
    if(key==="area")q.delete("sub");
    if(value)q.set(key,value);else q.delete(key);
    q.delete("page");
    go(path("discover",q));
  }
  document.addEventListener("input",e=>{
    const box=e.target.closest(".cost-check");
    if(!box)return;
    const hours=box.querySelector("[name=hours]").valueAsNumber;
    const available=box.querySelector("[name=available]").valueAsNumber;
    const total=hours*12;
    box.querySelector("output").textContent=hours>0 && available>=0 ?
      "Estimated "+format(total)+" GPU-hours. "+(total<=available?"Within evaluation budget.":"Over budget by "+format(total-available)+" GPU-hours.") :
      "Enter a positive per-evaluation estimate and your available GPU-hours.";
  });
  document.addEventListener("change",e=>{
    if(e.target.dataset.discover)filter(e.target.dataset.discover,e.target.type==="checkbox"?(e.target.checked?"1":""):e.target.value);
  });
  document.addEventListener("submit",e=>{
    if(!e.target.matches(".discover-filters"))return;
    e.preventDefault();filter("q",e.target.elements.q.value.trim());
  });
  document.addEventListener("click",async e=>{
    if(e.target.matches("[data-batch]")){
      const button=e.target, status=document.querySelector("#batch-status");
      if(button.dataset.running){button.dataset.running="";button.disabled=true;return;}
      const pending=synthesisUI.pending(),area=route().query.get("area");
      button.dataset.running="yes";
      document.querySelectorAll(".syn-bar button:not([data-batch]), [data-pick]").forEach(el=>el.disabled=true);
      button.textContent="Stop after this paper";
      let done=0,failed=0;
      for(const paper of pending){
        if(!button.isConnected || !button.dataset.running)break;
        status.textContent="Reading "+(done+failed+1)+" of "+pending.length+" · "+paper.title;
        try{
          await workspace.request("read-pdf",{id:paper.id,area});
          paper.full=true;
          done++;
        }catch{failed++;}
      }
      if(button.isConnected){
        render();
        document.querySelector("#batch-status").textContent=done+" analyzed · "+failed+" unavailable · "+(pending.length-done-failed)+" remaining. Full-text passages are saved locally.";
      }
      return;
    }
    if(e.target.matches("[data-read-full]")){
      e.target.disabled=true;e.target.textContent="Reading PDF…";start(true);
    }
    if(e.target.matches("[data-use-study]")){
      const p=activePaper,a=p.proposal;
      const cost=document.querySelector(".cost-check output")?.textContent || "";
      const compare=byId.get(document.querySelector('[name="prior-study"]:checked')?.value);
      const proposal={keys:compare?[p.id,compare.id]:[p.id],title:"Robustness test · "+p.title.slice(0,128),question:a.question,hypothesis:a.hypothesis,test:(compare?"Check task compatibility and reproduce the comparator in “"+compare.title+"” before the paired test. ":"")+a.test+" "+a.budget+(cost.startsWith("Estimated")?" "+cost:""),risk:a.risk,
        gap:"Unverified question. "+(p.evidence.limitations?.text || p.evidence["future work"]?.text || "No source limitation extracted.")+(p.related.length?" Check overlap with "+p.related.map(r=>r.title+" "+r.url).join("; "):" Broaden the prior-work search.")};
      try{sessionStorage.setItem("discovery:"+p.id,JSON.stringify(proposal));}
      catch{toast("Browser storage unavailable. Try a manual draft.");return;}
      go("drafts/new?"+new URLSearchParams({source:p.id,candidate:"1",return:location.hash.slice(1)}));
    }
  });
  return {init,page,start,byId};
})();
