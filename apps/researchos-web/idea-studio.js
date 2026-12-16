"use strict";

// Only the local evidence export supplies author statements. The study designs
// below are proposed interventions, independent of the papers' reported results.
const ideaStudio = (() => {
  const sources = new Map((window.RS.ideaEvidence || []).map(p=>[p.id,p]));
  const profiles = {
    agents:["Workflow automation","tool workflows","API schema changes","successful workflows","correct tool arguments","workflow family","a sandbox with versioned tool schemas","schema validation and a single repair attempt"],
    architecture:["Model serving","inference requests","shifts in sequence length","correct responses within the latency target","short-input accuracy","request family","a replay of short and long request traces","a second inference path for difficult requests"],
    "continual-learning":["Model updates","release checkpoints","a change in task mix","previously correct cases retained","accuracy on new cases","task family","a chronological sequence of labeled tasks","selective replay of previously correct cases"],
    distillation:["On-device models","student predictions","a shift toward rare examples","correct student predictions","common-case accuracy","input template","paired teacher and student outputs on a held-out task suite","additional teacher supervision on uncertain examples"],
    efficiency:["Inference infrastructure","serving requests","bursts of long inputs","correct requests meeting the latency target","overall task accuracy","request trace","a fixed replay of request lengths and arrival times","a higher-compute inference configuration"],
    evaluation:["Model release checks","release evaluations","a change in response style","correctly identified regressions","specificity on unchanged cases","test suite","paired model outputs with blinded human labels","a second independent assessment"],
    personalization:["Personalized assistants","user sessions","a change in user preferences","current preferences satisfied","unchanged preferences respected","user","synthetic preference histories with dated updates","a clarification request before acting"],
    "post-training":["Feedback pipelines","training examples","conflicting feedback from reviewers","held-out human preferences matched","accuracy on consensus examples","reviewer group","preference pairs with independent repeat labels","additional adjudication of disputed labels"],
    reasoning:["Decision support","reasoning cases","a change in problem composition","correct final answers","accuracy on routine problems","problem template","held-out problem families with executable answer checks","an independent verification pass"],
    retrieval:["Enterprise search","knowledge queries","a document revision","answers supported by the correct source version","accuracy on unchanged documents","document family","a versioned document collection with answer and source labels","a second retrieval pass with source verification"]
  };
  const venues={
    ICML:["https://icml.cc/Conferences/2027/CallForPapers","Lead with the allocation algorithm and show transfer across models and workloads."],
    ACL:["https://2027.aclweb.org/calls/main/","Lead with the language behavior and validate the evaluation against human judgments."],
    NeurIPS:["https://neurips.cc/Conferences/2026/CallForEvaluationsDatasets","Aim for an evaluation contribution with a reusable benchmark, leakage tests and multiple model families."],
    EMNLP:["https://2026.emnlp.org/calls/industry_track/","An industry submission needs operational measurements and documented deployment constraints."],
  };
  const validArea=id=>Object.hasOwn(profiles,id);
  function eligible(area,sub,rules=subtopicRules){
    if(!validArea(area))return [];
    const filters=rules[area]||{};
    if(sub && sub!=="General & other"&&!Object.hasOwn(filters,sub))return [];
    return [...sources.values()].filter(p=>{
      if(!p.topics.includes(area))return false;
      if(!sub)return true;
      if(sub==="General & other")return !Object.values(filters).some(re=>re.test(p.title));
      return filters[sub].test(p.title);
    }).sort((a,b)=>Number(a.tied)-Number(b.tied)||Number(!!b.prior)-Number(!!a.prior)||
      Number(a.field==="problem")-Number(b.field==="problem")||a.title.localeCompare(b.title));
  }
  const path=(area,sub="",extra={})=>"inventory?"+new URLSearchParams({area,...(sub?{subtopic:sub}:{}),...extra});
  // Use the excerpt to set the experimental variable. Keep the fallback
  // explicit when the automated extraction did not identify a specific factor.
  const factors=[
    [/off-reference|multi.turn|dialogue|conversation|error propagation|compounding/i,"earlier interaction errors","Replay each session with a clean history and with one plausible wrong turn. Hold the final request fixed and measure recovery by turn."],
    [/tokenizer|vocabular/i,"a tokenizer change","Render identical text under two tokenizers. Match training bytes, log token expansion and evaluate rare terms separately."],
    [/multilingual|cross.lingual|different languages|other languages/i,"a language change","Pair equivalent requests in two languages. Keep entities fixed, use bilingual adjudication and hold out one language during calibration."],
    [/vision|multimodal|multi.modal|video|visual/i,"a change in visual evidence","Pair inputs with intact and partially missing visual evidence. Keep captions fixed and check whether text alone reveals the answer."],
    [/other speculative|drafter|draft model/i,"a different draft model","Swap the drafter while fixing the verifier, acceptance rule and token budget. Record end-to-end time alongside acceptance length."],
    [/temporal|stale|outdated|conflicting updates|knowledge conflict/i,"an update that contradicts older evidence","Create matched old and revised facts with effective dates. Score current and historical requests independently, holding the number of distractors fixed."],
    [/longer|long.context|context length|long document/i,"longer inputs","Move the same evidence across three input lengths and positions. Keep the answer fixed and count truncation separately."],
    [/parameter|model sizes?|scalability|larger models?|architectures?/i,"a change of model scale","Compare two sizes in one model family on identical examples and verify the trend on a held-out architecture. Report the resource cost of each run."],
    [/noise|noisy|ambiguous|uncertainty|unreliable/i,"noisier supervision","Create matched clean and noisy inputs using a documented corruption rate. Reserve a different noise process for evaluation."],
    [/real.world|realistic|synthetic|deployment|production/i,"a shift from simulated to real requests","Match simulated requests to de-identified, authorized production examples by difficulty. Split by customer and time before tuning."],
    [/latency|overhead|computational|resource|memory footprint/i,"a tighter resource limit","Run fixed workloads at three resource caps. Measure tail latency and peak memory, and count failed requests in the denominator."],
    [/forgetting|task sequences|continual learning/i,"a change in task order","Permute task order with equal data exposure. Track cases solved before the update, separating later failures from cases never learned."]
  ];
  function design(area,sub,p,mode){
    const [industry,unit,defaultShift,metric,guard,split,data,intervention]=profiles[area];
    const topic=sub==="General & other"?topics[area].name:sub;
    const factor=factors.find(([pattern])=>pattern.test(p.gap));
    const shift=factor?.[1]||defaultShift;
    const control=factor?.[2]||"First check whether the proposed deployment condition reproduces the issue in the source. Stop if the task or outcome is incompatible.";
    const prior=p.prior?" Prior work to compare — "+p.prior.title+". "+p.prior.note+" "+p.prior.url:"";
    const name=p.title.split(/[:：]/)[0];
    const baseline=name.length<=36 ? name : "the method in “"+name.slice(0,48).trim()+"…”";
    const methods={
      budget:{
        title:"Where should the next unit of compute go?",
        question:`Under ${shift}, at equal total cost, does allocating extra effort to high-risk ${unit} improve the rate of ${metric}?`,
        hypothesis:`Start with ${baseline}. Estimate error risk from disagreement between two low-cost runs. Reserve ${intervention} for the highest-risk 15%. Count the screening cost against the total budget.`,
        comparison:"Compare uniform allocation, random selection and the proposed risk ranking. Sweep the intervention share over 5%, 15% and 30% on development data. Include a no-intervention reference.",
        risk:"The second run alone may explain the gain. Give the random control the same screening passes. Report wall time and total compute, including retries.",
        venue:"ICML",alt:"EMNLP"
      },
      drift:{
        title:"Which failures appear after a deployment change?",
        question:`Can a small paired evaluation detect degradation after ${shift} before average performance on ${unit} drops?`,
        hypothesis:`Evaluate ${baseline} on matched before-and-after inputs. Select monitoring examples by sensitivity to the change, using only development data. Compare the resulting alert to the full held-out evaluation.`,
        comparison:"Use a fixed panel of 30 cases per release. Compare against a random panel and one stratified by difficulty. Simulate 20 releases with clean controls and three shift intensities. Freeze alert thresholds before testing.",
        metric:"Regressing releases detected at a fixed false-alarm ceiling",guard:"Clean releases correctly passed",
        risk:"A panel can memorize the simulated change. Hold out one shift mechanism and score its alerts separately. Reject the detector if false alarms exceed 5%.",
        venue:"NeurIPS",alt:"ACL"
      },
      transfer:{
        title:"Can a small calibration set protect a new customer?",
        question:`After ${shift}, can a threshold learned from 20 labeled cases improve ${metric} for a previously unseen customer?`,
        hypothesis:`Keep ${baseline} fixed. Fit a customer-specific threshold on disagreement across repeated runs. Use it to trigger ${intervention} within a fixed quota. Shrink thresholds toward a global estimate when labels are scarce.`,
        comparison:"Compare a global threshold, a separate unpooled threshold and the proposed pooled estimate. Test 5, 10 and 20 labels per customer. Keep the extra-action quota and label cost identical across controls.",
        risk:"Customer identity may proxy difficulty. Match the evaluation sets on initial error rate, withhold complete customers and report the worst group separately.",
        venue:["architecture","efficiency","distillation"].includes(area)?"ICML":"ACL",alt:"EMNLP"
      }
    };
    if(!Object.hasOwn(methods,mode))return null;
    const plan=methods[mode];
    const primary=plan.metric||metric,protectedRate=plan.guard||guard;
    return {...plan,area,sub,mode,industry,keys:[p.id],title:topic+" · "+(name.length<=36?name+" · ":"")+plan.title,
      metric:primary,guard:protectedRate,
      gap:`Investigate whether the following ${p.field} matters for ${industry.toLowerCase()} under ${shift}. Source PDF page ${p.gapPage} — ${p.gap}${prior}`,
      test:`Reproduce the method from “${p.title}” (PDF p. ${p.page}) on development data before modifying it. Build ${data}. Split by ${split} before creating variants. Begin with 300 held-out cases, three seeds and one small model. ${control} ${plan.comparison} Report paired gains and 95% bootstrap intervals over independent groups. Stop if the strongest matched control ties or beats the proposal, or if ${protectedRate} falls.`,
      contribution:`${venues[plan.venue][1]} Alternative venue — ${plan.alt}. ${venues[plan.alt][1]}`
    };
  }
  const modes=["budget","drift","transfer"];
  function fromQuery(q){
    const area=q.get("area"),sub=q.get("subtopic"),mode=q.get("study");
    if(!sub||!modes.includes(mode))return null;
    const p=eligible(area,sub).find(x=>x.id===q.get("anchor"));
    return p?design(area,sub,p,mode):null;
  }
  function sourceCard(p){
    const pdf=(n,label)=>out(p.pdf+"#page="+n,label+" · p. "+n);
    return `<article class="idea-source"><small>${esc(p.venue)} · ${p.tied?"Tied evidence selection — check context":"Candidate excerpts"}</small>
      <h3>${out(p.url,p.title)}</h3>${pdf(p.page,"Method")}<blockquote>${esc(p.idea)}</blockquote>
      ${pdf(p.gapPage,p.field)}<blockquote>${esc(p.gap)}</blockquote>
      ${p.prior?`<p>Prior work · ${out(p.prior.url,p.prior.title)}</p><p>${esc(p.prior.note)}</p>`:""}</article>`;
  }
  function detail(d){
    const p=sources.get(d.keys[0]);
    const params={area:d.area,subtopic:d.sub,anchor:p.id,study:d.mode};
    const back=path(d.area,d.sub,{anchor:p.id,generate:"1"});
    return '<div class="flow idea-page">'+link(back,"← Generated ideas","back")+
      head(d.title,d.industry+" · Proposed experiment · Novelty unverified",link("drafts/new?"+new URLSearchParams(params),"Use as draft","btn main"))+
      section("Research question",`<p class="big">${esc(d.question)}</p>`)+section("Evidence from the paper",sourceCard(p))+
      section("Proposed intervention",`<p>${esc(d.hypothesis)}</p>`)+
      section("Pilot and rejection criteria",`<p>${esc(d.test)}</p><p>${esc(d.risk)}</p>`)+
      section("Success measures",proposals.objective(d))+
      section("Where to submit",each([d.venue,d.alt],v=>`<p>${out(venues[v][0],v+" · scope reference")} — ${esc(venues[v][1])}</p>`)+
      '<p class="caveat">Check the current call before submission. These are fit suggestions, not acceptance estimates.</p>')+
      section("Prior work check",`<p>Check whether the same intervention, constraint and outcome were already tested. Review the full source before relying on inferred gaps.</p>`+
        out("https://scholar.google.com/scholar?hl=en&q="+encodeURIComponent(d.sub+" "+d.industry+" "+d.mode),"Search related work"))+"</div>";
  }
  function panel(area){
    const q=route().query, sub=q.get("subtopic")||"";
    const all=validArea(area)?[...Object.keys(subtopicRules[area]||{}),"General & other"]:[];
    const options=all.map(label=>[label,eligible(area,label).length]).filter(([,n])=>n).sort((a,b)=>b[1]-a[1]);
    const list=sub?eligible(area,sub):[];
    const p=q.has("anchor")?list.find(x=>x.id===q.get("anchor")):list[0];
    const generated=!!(p&&q.get("generate")==="1"&&q.get("anchor")===p.id);
    const stage=generated?2:p?1:0;
    const progress=`<ol class="idea-progress">${each(["Choose a topic","Review the paper","Compare ideas"],(name,i)=>
      `<li ${stage===i?'aria-current="step"':""}><span>${i+1}</span>${name}</li>`)}</ol>`;
    if(generated){
      const params={area,subtopic:sub,anchor:p.id};
      return progress+`<div class="selected-source"><small>${esc(topics[area].name)} · ${esc(sub)}</small>
        <h3>${esc(p.title)}</h3>${link(path(area,sub,{anchor:p.id}),"Change paper or topic")}</div>
        <p class="mute">These proposals use local templates. Check the source and prior work before claiming novelty.</p>`+
        each(modes,(mode,i)=>{
          const d=design(area,sub,p,mode),url=path(area,sub,{anchor:p.id,study:mode});
          return `<article class="flow-item brief-row"><h2>${link(url,["Allocate a limited budget","Detect changes in performance","Adapt to a new customer"][i],"flow-title")}</h2>
            <p>${esc(d.question)}</p>
            <div class="actions">${link(url,"Review idea →","btn")}${link("drafts/new?"+new URLSearchParams({...params,study:mode}),"Use as draft")}</div></article>`;
        });
    }
    const controls=`<section class="studio"><div class="studio-controls"><label>Research area<select class="field" id="studio-area">
      <option value="">Choose an area</option>${each(R.topics,t=>`<option value="${esc(t.id)}" ${area===t.id?"selected":""}>${esc(t.name)}</option>`)}</select></label>
      <label>Subtopic<select class="field" id="studio-sub" ${options.length?"":"disabled"}><option value="">${area?"Choose a subtopic":"Choose an area first"}</option>
      ${each(options,([label,n])=>`<option value="${esc(label)}" ${sub===label?"selected":""}>${esc(label)} (${n})</option>`)}</select></label></div>
      <small>Each subtopic shows how many papers have both a method and a research question or limitation.</small></section>`;
    if(!area || !sub)return progress+controls;
    if(!p)return progress+controls+empty("No matching source is available. Choose another subtopic.",link(path(area,"",{view:"generate"}),"Reset topic"));
    return progress+controls+`<label>Source paper<select id="studio-source" class="field">${each(list,x=>`<option value="${esc(x.id)}" ${x.id===p.id?"selected":""}>${esc(x.title)}</option>`)}</select></label>
      <div class="selected-source"><h3>${esc(p.title)}</h3>
      <p>Check that the method and the open question fit your topic. The next step uses three local templates.</p>
      <details><summary>Read the source excerpts</summary>${sourceCard(p)}</details>
      ${link(path(area,sub,{anchor:p.id,generate:"1"}),"Generate 3 ideas →","btn main")}</div>`;
  }
  document.addEventListener("change",e=>{
    const field=e.target.id;
    if(!["studio-area","studio-sub","studio-source"].includes(field))return;
    const q=route().query,area=q.get("area");
    if(field==="studio-area")return go(path(e.target.value,"",{view:"generate"}));
    go(field==="studio-sub"?path(area,e.target.value,{view:"generate"}):path(area,q.get("subtopic"),{anchor:e.target.value,view:"generate"}));
  });

  return {panel,fromQuery,detail,sources,eligible,design,modes};
})();
