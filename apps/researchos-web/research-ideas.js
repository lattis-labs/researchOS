"use strict";

// Editorial proposals. The numerical exercise uses the rounded cells of Table 5.
const sdftProposals = [
  {
    key:"blind",title:"Can a checkpoint pass retention checks and still lose an unseen skill?",
    venue:"ICML / ICLR", angle:"Model selection",effort:"Start here",
    gap:"A team can validate only a subset of the skills it needs after an update. Can it predict which checkpoints will damage a capability omitted from validation?",
    prior:"The original paper selects by new-task validation performance. Retention-aware SFT already challenges that comparison. Other studies already measure lost correct answers and worst-benchmark drops. The question here is whether the selection rule transfers to entirely unseen capability families.",
    hypothesis:"A checkpoint that survives repeated removal of visible skills during validation will fail less often on unseen skills than one selected by average retention.",
    protocol:"Pilot on science adaptation with Qwen2.5-7B-Instruct. For SFT and SDFT, test learning rates 5e−6 and 5e−5 at effective batch 32, with three paired seeds. Save checkpoints at half-epoch intervals through epoch two. This is 12 training runs. Score checkpoints once and reuse the score matrix for every selection rule. Expand to a second model family, tool use, multiple batch sizes and iSDFT before drawing general conclusions.",
    test:"Rotate each prior capability out of selection completely, including prompt variants and related benchmarks. Set a common target-task validation floor before inspecting hidden results. Among eligible checkpoints compare target-only, mean retention, worst visible loss and a rule minimizing the largest shortfall from the best visible mean after omitting any one visible family. Report when no checkpoint qualifies. Compare equal search counts and equal GPU-hour budgets separately.",
    measure:"Primary outcome: fraction of held-out families losing over 3 percentage points relative to the base at matched acquisition. Report target test accuracy, the worst drop, 1- and 5-point sensitivity checks, and paired intervals across seeds and families. Count correct-to-wrong and wrong-to-correct changes on matched examples. Treat folds sharing a checkpoint as dependent.",
    stop:"Drop the method claim if the proposed rule ties the simple worst-visible-loss rule, or only wins by learning less. A negative result is worth pursuing if hidden failures replicate independently.",
    artifact:"Release per-example predictions, a checkpoint score matrix, fixed visibility splits and a script that replays each selection rule without retraining.",
    related:[["2611.34579","Tune for Retention","joint selection for gain and retention"],["2510.17776","Mapping Post-Training Forgetting","per-example changes"],["2611.39202","Content-Free Anchors","worst-benchmark losses in multimodal RL"],["2609.24646","iSDFT","stronger self-distillation baseline"]]
  },
  {
    key:"versions",title:"When should a model forget an old tool rule?",
    venue:"NeurIPS / ACL",angle:"Continual tool learning",effort:"Benchmark project",
    gap:"Suppose an old calendar API takes a duration in minutes and a new one takes seconds. A request for two hours requires 120 under one version and 7,200 under the other. What should happen if the version is missing?",
    prior:"Continual-learning benchmarks already study stale facts. LibEvoBench tests version-specific code, and continual tool learning has compared trajectory supervision. A sharper test gives the same request different valid actions depending on which evidence is available.",
    hypothesis:"Training on paired old, new and genuinely ambiguous requests will improve the ability to choose between retaining a legacy rule, applying an update and asking a clarifying question.",
    protocol:"Build deterministic local simulators for calendar, shipping and inventory APIs. Create compatible updates, changed units and removed arguments. Balance old and new versions and randomize version labels. Hold out entire API families and paraphrases. For each intent test old version, new version, missing version and a compatible case where asking is unnecessary.",
    test:"Compare retention-tuned SFT, SDFT, replay and retrieval of current documentation. Add a paired training condition with identical token budgets. Compare against shuffling the pairing and against explicit version tags alone. Include a documented default condition so asking every time cannot win.",
    measure:"Primary outcome: percentage of intent groups where every variant succeeds. Validate the resulting simulator state. Separately report obsolete calls, old-version regressions, correct clarification, needless clarification, and latency.",
    stop:"If documentation retrieval alone solves held-out versions, narrow the claim to when retrieval suffices. Reject a training benefit that vanishes under renamed fields or held-out APIs.",
    artifact:"Release executable version histories, matched requests and a state-based evaluator. Validate a subset against real versioned libraries before claiming practical transfer.",
    related:[["2607.07847","When Does Continual Learning Require Learning?","updating stale facts"],["2606.25402","LibEvoBench","library versions"],["2605.09734","Continual tool use","trajectory supervision"]]
  },
  {
    key:"evidence",title:"Can self-distillation teach a model when to ask for evidence?",
    venue:"ACL / EMNLP",angle:"Evidence and calibration",effort:"Controlled study",
    gap:"The teacher sees information the student may never see. Does distillation teach a transferable rule or an unjustified answer when the deciding fact is hidden?",
    prior:"Prior work changes teacher context, substitutes unrelated solutions and audits how privileged information transfers. Here the intervention changes whether the answer is identifiable from the student input, while keeping the teacher’s evidence correct.",
    hypothesis:"Distilling the decision to answer or ask first will reduce unsupported answers on ambiguous inputs while preserving accuracy when the evidence is visible.",
    protocol:"Generate fresh pairs of fictional store policies with opposite return deadlines. Randomly assign each deadline after generating the question. Supply the teacher with the true policy. Show the student the decisive sentence, an irrelevant sentence or no policy. Balance the hidden answers and ensure the two hidden prompts are byte-identical. Hold out stores, wording and policy templates.",
    test:"Compare SFT, SDFT, the paper’s initial-token masking workaround, and a two-stage target. First train a decision using only evidence visible to the student. Apply answer distillation only when the decisive fact is present. Include a plain supervised answer-or-ask baseline with the same decision labels and a shuffled gate control.",
    measure:"Primary outcome: unsupported answers at matched coverage on answerable examples. Track unnecessary questions, risk versus coverage, accuracy after clarification and whether answers switch when the visible policy changes. Audit leakage if forced-choice accuracy reliably exceeds chance on new balanced hidden pairs.",
    stop:"Do not claim a distillation contribution if supervised gating matches it. Do not count lower error from blanket abstention as progress.",
    artifact:"Release counterfactual pairs, a leakage audit and an evaluator that scores both the clarification and the final answer.",
    related:[["2609.25623","What Should a Self-Teacher See?","context granularity"],["2608.18271","Rethinking Privileged Information","substituted references"],["2611.16064","Auditing self-distillation","transfer bottlenecks"]]
  }
];

const priorSkills=["HellaSwag","HumanEval","IFEval","MMLU","TruthfulQA","WinoGrande"];
const priorBase=[62,65.8,74.3,71.7,47.9,71.1];
const priorAfter=[
  ["Science",[60.9,68.9,66.8,70.7,46.5,73.1]],
  ["Tool use",[61.6,68.3,71.9,71.5,47.3,71.7]],
  ["Medical",[61.4,67.7,72.3,71.5,47.3,71.9]]
];
function retentionDelta(task,hidden){
  const changes=priorAfter[task][1].map((score,i)=>Math.round(10*(score-priorBase[i])));
  const sum=changes.reduce((a,b)=>a+b,0);
  return [(sum-changes[hidden])/50,changes[hidden]/10,sum/60];
}
function retentionExample(hidden) {
  const fmt=n=>(n>0?"+":"")+n.toFixed(2);
  return `<table><thead><tr><th>Training task</th><th>Visible five</th><th>${priorSkills[hidden]}</th><th>All six</th></tr></thead>
    <tbody>${each(priorAfter,([name],i)=>`<tr><th scope="row">${name}</th>${each(retentionDelta(i,hidden),(v,j)=>`<td class="${j===1?"hidden-score":""}">${fmt(v)}</td>`)}</tr>`)}</tbody></table>`;
}
function researchIdeas(id,report){
  return `<h2>Three candidate studies</h2>
    <p>These are proposed experiments. The venue suggestions reflect research fit. Novelty is unverified. The comparison uses selected papers available on 15 December 2026.</p>
    <section class="report-study"><h3>What the average hides</h3>
      <p>After science training, SDFT lost 7.5 points on instruction following. The other five scores gained 0.32 points on average. Change which skill is hidden to see what a researcher could miss.</p>
      <label>Hide from the average <select class="field" id="hidden-skill">${each(priorSkills,(n,i)=>`<option value="${i}" ${i===2?"selected":""}>${n}</option>`)}</select></label>
      <div class="training-grid" aria-live="polite" id="retention-example">${retentionExample(2)}</div>
      <p class="mute">Percentage-point changes from the base model, calculated from rounded scores in ${out(report.pdf+"#page=22","Table 5")}. These are independent single-task results. Hiding a column demonstrates a measurement risk. It does not test a checkpoint selector.</p>
    </section>
    ${each(report.proposals,(idea,i)=>`<details class="report-study gap-study" ${i===0?"open":""}>
      <summary>${i+1}. ${esc(idea.title)}</summary>
      <p class="preview-tags">${idea.angle} · ${idea.venue} · ${idea.effort}</p>
      <p>${esc(idea.gap)}</p>
      ${proposalDiagram(idea.key)}
      ${each([["Closest work",idea.prior],["Hypothesis",idea.hypothesis],["Pilot",idea.protocol],["Controls",idea.test],["Evaluation",idea.measure],["When to stop",idea.stop],["Deliverable",idea.artifact]],([label,v])=>`<p><b>${label}</b> · ${esc(v)}</p>`)}
      <div class="gap-prior"><b>Related studies</b>${each(idea.related,([key,label,note])=>`<div>${out("https://arxiv.org/abs/"+key,label)} · ${esc(note)}</div>`)}</div>
      ${link("experiments/new?paper="+id+"&proposal="+idea.key,"Draft this study","btn main")}
    </details>`) }`;
}
document.addEventListener("change",e=>{
  if(e.target.id==="hidden-skill") $("#retention-example").innerHTML=retentionExample(Number(e.target.value));
});

const proposalMethods={
  blind:{
    name:"Checkpoint selection with a hidden capability",
    concept:"A checkpoint is a saved version of a model. Pick a version without seeing one entire skill, then reveal that skill to check whether your selection was reliable.",
    steps:[
      ["Hold out","layers","Hide one skill completely","For example, seal off all instruction-following tests. Train SFT and SDFT on science and save versions throughout training. Keep the same minimum science score for every selection rule."],
      ["Select","bars:58,88,65","Test the choice on smaller panels","From the five visible skills, temporarily omit one at a time. For each panel, compare every eligible checkpoint’s mean score with the best mean on that panel. Choose the checkpoint whose largest shortfall across panels is smallest."],
      ["Reveal","check","Check the hidden score once","Unseal instruction following after selection. Compare its score with the starting model and with simpler selectors. Repeat with each skill hidden in turn. Check whether the proposed rule avoids more losses at equal science accuracy."]
    ]},
  versions:{
    name:"Paired training across tool versions",
    concept:"Use the same request with different tool instructions. The model must learn when to use an older rule, apply an update or ask which version is active.",
    steps:[
      ["Pair","pages","Keep the request fixed","Give the same two-hour appointment to two tool versions. One expects minutes and one expects seconds. Include examples with the version hidden."],
      ["Decide","network","Use the available evidence","Train on matched requests where 120, 7,200 or a clarification question is appropriate. Include cases where both versions agree, so asking every time is a mistake."],
      ["Verify","check","Test the actual outcome","Run the predicted calls in a local simulator for unseen tools. Check that the appointment lasts two hours. Score a group as correct only when the model handles all variants correctly."]
    ]},
  evidence:{
    name:"Distillation conditioned on visible evidence",
    concept:"A teacher can know a fact the student cannot infer. Teach the student to decide whether the prompt contains enough evidence before it learns to predict the answer.",
    steps:[
      ["Vary facts","pages","Build opposite answers","Create two stores with different return deadlines. Show the teacher the true policy. Give the student either the decisive sentence or the same ambiguous question in both cases."],
      ["Gate","network","Choose whether to answer","Train an answer-or-ask decision from the student’s visible evidence. When the decisive sentence is missing, teach a request for the policy. Apply the teacher’s answer loss only when the fact is visible."],
      ["Retest","loop","Change the policy and check again","Swap the deadline and verify that answers change with it. On ambiguous prompts, measure unsupported guesses and needless questions against a supervised baseline answering the same fraction of requests."]
    ]}
};
function proposalDiagram(key) {
  const method=proposalMethods[key];
  return `<section class="proposal-method"><p class="preview-tags">Proposed method</p><h3>${esc(method.name)}</h3>
    <p>${esc(method.concept)}</p>${conceptDiagram(key,method.steps,"Study design")}</section>`;
}
