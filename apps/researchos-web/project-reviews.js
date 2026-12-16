"use strict";

const projectReviews=(()=>{
  function panel(project,items){
    const choices=items.filter(x=>["idea-drafts","experiments"].includes(x.kind));
    return `<section class="agent-review" data-review-project="${esc(project)}">
      <h2>Research review</h2>
      <form class="actions"><select class="field" aria-label="Record to review" ${choices.length===1?"hidden":""}>
      ${each(choices,({kind,row})=>`<option data-kind="${kind}" value="${esc(row.id)}" data-version="${row.updated}">${kind==="experiments"?"Experiment":"Draft"} · ${esc(row.title)}</option>`)}
      </select><button class="btn main" disabled>Run review</button></form>
      <p class="mute" role="status">Loading review history…</p>
      <div class="review-history"></div></section>`;
  }
  function report(review,current){
    const {events,kind,id,version}=review;
    const data=Object.fromEntries(events.filter(e=>e.kind==="output").map(e=>[e.agent,e.payload]));
    const {scout,topics,gaps,scientist,critic}=data;
    const error=events.find(e=>e.kind==="error");
    const row=workspace.find(kind,id);
    const stale=row?.updated!==version;
    const gap=gaps?.gaps[0],idea=scientist?.idea;
    const methods=new Map(topics?.extracts.map(x=>[x.paper_id,x]));
    const label=(k,value)=>value?`<p><b>${esc(k)}</b> · ${esc(value)}</p>`:"";
    const design=idea && [["Hypothesis",idea.hypothesis],["Method",idea.method],["Baseline",idea.baseline],
      ["Dataset",idea.dataset_plan],["Measure",idea.metric],["Budget",idea.compute_budget],["Disconfirming result",idea.disconfirming_result]];
    return `${current && !stale && idea && critic && kind==="idea-drafts"?`<div class="review-decision">
        <div class="actions">${link("drafts/"+id+"?edit=1","Revise draft","btn main")}
        <button class="btn" data-open-pilot="${esc(id)}" data-run="${esc(review.run.id)}" data-protocol="${scientist.saved_protocol?"":esc(design.map(([k,v])=>k+" · "+v).join("\n\n"))}">Prepare experiment →</button></div></div>`:""}
      ${stale?`<small>Saved ${esc(stamp(version))}</small>`:""}
      ${stale?'<p class="warn">Earlier revision. Run a new review before using this proposal.</p>':""}
      ${error?`<p class="warn">Stopped at ${esc(error.agent)} · ${esc(error.payload.message)}</p>${current && !stale && kind==="idea-drafts"?link("drafts/"+id+"?edit=1","Revise draft","btn"):""}`:""}
      ${critic?`<h3>What to check before running</h3><p>${esc(critic.rationale)}</p>
        <div class="review-checks">${each(Object.entries(critic.gates),([key,ok])=>`<span>${esc(key)} · ${ok?"Check met":"Open"}</span>`)}</div>
        <ul>${each(critic.issues,i=>`<li>${esc(i)}</li>`)}</ul>`:""}
      ${scout?`<details><summary>Discovery & literature analysis · ${scout.papers.length} papers</summary>
        <p>Snapshot ${scout.snapshot} through ${esc(scout.through)} · ${scout.searched.toLocaleString()} abstracts searched. Related titles are ranked by shared terms and research areas.</p>
        ${each(scout.papers,p=>{
          const ex=methods.get(p.paper_id);
          return `<article><small>${p.linked?"Linked paper":"Related title"} · ${esc(p.source)}</small>
            <h4>${out(p.canonical_url,p.title)}</h4>
            ${label("Title match",p.overlap.join(", "))}
            ${label("Method excerpt",ex?.method)}${label("Finding excerpt",ex?.finding)}
            <details><summary>Full abstract</summary><p>${esc(p.abstract)}</p></details></article>`;
        })}</details>`:""}
      ${gap?`<details><summary>Source evidence · ${esc(topics.topics[0].name)}</summary>
        ${scientist?.saved_protocol?"":`<h3>${esc(gap.question)}</h3>`}<p>${esc(gap.uncertainty)}</p>
        ${each(gap.evidence,e=>{
          const p=scout.papers.find(p=>p.paper_id===e.paper_id);
          return `<blockquote>${esc(e.passage)}<br>${out(p.canonical_url,p.title)}</blockquote>`;
        })}</details>`:""}
      ${idea?`<details><summary>Protocol and measures</summary>
        ${label("Starting point",scientist.original)}${each(design,([k,v])=>label(k,v))}
        </details>`:""}`;
  }
  async function load(box,option){
    const button=box.querySelector("button"), status=box.querySelector("[role=status]");
    const project=box.dataset.reviewProject;
    button.disabled=true;
    if(option)status.textContent="Searching abstracts and checking the proposal…";
    try{
      const runs=await workspace.request(option?"run-review":"reviews",option?
        {project,kind:option.dataset.kind,id:option.value,version:Number(option.dataset.version)}:{project});
      if(!box.isConnected)return;
      const select=box.querySelector("select");
      function showReviews(){
        const selected=select.selectedOptions[0];
        const history=runs.filter(r=>r.kind===selected.dataset.kind && r.id===selected.value);
        const latest=history.find(r=>r.version===Number(selected.dataset.version));
        const previous=history.filter(r=>r!==latest);
        const verdict=r=>r.events.some(e=>e.kind==="error")?"Blocked":r.events.some(e=>e.agent==="critic")?"Revise":"Incomplete";
        button.textContent=latest?"Run again":"Run review";
        button.classList.toggle("main",!latest);
        status.textContent=latest?verdict(latest)+" · "+stamp(latest.run.updated_at):"Check evidence, controls and feasibility using local abstracts.";
        box.querySelector(".review-history").innerHTML=(latest?report(latest,true):"")+
          (previous.length?`<details><summary>Earlier reviews (${previous.length})</summary>${each(previous,r=>
            `<details><summary>${esc(stamp(r.run.updated_at))} · ${verdict(r)}</summary>${report(r,false)}</details>`)}</details>`:"");
      }
      select.onchange=showReviews;
      showReviews();
    }catch(error){status.textContent=error.message;}
    finally{button.disabled=false;}
  }
  function start(){
    const box=document.querySelector("[data-review-project]");
    if(!box)return;
    box.querySelector("form").onsubmit=e=>{
      e.preventDefault();
      load(box,box.querySelector("select").selectedOptions[0]);
    };
    box.onclick=e=>{
      const b=e.target.closest("[data-open-pilot]");
      if(!b)return;
      const path="experiments/new?idea="+b.dataset.openPilot;
      window.addEventListener("hashchange",()=>{
        const field=document.querySelector("#experiment-form [name=notes]");
        if(field && location.hash==="#"+path){
          field.form.dataset.reviewRun=b.dataset.run;
          if(b.dataset.protocol)field.value+="\n\nProposed robustness test\n"+b.dataset.protocol;
        }
      },{once:true});
      go(path);
    };
    load(box);
  }
  return {panel,start};
})();
