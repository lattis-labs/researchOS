"use strict";

// Read-only literature records, keyed by the published catalog ID.
// Page numbers refer to the pinned author manuscript, including its appendix.
const reportedExperiments = {
  "oa-W7125915072": {
    pdf:"https://arxiv.org/pdf/2601.19897v2",
    proposals:sdftProposals,
    diagram:sdftDiagram,
    method:"With supervised fine-tuning (SFT), the model practices copying an expert answer. With self-distillation fine-tuning (SDFT), the student writes its own response. A teacher based on the same model also sees the demonstration. At each step, the student learns to bring its next-token probabilities closer to the teacher’s.",
    setup:"The main model was Qwen2.5-7B-Instruct. The authors updated all weights using Hugging Face TRL on one NVIDIA H200 per experiment. They used one student response per prompt, an averaged teacher and a token-level reverse KL loss. They generally ran three seeds and selected settings on validation data.",
    cost:"The authors estimate about 2.5× the floating-point operations and 4× the elapsed training time of SFT. These are measurements for their setup.",
    gaps:[
      {key:"order",title:"Does task order change what the model forgets?",
        limitation:"The authors acknowledge residual forgetting. In the separate science run, the prior-task average fell from 65.5% to 64.5%, while instruction following fell from 74.3% to 66.8%. An average can hide a large loss on one skill.",
        evidence:[[11,"§5"],[22,"Table 5"],[5,"Figure 3"]],
        gap:"Figure 3 shows tool use → science → medicine. Would a skill still be retained if it came first instead of last?",
        protocol:"Start with the reported order and its reverse. Train SFT and SDFT from the same Qwen2.5-7B-Instruct checkpoint with matched examples and three seeds. Evaluate every skill after each stage. If feasible, cover all six orders and include a trust-region baseline.",
        measure:"For each skill, subtract its final accuracy from its best accuracy since learning it. Report the worst drop and the mean drop in percentage points, plus accuracy when each skill is first learned. Check whether SDFT’s advantage reverses in any order.",
        related:[["2612.08430","TRSD","limits large teacher updates"],["2609.24646","iSDFT","controls how much guidance the student receives"]]},
      {key:"budget",title:"How much self-distillation fits a fixed training budget?",
        limitation:"The authors report roughly 2.5 times the computation and four times the training duration of SFT in their setup.",
        evidence:[[10,"§5 · Cost"]],
        gap:"Can a small fraction of self-distilled examples preserve most of the retention benefit under a fixed time limit?",
        protocol:"Train on ToolAlpaca with SFT, full SDFT and a hybrid that randomly assigns 25% of examples to SDFT. Use identical hardware, an equal GPU-hour cap and the same validation schedule. Repeat with equal example counts to separate data exposure from cost.",
        measure:"Plot tool accuracy and the six prior benchmark scores against GPU-hours. A cheaper run only helps if it reaches comparable tool accuracy and retains earlier skills.",
        related:[["2605.29495","On-Policy Replay","reuses filtered responses to earlier prompts"],["2610.05872","Off-policy merging","offers another continual-learning baseline"]]},
      {key:"artifacts",title:"Can the model stop referring to evidence it never saw?",
        limitation:"Students sometimes echo a teacher’s references to a passage absent from the student prompt. The authors reduced these errors by ignoring the first few tokens in the loss.",
        evidence:[[10,"§5 · Learned artifacts"]],
        gap:"Does that workaround remove unsupported references later in an answer or just change the opening words?",
        protocol:"Compare unmasked SDFT, prefix masking and a teacher prompt that asks for a standalone answer. Test paired questions with and without a source passage. Have blinded reviewers mark unsupported references anywhere in each response.",
        measure:"Count unsupported references per 100 answers, split by opening versus later sentences. Check factual accuracy and valid references when the passage is present.",
        related:[["2605.29495","On-Policy Replay","discusses transfer of teacher style"]]},
      {key:"scale",title:"Which examples actually help a 3B model?",
        limitation:"On science questions the 3B variant trailed SFT, while the 7B and 14B variants benefited. The authors also report difficulty teaching a substantially different response style.",
        evidence:[[9,"Figure 5"],[11,"§5 · Model capability"]],
        gap:"Can a small model benefit when its teacher only supplies guidance for examples it can solve reliably?",
        protocol:"On SciKnowEval Chemistry L3 compare SFT, SDFT and a hybrid at 3B. Route training examples to SDFT only when the teacher gives the correct choice under two paraphrases. Use SFT for the remainder. Compare with random routing at the same rate.",
        measure:"Track held-out accuracy, prior-task retention, routing rate and total GPU time including selection. A gain over random routing would support using teacher reliability.",
        related:[["2610.13113","SynthSelf","already studies small-model adaptation with synthetic supervision"]]},
      {key:"noise",title:"How sensitive is SDFT to incorrect demonstrations?",
        limitation:"The study focuses on expert examples. The authors propose testing less reliable demonstrations in future work.",
        evidence:[[11,"§5 · Future work"]],
        gap:"When incorrect examples enter the training set, does the student learn their mistakes or resist them?",
        protocol:"Use clean held-out ToolAlpaca calls. Corrupt one argument in 0%, 10% or 25% of training demonstrations. Use identical corruptions for SFT, SDFT and a version that excludes calls failing schema validation. Add a control that removes the same number at random.",
        measure:"Compare exact tool-call accuracy, invalid argument rates and prior-task scores at each noise level. Separate valid but incorrect values from malformed calls.",
        related:[["2612.08430","TRSD","studies teacher divergence, a different issue from incorrect labels"]]}
    ],

    studies:[
      {title:"Can one model learn three skills in sequence?",ref:"§4.3 · Figure 3",page:5,
        steps:["Tool use","Science Q&A","Medical Q&A"],
        how:"Train a single model through three successive stages. After each switch, test earlier skills again. Compare the SFT and SDFT training curves to see whether a gain on the new skill comes at the expense of an earlier one.",
        result:"The SDFT model kept more of its earlier gains as it moved to the next task. SFT lost much of its earlier performance after switching tasks. Figure 3 plots the trajectories for this order. It does not establish that every ordering will behave the same way."},
      {title:"What happens to existing skills after one new task?",ref:"§4.3 · Table 5",page:22,
        how:"Start from the same checkpoint separately for each task. Score chemistry by answer choice, tool use by matching the tool call, and medical answers with an automated judge. Retest HellaSwag, HumanEval, IFEval, MMLU, TruthfulQA and WinoGrande and average those six scores.",
        result:"SDFT scored highest on each new task among the methods tested. Its six-benchmark average stayed within one percentage point of the base model. Individual benchmarks still declined in some cases.",
        metrics:["Method","New task","Prior average"],
        tasks:[
          ["Science · SciKnowEval Chemistry L3",[[32.1,65.5],[66.2,53.4],[66.0,60.2],[54.8,60.2],[70.2,64.5]]],
          ["Tool use · ToolAlpaca",[[42.9,65.5],[63.2,56.0],[63.1,63.7],[64.2,60.8],[70.6,65.4]]],
          ["Medical · HuatuoGPT-o1",[[30.1,65.5],[35.5,60.2],[35.6,62.6],[36.2,64.0],[40.2,65.4]]]
        ]},
      {title:"Can the model use newly learned facts in different questions?",ref:"§4.2 · Table 1",page:7,
        how:"Use about 200,000 tokens of Wikipedia text about 2025 natural disasters after the model’s cutoff. Train on text or derived question–answer pairs, then ask direct and indirect questions. Strict scoring requires every detail to be correct. The oracle retrieval baseline sees the relevant source at test time.",
        metrics:["Method","Strict","Lenient","Indirect"],
        rows:[["Base","0%","0%","0%"],["Oracle retrieval","91%","100%","100%"],["Continued pretraining","9%","37%","7%"],["SFT","80%","95%","80%"],["SDFT","89%","100%","98%"]],
        result:"On indirect questions, SDFT reached 98% versus 80% for SFT. This comparison tests transfer within the authors’ constructed corpus."},
      {title:"Can a reasoning model learn from final answers alone?",ref:"§4.5 · Table 2",page:9,
        how:"Use Olmo-3-7B-Think on medical questions. Supply final answers without worked reasoning. Measure accuracy and average generated response length.",
        metrics:["Method","Accuracy","Mean tokens"],rows:[["Base","31.2%","4,612"],["SFT","23.5%","3,273"],["SDFT","43.7%","4,180"]],
        result:"SDFT improved accuracy over the base model by 12.5 percentage points. SFT reduced it by 7.7 points. Response length alone cannot establish reasoning quality."},
      {title:"Does model size change the advantage?",ref:"§4.4 · Figure 5, left",page:9,
        how:"Repeat the science task with 3B, 7B and 14B models from the Qwen2.5 family. Compare each model to SFT at the same size.",
        result:"SDFT trailed SFT at 3B, led by four percentage points at 7B and led by seven points at 14B. The authors attribute this trend to stronger learning from examples in the prompt."},
      {title:"Do gains persist with several attempts?",ref:"§4.2 · Figure 5, right",page:9,
        how:"Sample up to 128 responses per problem at temperature 1 and top-p 0.95. Measure pass@k, the chance of getting at least one correct answer across k attempts.",
        result:"SDFT stayed ahead of the base and SFT models across the tested sample counts. Its advantage extended beyond the first answer."},
      {title:"Does the teacher give useful guidance?",ref:"§3.2 · Figure 2",page:2,
        how:"Give the teacher the corresponding ToolAlpaca demonstration. Check task success, inspect 50 traces and measure how far the predicted distribution moves from the original model.",
        result:"The teacher succeeded on all tested prompts with the demonstration available. Its KL divergence from the base was 0.68 nats versus 1.26 for SFT. This is a teacher check, separate from held-out student accuracy."},
      {title:"Does it matter who generates the training response?",ref:"§4.6 · Figure 6",page:10,
        how:"Keep the teacher fixed across the ToolAlpaca comparison. Compare imitation of teacher samples, offline distillation and learning on responses generated by the current student.",
        result:"Both offline alternatives fell short of SDFT. Teacher quality alone did not account for the gain in this comparison."},
      {title:"Which loss estimate and how many samples?",ref:"Appendix A.1",page:16,
        how:"Compare a sampled token estimate, a full per-token calculation and a Rao–Blackwellized estimate of the KL gradient. Also vary the number of student responses per prompt.",
        result:"The full per-token calculation gave the most stable training in these tests. More responses increased cost with little benefit, so the authors used one."},
      {title:"What information should the teacher see?",ref:"Appendix A.2 · Figure 7",page:17,
        how:"Repeat the factual learning task with the same student training procedure. Give the teacher the article alone, the answer alone or both together.",
        result:"Article and answer together reached 89% strict accuracy. The article alone reached 75%. The answer alone scored lower still."},
      {title:"How should the teacher change during training?",ref:"Appendix A.3 · Figure 8",page:18,
        how:"Compare a frozen copy of the starting model, the current student and a teacher whose weights follow an exponential moving average of the student.",
        result:"The frozen teacher lagged behind. Using the current student directly was unstable. Averaging the updates let the teacher adapt while smoothing rapid changes."}
    ]
  }
};
function reportedTag(id) {
  const report=reportedExperiments[id];
  if (!report) return "";
  const path="experiments/reported?paper="+id;
  return link(path,report.studies.length+" reported experiments","paper-area")+
    (report.gaps ? link(path+"&view=gaps",report.gaps.length+" research gaps","paper-area") : "");
}
function studyScores(study,index=0) {
  const rows=study.tasks ? study.tasks[index][1].map((values,i)=>[
    ["Base","SFT","SFT + Re-invoke","DFT","SDFT"][i],...values.map(n=>n.toFixed(1)+"%")
  ]) : study.rows;
  return `<table><thead><tr>${each(study.metrics,name=>`<th scope="col">${esc(name)}</th>`)}</tr></thead>
    <tbody>${each(rows,([label,...values])=>`<tr class="${label==="SDFT"?"sdft":""}"><th scope="row">${esc(label)}</th>${each(values,v=>`<td>${esc(v)}</td>`)}</tr>`)}</tbody></table>`;
}
function reportedPage(id) {
  const report=reportedExperiments[id], paper=papers[id];
  if(!report?.studies || !paper) return notFound();
  const proposals=report.proposals && route().query.get("view")==="ideas";
  const training=route().query.get("view")==="training";
  const gaps=report.gaps && route().query.get("view")==="gaps";
  const path="experiments/reported?paper="+id;
  const cite=(page,label)=>out(report.pdf+"#page="+page,label);
  return `<div class="experiment-page report-page">
    ${link("experiments","← All experiments","back")}
    <p class="preview-tags">Research paper · ICML 2026</p>
    <h1>${esc(paper.title)}</h1>
    <p class="mute">${esc(paper.authors)}</p>
    <div class="actions">${link("papers/"+id,"Linked paper","btn")}${out(paper.url,"Proceedings","btn")}${out(report.pdf,"Author PDF · v2","btn")}${link("experiments/new?paper="+id,"+ Plan a replication","btn main")}</div>
    ${report.gaps?`<nav class="area-tabs" aria-label="Paper analysis">
      <a href="#${path}" ${gaps||training||proposals?"":'aria-current="page"'}>Experiments</a>
      <a href="#${path}&amp;view=training" ${training?'aria-current="page"':""}>Training &amp; logs</a>
      <a href="#${path}&amp;view=gaps" ${gaps?'aria-current="page"':""}>Limitations &amp; gaps</a>
      ${report.proposals?`<a href="#${path}&amp;view=ideas" ${proposals?'aria-current="page"':""}>Research ideas</a>`:""}
    </nav>`:""}
    ${proposals ? researchIdeas(id,report) : training ? trainingDetails(report,cite) : gaps ? gapStudies(id,report,cite) : `
    <h2>How the method works</h2><p>${esc(report.method)}</p>
    ${report.diagram?.(cite) || ""}
    <details class="report-setup"><summary>Training setup and compute cost</summary>
      <p>${esc(report.setup)}</p><p>${esc(report.cost)}</p>
      ${cite(18,"Training details")} · ${cite(21,"Hyperparameters")} · ${cite(10,"Limitations")}</details>
    <h2>${report.studies.length} reported experiments</h2>
    <p class="mute">These results come from the paper. ResearchOS has not reproduced them.</p>
    ${each(report.studies,(study,i)=>`<details class="report-study" ${i<2?"open":""}>
      <summary>${i+1}. ${esc(study.title)}</summary>
      ${study.steps?`<div class="study-order">${study.steps.map(s=>`<span>${esc(s)}</span>`).join(" → ")}</div>`:""}
      <p><b>Procedure</b> · ${esc(study.how)}</p>
      ${study.tasks?`<select class="field" aria-label="Compare tasks" data-study="${i}">${each(study.tasks,([name],j)=>`<option value="${j}">${esc(name)}</option>`)}</select>`:""}
      ${study.metrics?`<div class="study-scores" aria-live="polite">${studyScores(study)}</div>`:""}
      <p><b>Finding</b> · ${esc(study.result)}</p>
      ${cite(study.page,study.ref)}
    </details>`)}`}
  </div>`;
}
document.addEventListener("change",e=>{
  if(!e.target.matches("[data-study]")) return;
  const study=reportedExperiments[route().query.get("paper")].studies[e.target.dataset.study];
  e.target.nextElementSibling.innerHTML=studyScores(study,Number(e.target.value));
});

function gapDraft(gap) {
  return [gap.gap,gap.hypothesis,"Proposed experiment",gap.protocol,gap.test,"Measures",gap.measure,gap.stop,gap.artifact,"Related studies",
    ...gap.related.map(([key,label])=>label+" · https://arxiv.org/abs/"+key),"Novelty unverified."].filter(Boolean).join("\n\n");
}
function gapStudies(id,report,cite) {
  return `<h2>Limitations and research gaps</h2>
    <p class="mute">Each limitation comes from the paper. The questions and protocols below are proposals. Related preprints are starting points for a novelty check.</p>
    ${report.proposals?link("experiments/reported?paper="+id+"&view=ideas","Compare three candidate studies →"):""}
    ${each(report.gaps,(gap,i)=>`<details class="report-study gap-study" ${i===0?"open":""}>
      <summary>${esc(gap.title)}</summary>
      ${i===0?'<p class="preview-tags">Replication check · Tests the original task sequence</p>':""}
      <p><b>Reported limitation</b> · ${esc(gap.limitation)}</p>
      <div class="actions">${each(gap.evidence,([page,label])=>cite(page,label))}</div>
      <p><b>Research gap</b> · ${esc(gap.gap)}</p>
      <p><b>Proposed experiment</b> · ${esc(gap.protocol)}</p>
      <p><b>What to measure</b> · ${esc(gap.measure)}</p>
      <div class="gap-prior"><b>Related preprints</b>${each(gap.related,([key,label,note])=>`<div>${out("https://arxiv.org/abs/"+key,label)} · ${esc(note)}</div>`)}</div>
      ${link("experiments/new?paper="+id+"&gap="+gap.key,"Plan this experiment","btn main")}
    </details>`) }`;
}

function trainingDetails(report,cite) {
  const repo="https://github.com/idanshen/Self-Distillation";
  const grid=(cols,rows)=>`<div class="training-grid" tabindex="0"><table><thead><tr>${each(cols,c=>`<th scope="col">${esc(c)}</th>`)}</tr></thead>
    <tbody>${each(rows,([name,...vals])=>`<tr><th scope="row">${esc(name)}</th>${each(vals,v=>`<td>${esc(v)}</td>`)}</tr>`)}</tbody></table></div>`;
  return `<h2>Training and evaluation</h2>
    <p>${esc(report.setup)}</p>
    <div class="actions">${cite(18,"Appendix B")}${out(repo,"Authors’ code")}${out(repo+"/blob/main/requirements.txt","Environment")}${out(repo+"/tree/main/data","Data")}</div>
    <h3>Hardware and runtime</h3>
    <p>${esc(report.cost)} Absolute GPU-hours, peak memory and utilization are unverified.</p>
    <div class="report-study"><b>NVIDIA logs · No public trace located</b>
      <p>The published hardware specification does not provide a time series. The training script sends metrics to Weights &amp; Biases. The linked materials do not provide a verified run export or checkpoint for these scores.</p>
      <p>To capture a replication, run this command on the training host in a separate terminal. Stop it with Ctrl+C when training ends. Import the CSV under your saved experiment.</p>
      ${gpuCaptureHelp()}</div>
    <h3>Published hyperparameter search</h3>
    <p>All runs in Tables 3 and 4 use AdamW, cosine decay, 10 warmup steps, BF16, gradient norm cap 1 and zero weight decay. The entries below are search ranges. The paper does not identify every winning combination.</p>
    ${grid(["Setting","Learning rates","Batch","Epochs","SDFT generation cap"],[
      ["Skills · SFT / DFT","5e−6, 1e−5, 5e−5","16, 32, 64","1, 2","—"],
      ["Skills · SDFT","5e−6, 1e−5, 5e−5","16, 32, 64","1, 2","2,048"],
      ["Facts · SFT","5e−6, 1e−5, 5e−5","16, 32, 64","1, 2","—"],
      ["Facts · CPT","1e−6, 5e−6, 1e−5","N/A","1, 2, 4, 8","—"],
      ["Facts · SDFT","5e−6, 1e−5, 5e−5","16, 32, 64","1, 2, 4","1,024"]
    ])}
    <p>The teacher starts from the student. After each update, it moves 1%, 2% or 5% toward the student weights in the sweep. The authors typically used two SDFT epochs for skills and four for facts. They chose the checkpoint with the highest validation score on the target task.</p>
    ${cite(21,"Tables 3 and 4")} · ${cite(20,"Algorithm 1")}
    <h3>Released code settings</h3>
    <p>The repository examples cover science and tool use. Check these differences before attempting a replication.</p>
    ${grid(["Component","Paper","Repository example or script"],[
      ["Warmup","10 steps","10% of steps"],
      ["Skill generation","2,048 tokens","1,024 prompt and 1,024 completion tokens"],
      ["Learning rate and duration","Sweep above","5e−5 for two epochs in README"],
      ["Batch","16, 32 or 64","One per device, 32 accumulation steps by default"],
      ["Teacher","EMA sweep","Mix 0.01 each step. Skip three initial loss tokens."],
      ["Seeds","Usually three runs, 95% intervals","Default 42. Exact paper seeds unverified."],
      ["Inference","One response per prompt","Colocated vLLM, tensor parallelism 1, memory fraction 0.3, sleep mode and importance correction enabled"],
      ["Tracking","Best validation checkpoint","Log every step, save interval 100 steps, completion logging off"]
    ])}
    <p>Repository pins include PyTorch 2.9.0, Transformers 4.57.1, TRL 0.24.0, Accelerate 1.11.0 and vLLM 0.12.0. Record your actual commit, CUDA and driver versions separately.</p>
    ${out(repo+"/blob/main/main.py","Training script")} · ${out(repo+"/blob/main/distil_trainer.py","Trainer")} · ${out(repo+"/blob/main/distil_config.py","Configuration")}
    <h3>Data and scoring</h3>
    ${grid(["Task","Training data","Evaluation"],[
      ["Science","SciKnowEval Chemistry L3, about 75/5/20 split. Keep one correct answer from up to eight GPT-4o samples.","Exact answer choice"],
      ["Tools","Original ToolAlpaca split and demonstrations","Match the API call while allowing argument reordering"],
      ["Medical","About 20,000 English HuatuoGPT-o1 examples","1,000 sampled verifiable questions, GPT-5-mini judge"],
      ["Facts","About 200k Wikipedia tokens on nine 2025 disasters. GPT-5 generated question pairs with manual duplicate checks.","GPT-5-mini judge, strict and lenient scoring, indirect questions"]
    ])}
    <p>Accuracy uses greedy decoding. For pass@k the authors sample at temperature 1 with top-p 0.95. Compare all six prior benchmarks individually as well as their mean. Verify data revisions before comparing scores, since the repository notes regenerated tool data.</p>
    ${cite(18,"Evaluation and splits")} · ${cite(19,"Knowledge data")} · ${cite(22,"Retention metrics")}`;
}

function trainingFlow(mode) {
  const sdft=mode==="sdft";
  const branch=(role,context,value)=>`<div class="method-branch">
    <h4>${role}</h4><p>${context}</p>
    <div class="prob-bar" aria-hidden="true"><i style="width:${value}%"></i></div>
    <span>120 minutes · ${value}%</span><span>2 minutes · ${100-value}%</span></div>`;
  return `<div class="method-prompt">“Set a timer for two hours.” <small>The tool expects minutes.</small></div>
    <div class="method-fork">
    ${branch("Student",sdft?"Sees the request and generates its own tool call.":"Sees the request and the expert’s answer up to this step.",35)}
    ${sdft?branch("Teacher","Sees the same request and student prefix, plus a correct example.",90):branch("Expert label","The demonstration supplies the correct next value.",100)}
    </div>
    <div class="method-target"><b>${sdft?"Compare probabilities":"Predict the expert’s answer"}</b>
    <p>${sdft?"The teacher favors 120 more strongly. The student learns to move its predictions toward the teacher’s on the response it actually tried.":"The training loss rewards assigning more probability to 120 at this position in the expert’s response."}</p></div>
    <div class="method-repeat">${sdft?"Update student → Slowly refresh teacher → Repeat":"Update student → Next demonstration"}</div>
    <details><summary>${sdft?"Reverse KL and the moving-average teacher":"Cross-entropy and teacher forcing"}</summary>
      <p>${sdft?"At each student-generated prefix, compare next-token distributions using Dₖₗ(student ∥ teacher). The teacher starts as a copy of the student. After each student update, the teacher moves a small fraction α toward the new weights. This exponential moving average smooths the feedback across steps.":"At each expert-written prefix, the loss is the negative log probability the student assigns to the next expert token. Training on those prefixes is called teacher forcing."}</p>
    </details>`;
}
function sdftDiagram(cite) {
  return `<section class="method-demo" aria-label="Compare training methods">
    <header><h3>Who supplies the next answer?</h3><div class="seg" role="group" aria-label="Training method">
      <button data-method="sdft" aria-pressed="true">SDFT</button><button data-method="sft" aria-pressed="false">SFT</button></div></header>
    <p class="mute">Switch methods to compare the same prediction. The two choices and probabilities are illustrative. Real training scores tokens across the vocabulary.</p>
    <div class="method-content" aria-live="polite">${trainingFlow("sdft")}</div>
    <p><b>Why this matters for continual learning</b> · The student practices on responses it would produce at inference. The paper tests whether that helps it learn a new task while preserving earlier skills. Some skills still decline.</p>
    <div class="actions">${cite(2,"Figure 2")}${cite(20,"Algorithm 1")}${cite(22,"Retention results")}</div>
  </section>`;
}
document.addEventListener("click",e=>{
  const control=e.target.closest(".method-demo [data-method]");
  if(!control) return;
  const box=control.closest(".method-demo");
  box.querySelectorAll("[data-method]").forEach(b=>b.setAttribute("aria-pressed",b===control));
  box.querySelector(".method-content").innerHTML=trainingFlow(control.dataset.method);
});
