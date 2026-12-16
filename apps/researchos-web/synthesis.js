"use strict";
const synthesisUI=(()=>{
  let chosen=new Set(), rows=[], shortlist=[], scope="", busy=false;
  try {chosen=new Set(JSON.parse(sessionStorage.getItem("comparison")||"[]"));}catch{}
  const pick=p=>`<label class="syn-pick"><input type="checkbox" data-pick="${esc(p.id)}" aria-label="Select ${esc(p.title)}" ${chosen.has(p.id)?"checked":""}></label>`;
  function pending(){
    return (chosen.size?[...chosen].map(id=>discovery.byId.get(id)):rows).filter(p=>p&&!p.full);
  }
  function controls(){
    const n=chosen.size;
    const count=n||shortlist.length;
    const missing=pending().length;
    const label=n?n+" selected":count>=2?"First "+plural(count,"paper"):"Choose at least two papers";
    return `<div class="actions"><strong>${label}</strong>
      <button class="btn main" data-research ${busy||count<2?"disabled":""}>Run Research →</button>
      ${n?'<button class="btn" data-clear>Clear</button>':""}
      ${link(path({reports:1}),"Saved research")}</div>
      <details class="syn-options"><summary>More options</summary><div class="actions">
      <button class="btn" data-compare ${busy||(n||rows.length)<2?"disabled":""}>${busy?"Please wait…":n?"Compare selected":"Compare page ("+rows.length+")"}</button>
      ${missing?`<button class="btn" data-batch ${busy?"disabled":""}>Analyze ${plural(missing,"missing PDF")}</button>`:""}
      </div><small>Compare uses saved excerpts. PDF analysis only updates the local evidence.</small></details>
      <small>${n?"Uses the selection across filters. ":""}Research fetches missing PDFs, searches public indexes and proposes questions with local Qwen.</small>
      ${n?`<details><summary>Selected papers</summary>${each([...chosen],id=>`<p>${esc(discovery.byId.get(id).title)} <button class="btn" data-drop="${esc(id)}">Remove</button></p>`)}</details>`:""}
      <small role="status"></small>`;
  }
  function toolbar(pageRows,matches,label){
    shortlist=matches.slice(0,5);
    scope=label;
    rows=pageRows;
    chosen=new Set([...chosen].filter(id=>discovery.byId.has(id)).slice(0,15));
    return `<div class="syn-bar">${controls()}</div>`;
  }
  function refresh(message=""){
    try{sessionStorage.setItem("comparison",JSON.stringify([...chosen]));}catch{}
    const bar=document.querySelector(".syn-bar");
    if(!bar||bar.querySelector("[data-batch][data-running]"))return;
    bar.innerHTML=controls();
    bar.querySelector("[role=status]").textContent=message;
    document.querySelectorAll("[data-pick]").forEach(b=>b.checked=chosen.has(b.dataset.pick));
  }
  document.addEventListener("change",e=>{
    if(!e.target.matches("[data-pick]"))return;
    const id=e.target.dataset.pick;
    if(e.target.checked && chosen.size>=15)return refresh("Remove a paper before adding another.");
    if(e.target.checked)chosen.add(id);else chosen.delete(id);
    refresh();
  });
  function path(params){
    const q=new URLSearchParams(route().query);
    q.delete("report");q.delete("reports");q.delete("job");
    for(const [key,value] of Object.entries(params))q.set(key,value);
    return "discover"+(q.size?"?"+q:"");
  }
  document.addEventListener("click",async e=>{
    const bar=e.target.closest(".syn-bar");
    if(!bar)return;
    const d=e.target.dataset;
    if("clear" in d){chosen.clear();refresh();}
    if("drop" in d){chosen.delete(d.drop);refresh();}
    if(("compare" in d||"research" in d) && !busy){
      const auto="research" in d;
      const ids=chosen.size?[...chosen]:(auto?shortlist:rows).map(p=>p.id);
      busy=true;refresh();
      let error="";
      try{
        const result=await workspace.request(auto?"run-research":"synthesize",{ids,scope:chosen.size?"Selected papers":scope});
        if(bar.isConnected)go(path(auto?{job:result.id}:{report:result.id}));
      }catch(err){error=err.message;}
      finally{busy=false;refresh(error);}
    }
  });
  const page=()=>'<div class="discover syn" data-report><p role="status">Loading comparisons…</p></div>';
  function evidence(p,field){
    const x=p.fields[field];
    if(!x)return '<span class="mute">No excerpt</span>';
    return `${esc(x.text)}<br>${x.page?out(p.pdf+"#page="+x.page,"PDF p. "+x.page):out(p.url,"Abstract")}`;
  }
  function matrix(papers){
    const names=["problem","existing methods","method","experimental setup","comparison","findings","limitations","future work"];
    return `<div class="syn-scroll" tabindex="0" role="region" aria-label="Evidence by paper"><table><thead><tr><th>Evidence</th>
      ${each(papers,(p,i)=>`<th>${link("discover/"+p.id+"?area=all",(i+1)+". "+p.title)} · ${esc(p.venue)}</th>`)}</tr></thead>
      <tbody>${each(names,k=>`<tr><th scope="row">${k}</th>${each(papers,p=>`<td>${evidence(p,k)}</td>`)}</tr>`)}</tbody></table></div>`;
  }
  function report(r){
    const papers=r.papers, num=id=>papers.findIndex(p=>p.id===id)+1;
    const source=id=>papers[num(id)-1];
    const matched=r.pairs.filter(pair=>pair.shared.benchmarks.length);
    const summary=matched.length?plural(matched.length,"pair")+(matched.length===1?" mentions":" mention")+" a common benchmark. Verify splits, metrics and baselines before comparing scores.":"No shared benchmark was found in the extracted experiment passages. Verify the original protocols before comparing scores.";
    return head(r.run?"Research review · "+r.run.scope:"Literature comparison",plural(papers.length,"paper")+" · "+papers.filter(p=>p.has_pdf).length+" with PDF excerpts · "+stamp(r.created),link(path({reports:1}),"Saved research","btn"))+
      workspace.trail("evidence",null,null,location.hash.slice(1))+
      each(r.warnings||[],w=>`<p class="warn">${esc(w)}</p>`)+
    `<details class="syn-panel"><summary>Study connections (${r.pairs.length})</summary>
      <div class="syn-tags">${each(r.themes,t=>`<button type="button" aria-pressed="false" data-theme="${esc(t)}">${esc(t)} · ${papers.filter(p=>p.concepts.includes(t)).length}</button>`)}</div><div data-connections aria-live="polite"></div><p>${summary}</p>
      ${each([...r.pairs].sort((a,b)=>b.shared.benchmarks.length-a.shared.benchmarks.length||b.concepts.length-a.concepts.length),pair=>`
        <div class="syn-edge"><strong>${each(pair.ids,id=>`<span>${num(id)}. ${esc(source(id).title)}</span>`)}</strong>
        ${esc([...pair.concepts,...pair.shared.benchmarks,...pair.shared.metrics].join(" · ")||"No shared concepts or evaluation terms extracted")} · ${esc(pair.status)}</div>`)}</details>
      <details class="syn-panel"><summary>Compare evidence side by side</summary>
      <p>Scroll across to review each paper. Missing excerpts indicate incomplete extraction.</p>${matrix(papers)}</details>
      <h2>Research questions (${r.questions.length})</h2>
      ${r.questions.length?`<p>Keyword search across ${r.screened.toLocaleString()} local abstracts. Novelty remains unverified.</p>`:
        "<p>No supported question emerged. Choose related methods and analyze PDFs to look for explicit limitations or future work matching a proposed test.</p>"}
      ${each(r.questions,(q,i)=>`<section class="syn-panel">
        <small>${r.run && r.questions.length>1?"#"+(i+1)+" · ":""}${esc(q.label)}${q.blocked?" · Source overlap detected":""}</small><h3>${esc(q.question)}</h3>
        ${q.benchmarks?.length===0?'<p class="warn">No shared benchmark identified for this pair. Check that both methods can use the same task, split and metric before comparing them.</p>':""}
        <p><b>Author evidence · ${q.field}</b> from ${esc(source(q.keys[0]).title)}</p>
        <blockquote>${evidence(source(q.keys[0]),q.field)}</blockquote>
        ${r.run?review(q):""}
        <details><summary>Source methods</summary>${r.run?`<p>${esc(q.support.join(" · ")||"Limited evidence")}</p>`:""}${each(q.keys,id=>`<h4>${esc(source(id).title)}</h4><p>${evidence(source(id),"method")}</p>`)}</details>
        <details><summary>Local matches (${q.matches})</summary>
        <p>Search pattern with related titles or benchmarks</p><code>${esc(q.query)}</code>
        ${each(q.prior,h=>`<p>${out(h.url,h.title)}<br>${esc(h.passage)}</p>`)}${q.matches>3?"Showing the three closest matches.":""}</details>
        <details><summary>Proposed experiment</summary>${r.run?"":`<p>${esc(q.hypothesis)}</p>`}<p>${esc(q.test)}</p><p>${esc(q.risk)}</p></details>
        ${q.blocked?"<p>A source already mentions the test condition. Review the overlap before proposing a different test.</p>":`<button class="btn main" data-proposal="${q.id}">${r.run?"Accept for drafting →":"Draft this idea →"}</button>`}
      </section>`)}`;
  }
  function review(q){
    return `<h4>${q.model?"Model hypothesis · "+esc(q.model):"Rule-based hypothesis"}</h4>
      <p>${esc(q.hypothesis)}</p>
      ${q.objection?`<p><b>Model objection</b> · ${esc(q.objection)}</p>`:""}
      ${q.external?`<details><summary>Public search · ${q.external.filter(s=>s.available).length} of 3 sources responded</summary>
      <p>Query · ${esc(q.scope)}</p>
      ${each(q.external,s=>`<h4>${esc(s.source)}</h4>${s.available?
        each(s.hits,h=>`<p>${out(h.url,h.title)} ${esc(h.year)}</p>`)||"No results returned":"Search unavailable"}`)}
      <p>Search leads only. Verify the methods and publication status.</p></details>`:""}`;
  }
  async function follow(box,id,back){
    while(box.isConnected){
      const [job]=await workspace.request("research-jobs",{id});
      if(!box.isConnected)return;
      if(!job)throw Error("Research run unavailable.");
      if(job.report){
        history.replaceState(null,"","#"+path({report:job.report}));
        return start();
      }
      const running=job.state==="running";
      if(box.dataset.stage!==job.message){
        box.dataset.stage=job.message;
        box.innerHTML=workspace.trail("evidence",null,null,location.hash.slice(1))+head(job.spec.scope,plural(job.spec.ids.length,"paper"),link(path({reports:1}),"Saved research","btn"))+
          `<section class="syn-panel"><h2 role="status">${esc(job.message)}</h2>
          ${running?`<progress max="6" value="${job.step+1}"></progress>
          ${each(job.steps,(s,i)=>`<p>${i<job.step?"✓":i===job.step?"→":i+1+"."} ${esc(s)}</p>`)}
          <small>You can leave this page. Follow progress in Saved research.</small>`:'<button class="btn" data-retry-run>Retry run</button>'}</section>`;
      }
      if(!running){
        box.querySelector("[data-retry-run]").onclick=async e=>{
          e.target.disabled=true;
          try{go(path({job:(await workspace.request("run-research",job.spec)).id}));}
          catch(err){e.target.disabled=false;toast(err.message);}
        };
        return;
      }
      await new Promise(resolve=>setTimeout(resolve,1500));
    }
  }
  function saved(reports,jobs){
    const runs=new Map();
    for(const job of jobs)if(job.report && !runs.has(job.report))runs.set(job.report,job);
    const groups=new Map();
    for(const item of reports){
      const spec=runs.get(item.id)?.spec;
      const key=spec?JSON.stringify([spec.scope,[...spec.ids].sort()]):item.id;
      if(!groups.has(key))groups.set(key,[]);
      groups.get(key).push(item);
    }
    const pending=jobs.filter(j=>!j.report);
    return head("Saved research","")+
      each(pending,j=>`<div class="saved-run">${link(path({job:j.id}),j.spec.scope)}<small>${esc(j.message)} · ${esc(stamp(j.created))}</small></div>`)+
      each([...groups.values()],([latest,...older])=>{
        const spec=runs.get(latest.id)?.spec;
        const title=spec?spec.scope:latest.title;
        return `<article class="saved-run">${link(path({report:latest.id}),title)}
          <small>${spec?plural(spec.ids.length,"paper")+" · ":""}${esc(stamp(latest.created))}</small>
          ${spec?`<small>${esc(latest.title)}</small>`:""}
          ${older.length?`<details><summary>Earlier reports (${older.length})</summary>${each(older,x=>`<p>${link(path({report:x.id}),stamp(x.created))}</p>`)}</details>`:""}</article>`;
      })+(!reports.length&&!pending.length?empty("Select two or more papers in Discover to start."):"");
  }
  async function start(){
    const box=document.querySelector("[data-report]");
    if(!box)return;
    const id=route().query.get("report"),back=link(path({}),"← Back to discovery","back");
    try{
      const job=route().query.get("job");
      if(job)return await follow(box,job,back);
      const jobs=id?[]:await workspace.request("research-jobs");
      const r=await workspace.request("syntheses",{id});
      if(!box.isConnected)return;
      if(id && r.run){
        for(const paper of r.papers){
          const entry=discovery.byId.get(paper.id);
          if(entry && paper.has_pdf)entry.full=true;
        }
      }
      box.innerHTML=id?report(r):back+saved(r,jobs);
      box.onclick=e=>{
        if(e.target.matches("[data-theme]")){
          const topic=e.target.dataset.theme,open=e.target.getAttribute("aria-pressed")==="false";
          for(const button of box.querySelectorAll("[data-theme]"))
            button.setAttribute("aria-pressed",String(open && button===e.target));
          box.querySelector("[data-connections]").innerHTML=open?each(r.papers.filter(p=>p.concepts.includes(topic)),p=>`
            <div class="syn-node">${link("discover/"+p.id+"?area=all",p.title)}
            <details><summary>View abstract</summary><p>${esc(p.abstract)}</p>${out(p.url,"Proceedings")}</details></div>`):"";
          return;
        }
        if(!e.target.matches("[data-proposal]"))return;
        const q=r.questions.find(x=>x.id===e.target.dataset.proposal);
        if(!q||q.blocked)return;
        const source=r.papers.find(p=>p.id===q.keys[0]);
        // Pilot scoring requires two measures. Keep the suggested metric in the protocol.
        const candidate={gapId:q.id,keys:q.keys,title:q.label,question:q.question,
          hypothesis:q.hypothesis,gap:source.fields[q.field].text,
          test:q.metric?q.test+" Primary measure: "+q.metric+".":q.test,
          risk:[q.benchmarks?.length===0?"No shared benchmark identified. Establish a common evaluation first.":"",q.objection,q.risk].filter(Boolean).join(" ")};
        sessionStorage.setItem("discovery:"+q.id,JSON.stringify(candidate));
        go("drafts/new?"+new URLSearchParams({source:q.id,candidate:"1",return:location.hash.slice(1)}));
      };
    }catch(e){box.innerHTML=back+empty(e.message);}
  }
  return {page,start,pick,toolbar,pending};
})();
