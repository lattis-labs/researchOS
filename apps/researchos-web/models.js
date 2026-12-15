"use strict";
/* Language models by company and how they are built. Sizes are billions of parameters: `total`, and `active` per token for
   Mixture-of-Experts models (equal to `total` for dense ones). Closed labs do not publish architectures, so those entries
   say only what the company has confirmed. Every `url` is the model's paper or official page. Compiled as of `asOf`. */
window.RS.models = {
  asOf: "mid-2026",
  companies: [
    {name: "Anthropic", models: [
      {name: "Claude Fable 5.1, Opus 5.5, Sonnet 5.5, Haiku 4.5", open: false, arch: "Undisclosed", url: "https://www.anthropic.com/claude",
        features: ["Transformer-based", "Up to 1M-token context", "Adaptive thinking"], note: "Internals are not published."}]},
    {name: "OpenAI", models: [
      {name: "GPT-5 family", open: false, arch: "Undisclosed", url: "https://openai.com/index/introducing-gpt-5/",
        features: ["Transformer-based", "Built-in reasoning"], note: "Internals are not published."},
      {name: "o3, o4-mini", open: false, arch: "Undisclosed", url: "https://openai.com/index/introducing-o3-and-o4-mini/",
        features: ["Reasoning trained with reinforcement learning"], note: "Internals are not published."},
      {name: "gpt-oss-120b", open: true, arch: "MoE", total: 117, active: 5.1, url: "https://arxiv.org/abs/2508.10925", features: ["Mixture-of-Experts", "Reasoning", "Apache 2.0"]},
      {name: "gpt-oss-20b", open: true, arch: "MoE", total: 21, active: 3.6, url: "https://arxiv.org/abs/2508.10925", features: ["Mixture-of-Experts", "Runs on one GPU"]}]},
    {name: "Google DeepMind", models: [
      {name: "Gemini 2.5 Pro, Flash", open: false, arch: "MoE", url: "https://storage.googleapis.com/deepmind-media/gemini/gemini_v2_5_report.pdf",
        features: ["Sparse Mixture-of-Experts", "Natively multimodal", "Thinking"], note: "MoE is confirmed in the technical report; sizes are not published."},
      {name: "Gemini 3", open: false, arch: "Undisclosed", url: "https://deepmind.google/models/gemini/", features: ["Multimodal", "Reasoning"], note: "Internals are not published."},
      {name: "Gemma 3", open: true, arch: "Dense", total: 27, active: 27, sizes: "1B–27B", url: "https://arxiv.org/abs/2503.19786", features: ["Local sliding-window + global attention", "Multimodal"]},
      {name: "Gemma 2", open: true, arch: "Dense", total: 27, active: 27, sizes: "2B–27B", url: "https://arxiv.org/abs/2408.00118", features: ["Local + global attention", "Distilled small sizes"]}]},
    {name: "Meta", models: [
      {name: "Llama 4 Maverick", open: true, arch: "MoE", total: 400, active: 17, url: "https://ai.meta.com/blog/llama-4-multimodal-intelligence/", features: ["128 experts", "Natively multimodal"]},
      {name: "Llama 4 Scout", open: true, arch: "MoE", total: 109, active: 17, url: "https://ai.meta.com/blog/llama-4-multimodal-intelligence/", features: ["16 experts", "Very long context"]},
      {name: "Llama 3.1", open: true, arch: "Dense", total: 405, active: 405, sizes: "8B, 70B, 405B", url: "https://arxiv.org/abs/2407.21783", features: ["Grouped-query attention", "128K context"]}]},
    {name: "DeepSeek", models: [
      {name: "DeepSeek-V3", open: true, arch: "MoE", total: 671, active: 37, url: "https://arxiv.org/abs/2412.19437", features: ["Multi-head Latent Attention", "Multi-token prediction", "FP8 training"]},
      {name: "DeepSeek-R1", open: true, arch: "MoE", total: 671, active: 37, url: "https://arxiv.org/abs/2501.12948", features: ["V3 base", "Reasoning from reinforcement learning"]},
      {name: "DeepSeek-V3.2-Exp", open: true, arch: "MoE", total: 671, active: 37, url: "https://github.com/deepseek-ai/DeepSeek-V3.2-Exp", features: ["DeepSeek Sparse Attention", "Cheaper long context"]},
      {name: "DeepSeek-V2", open: true, arch: "MoE", total: 236, active: 21, url: "https://arxiv.org/abs/2405.04434", features: ["Introduced MLA and DeepSeekMoE"]}]},
    {name: "Alibaba Qwen", models: [
      {name: "Qwen3-235B-A22B", open: true, arch: "MoE", total: 235, active: 22, url: "https://arxiv.org/abs/2505.09388", features: ["Switchable thinking mode"]},
      {name: "Qwen3-30B-A3B", open: true, arch: "MoE", total: 30, active: 3, url: "https://arxiv.org/abs/2505.09388", features: ["Small active size"]},
      {name: "Qwen3 dense", open: true, arch: "Dense", total: 32, active: 32, sizes: "0.6B–32B", url: "https://arxiv.org/abs/2505.09388", features: ["Thinking and non-thinking modes"]},
      {name: "Qwen3-Next-80B-A3B", open: true, arch: "Hybrid", total: 80, active: 3, url: "https://huggingface.co/Qwen/Qwen3-Next-80B-A3B-Instruct", features: ["Gated DeltaNet linear attention", "Gated attention", "Ultra-sparse MoE"]}]},
    {name: "Mistral AI", models: [
      {name: "Mixtral 8x22B", open: true, arch: "MoE", total: 141, active: 39, url: "https://huggingface.co/mistralai/Mixtral-8x22B-v0.1", features: ["8 experts, 2 active"]},
      {name: "Mixtral 8x7B", open: true, arch: "MoE", total: 47, active: 13, url: "https://arxiv.org/abs/2401.04088", features: ["8 experts, 2 active"]},
      {name: "Mistral Large 2", open: true, arch: "Dense", total: 123, active: 123, url: "https://mistral.ai/news/mistral-large-2407", features: ["Research license"]},
      {name: "Mistral Small 3", open: true, arch: "Dense", total: 24, active: 24, url: "https://mistral.ai/news/mistral-small-3", features: ["Low latency", "Apache 2.0"]},
      {name: "Mistral 7B", open: true, arch: "Dense", total: 7, active: 7, url: "https://arxiv.org/abs/2310.06825", features: ["Grouped-query attention", "Sliding-window attention"]}]},
    {name: "Moonshot AI", models: [
      {name: "Kimi K2", open: true, arch: "MoE", total: 1000, active: 32, url: "https://arxiv.org/abs/2507.20534", features: ["Multi-head Latent Attention", "MuonClip optimizer", "Agentic"]}]},
    {name: "Zhipu AI", models: [
      {name: "GLM-4.5", open: true, arch: "MoE", total: 355, active: 32, url: "https://arxiv.org/abs/2508.06471", features: ["Agentic, reasoning and coding"]},
      {name: "GLM-4.5-Air", open: true, arch: "MoE", total: 106, active: 12, url: "https://huggingface.co/zai-org/GLM-4.5-Air", features: ["Compact MoE"]}]},
    {name: "MiniMax", models: [
      {name: "MiniMax-Text-01", open: true, arch: "Hybrid", total: 456, active: 46, url: "https://arxiv.org/abs/2501.08313", features: ["Lightning (linear) attention", "Softmax attention every 8th layer", "MoE"]},
      {name: "MiniMax-M1", open: true, arch: "Hybrid", total: 456, active: 46, url: "https://arxiv.org/abs/2506.13585", features: ["Reasoning", "Lightning attention"]},
      {name: "MiniMax-M2", open: true, arch: "MoE", total: 230, active: 10, url: "https://huggingface.co/MiniMaxAI/MiniMax-M2", features: ["Coding and agents"]}]},
    {name: "xAI", models: [
      {name: "Grok 4", open: false, arch: "Undisclosed", url: "https://x.ai/news/grok-4", features: ["Reasoning", "Tool use"], note: "Internals are not published."},
      {name: "Grok-1", open: true, arch: "MoE", total: 314, active: 79, url: "https://github.com/xai-org/grok-1", features: ["8 experts, 2 active"]}]},
    {name: "Microsoft", models: [
      {name: "Phi-3.5-MoE", open: true, arch: "MoE", total: 42, active: 6.6, url: "https://huggingface.co/microsoft/Phi-3.5-MoE-instruct", features: ["16 experts"]},
      {name: "Phi-4", open: true, arch: "Dense", total: 14, active: 14, url: "https://arxiv.org/abs/2412.08905", features: ["Synthetic training data", "Strong reasoning for its size"]},
      {name: "Phi-3", open: true, arch: "Dense", total: 14, active: 14, sizes: "3.8B–14B", url: "https://arxiv.org/abs/2404.14219", features: ["Runs on a phone"]}]},
    {name: "NVIDIA", models: [
      {name: "Nemotron-H", open: true, arch: "Hybrid", total: 56, active: 56, sizes: "8B, 47B, 56B", url: "https://arxiv.org/abs/2504.03624", features: ["Mamba-2 layers", "Few attention layers", "Faster inference"]},
      {name: "Nemotron Nano 2", open: true, arch: "Hybrid", total: 9, active: 9, url: "https://huggingface.co/nvidia/NVIDIA-Nemotron-Nano-9B-v2", features: ["Mamba-2 + Transformer", "Reasoning"]}]},
    {name: "AI21 Labs", models: [
      {name: "Jamba 1.5 Large", open: true, arch: "Hybrid", total: 398, active: 94, url: "https://arxiv.org/abs/2408.12570", features: ["Mamba + Transformer + MoE", "256K context"]}]},
    {name: "IBM", models: [
      {name: "Granite 4.0-H-Small", open: true, arch: "Hybrid", total: 32, active: 9, url: "https://huggingface.co/ibm-granite/granite-4.0-h-small", features: ["Mamba-2 + Transformer", "MoE", "Apache 2.0"]}]},
    {name: "Baidu", models: [
      {name: "ERNIE 4.5", open: true, arch: "MoE", total: 300, active: 47, url: "https://github.com/PaddlePaddle/ERNIE", features: ["Multimodal variants", "Also 21B with 3B active"]}]},
    {name: "Tencent", models: [
      {name: "Hunyuan-Large", open: true, arch: "MoE", total: 389, active: 52, url: "https://arxiv.org/abs/2411.02265", features: ["Shared + routed experts"]}]},
    {name: "Cohere", models: [
      {name: "Command A", open: true, arch: "Dense", total: 111, active: 111, url: "https://arxiv.org/abs/2504.00698", features: ["Enterprise and RAG", "Non-commercial license"]}]},
    {name: "Allen Institute for AI", models: [
      {name: "OLMo 2", open: true, arch: "Dense", total: 32, active: 32, sizes: "7B–32B", url: "https://arxiv.org/abs/2501.00656", features: ["Fully open data and code"]},
      {name: "OLMoE", open: true, arch: "MoE", total: 7, active: 1, url: "https://arxiv.org/abs/2409.02060", features: ["Fully open MoE"]}]},
    {name: "Apple", models: [
      {name: "Apple Foundation Models (2025)", open: false, arch: "MoE", url: "https://machinelearning.apple.com/research/apple-foundation-models-tech-report-2025",
        features: ["~3B on-device model", "Server model: parallel-track MoE"], note: "Described in a technical report; weights are not released."}]},
    {name: "Amazon", models: [
      {name: "Nova Micro, Lite, Pro, Premier", open: false, arch: "Undisclosed", url: "https://aws.amazon.com/ai/generative-ai/nova/", features: ["Multimodal"], note: "Internals are not published."}]},
  ],
  /* The five ways models differ. `cells` draws the small schematic: 1 = active block, 0 = idle, 2 = a different layer type. */
  patterns: [
    {name: "Dense", cells: [1, 1, 1, 1, 1, 1, 1, 1], text: "Every parameter works on every token. Simple and strong at small and medium sizes.", eg: "Llama 3, Gemma, Phi, Mistral 7B"},
    {name: "Mixture-of-Experts", cells: [0, 1, 0, 0, 0, 1, 0, 0], text: "Many expert blocks, but a router sends each token to only a few. Huge total size at a small running cost.", eg: "DeepSeek-V3, Qwen3, Llama 4, Kimi K2"},
    {name: "Hybrid", cells: [2, 2, 2, 1, 2, 2, 2, 1], text: "Most layers are Mamba or linear attention, with a few full-attention layers. Much cheaper long context.", eg: "Jamba, Nemotron-H, Qwen3-Next, MiniMax"},
    {name: "Attention variants", cells: [1, 1, 0, 0, 1, 1, 0, 0], text: "GQA shares keys and values across heads, MLA compresses the cache, sliding windows and sparse attention look at fewer tokens.", eg: "DeepSeek MLA, Mistral sliding window"},
    {name: "Reasoning training", cells: [1, 0, 1, 0, 1, 0, 1, 1], text: "Usually the same architecture, trained with reinforcement learning to think step by step before answering.", eg: "OpenAI o-series, DeepSeek-R1, Claude, Qwen3"},
  ],
};

/* ---------- Page ---------- */
const MODEL_ARCH = ["Dense", "MoE", "Hybrid", "Undisclosed"];
const archName = a => ({MoE: "Mixture-of-Experts"})[a] || a;
const allModels = () => R.models.companies.flatMap(c => c.models.map(m => ({...m, company: c.name})));
const fmtB = n => n >= 1000 ? `${+(n / 1000).toFixed(1)}T` : `${+n.toFixed(1)}B`;
const modelFilters = () => { const q = route().query; return {sort:q.get("sort") || "", access: q.get("access") || "", arch: q.get("arch") || "", q: q.get("q") || ""}; };
function matchModel(m, f) {
  const text = [m.name, m.company, m.arch, ...m.features, m.note].join(" ").toLowerCase();
  return (!f.access || (f.access === "open") === m.open) && (!f.arch || m.arch === f.arch) && (!f.q || text.includes(f.q.trim().toLowerCase()));
}
const sizeText = m => m.total == null ? "Size not published" : m.arch === "Dense" || m.total === m.active ? (m.sizes || fmtB(m.total)) + (m.sizes ? "" : " parameters") : `${fmtB(m.total)} total · ${fmtB(m.active)} active per token`;
/* Share of weights used per token. One hue: the active share fills a lighter track of the same colour, with the value in text. */
function sparsity(m) {
  if (m.total == null || m.active >= m.total) return "";
  const pct = m.active / m.total * 100;
  return `<div class="meter" role="img" aria-label="${pct.toFixed(1)}% of parameters active per token"><span style="width:${Math.max(pct, 1.5)}%"></span></div>
    <p class="meter-note">${pct < 10 ? pct.toFixed(1) : Math.round(pct)}% of weights active per token</p>`;
}
/* Dumbbell on a log scale: sizes run from 1B to 1T, so a linear axis would hide every small model. */
function sizeChart(rows) {
  const sized = rows.filter(m => m.total != null).sort((a, b) => b.total - a.total || b.active - a.active);
  if (!sized.length) return empty("No open models with published sizes match these filters.");
  const W = 760, L = 210, Rgt = 24, H = 30, T = 30, min = 1, max = 1000;
  const x = v => L + (Math.log10(Math.max(v, min)) - Math.log10(min)) / (Math.log10(max) - Math.log10(min)) * (W - L - Rgt);
  const ticks = [1, 3, 10, 30, 100, 300, 1000];
  const h = T + sized.length * H + 8;
  const row = (m, i) => {
    const y = T + i * H + H / 2, moe = m.active < m.total;
    const tip = `${m.name} (${m.company}): ${sizeText(m)}`;
    return `<g class="mrow" tabindex="0" data-tip="${esc(tip)}" aria-label="${esc(tip)}">
      <rect class="hit" x="0" y="${y - H / 2}" width="${W}" height="${H}"/>
      <text class="lbl" x="${L - 12}" y="${y + 4}" text-anchor="end">${esc(m.name.length > 26 ? m.name.slice(0, 25) + "…" : m.name)}</text>
      ${moe ? `<line x1="${x(m.active)}" x2="${x(m.total)}" y1="${y}" y2="${y}"/>` : ""}
      ${moe ? `<circle class="total" cx="${x(m.total)}" cy="${y}" r="5"/>` : ""}
      <circle class="active" cx="${x(m.active)}" cy="${y}" r="5"/></g>`;
  };
  return `<div class="mchart"><div class="mlegend"><span><i class="k-active"></i>Active per token</span><span><i class="k-total"></i>Total parameters</span><span class="mute">Dense models show one dot</span></div>
    <div class="scroll"><svg viewBox="0 0 ${W} ${h}" role="img" aria-label="Total and active parameters of open models, log scale">
      ${each(ticks, t => `<line class="grid" x1="${x(t)}" x2="${x(t)}" y1="${T - 8}" y2="${h - 6}"/><text class="tick" x="${x(t)}" y="${T - 14}" text-anchor="middle">${fmtB(t)}</text>`)}
      ${each(sized, row)}</svg></div><div class="mtip" hidden></div>
    <details class="fold"><summary>Show as a table</summary><table class="tbl mtable"><thead><tr><th>Model</th><th>Company</th><th class="r">Total</th><th class="r">Active</th></tr></thead>
      <tbody>${each(sized, m => `<tr><td>${esc(m.name)}</td><td>${esc(m.company)}</td><td class="r num">${fmtB(m.total)}</td><td class="r num">${fmtB(m.active)}</td></tr>`)}</tbody></table></details></div>`;
}
const familyColumns = [
  ["Model family","name",m=>m.name],["Company","company",m=>m.company],
  ["Access","access",m=>m.open ? "Open weights" : "Closed"],
  ["Architecture","arch",m=>archName(m.arch)],["Parameters","total",m=>m.total]
];
function modelResults(f) {
  const rows = allModels().filter(m => matchModel(m, f));
  if (!rows.length) return empty("No model families match these filters.");
  const column=familyColumns.find(([,key])=>key===f.sort.replace(/^-/,""));
  const desc=f.sort.startsWith("-");
  if (column) {
    const value=column[2];
    rows.sort((a,b)=>{
      const x=value(a), y=value(b);
      if (x==null || y==null) return Number(x==null)-Number(y==null);
      return (desc?-1:1)*(typeof x==="string" ? x.localeCompare(y,"en",{numeric:true}) : x-y);
    });
  }
  const heading = ([label,key])=>{
    const active=column?.[1]===key;
    const next=(active?!desc:key==="total")?"-"+key:key;
    return `<th scope="col"${active?` aria-sort="${desc?"descending":"ascending"}"`:""}><button data-family-sort="${next}">${label}${active?desc?" ↓":" ↑":""}</button></th>`;
  };
  return `<p class="library-count">${rows.length} model ${rows.length === 1 ? "family" : "families"}</p>
    <table class="paper-list family-list" aria-label="Model families"><thead><tr>
    ${each(familyColumns,heading)}<th scope="col">Features</th>
    </tr></thead><tbody>${each(rows, m => `<tr><td>${out(m.url,m.name,"paper-name")}</td><td>${esc(m.company)}</td>
    <td><span class="paper-area">${m.open ? "Open weights" : "Closed"}</span></td><td>${esc(archName(m.arch))}</td>
    <td>${esc(sizeText(m))}${sparsity(m)}</td><td>${esc(m.features.join(" · "))}${m.note ? `<small>${esc(m.note)}</small>` : ""}</td></tr>`)}</tbody></table>` +
    section("Size and sparsity", sizeChart(rows.filter(m => m.open)), "", "Open models with published sizes. Mixture-of-Experts models run only the active part for each token; the gap is the saving.");
}
const patternIcon = cells => `<svg viewBox="0 0 88 14" aria-hidden="true">${each(cells, (c, i) => c === 2 ? `<rect class="alt" x="${i * 11 + 1}" y="2" width="9" height="10" rx="5"/>` : `<rect class="${c ? "on" : ""}" x="${i * 11 + 1}" y="2" width="9" height="10" rx="2.5"/>`)}</svg>`;
function familyPage() {
  const f = modelFilters(), all = allModels();
  const chip = (key, value, label) => `<button type="button" class="mchip" data-mfilter="${key}" data-value="${value}" aria-pressed="${f[key] === value}">${label}</button>`;
  return `<div class="paper-library model-library">${modelTabs(true)}
    <div class="library-tools" role="group" aria-label="Filter model families">
      <label class="library-search">${paperIcon("search")}<input class="field" type="search" data-mq data-k="models-q" placeholder="Search models, companies or features" value="${esc(f.q)}" autocomplete="off" aria-label="Search models"></label>
      <div class="library-years">
    <div class="mchips">${chip("access", "", "All")}${chip("access", "open", "Open weights")}${chip("access", "closed", "Closed")}</div>
      <div class="mchips">${chip("arch", "", "Any architecture")}${each(MODEL_ARCH, a => chip("arch", a, archName(a)))}</div>
    </div></div><div id="mresults">${modelResults(f)}</div>` +
    `<div class="mstats">${each([["Open weights", all.filter(m => m.open).length], ["Mixture-of-Experts", all.filter(m => m.arch === "MoE").length], ["Hybrid", all.filter(m => m.arch === "Hybrid").length], ["Undisclosed", all.filter(m => m.arch === "Undisclosed").length]], ([k, n]) => `<div><b>${n}</b><span>${k}</span></div>`)}</div>` +
    section("Five ways models differ", `<div class="patterns">${each(R.models.patterns, p => `<div class="pattern">${patternIcon(p.cells)}<h4>${esc(p.name)}</h4><p>${esc(p.text)}</p><p class="eg">${esc(p.eg)}</p></div>`)}</div>`) + "</div>";
}
function setModelFilters(change) {
  const f = {view:"families", ...modelFilters(), ...change};
  const q = new URLSearchParams(Object.entries(f).filter(([, v]) => v)).toString();
  history.replaceState(null, "", "#models" + (q ? "?" + q : ""));
  document.querySelectorAll("[data-mfilter]").forEach(b => b.setAttribute("aria-pressed", f[b.dataset.mfilter] === b.dataset.value));
  $("#mresults").innerHTML = modelResults(f);
}
document.addEventListener("click", e => {
  const b = e.target.closest("[data-mfilter]");
  if (b) setModelFilters({[b.dataset.mfilter]: b.dataset.value});
  const sort=e.target.closest("[data-family-sort]");
  if (sort) {
    setModelFilters({sort:sort.dataset.familySort});
    $(".family-list [aria-sort] button").focus({preventScroll:true});
  }
});
document.addEventListener("input", e => { if (e.target.matches("[data-mq]")) setModelFilters({q: e.target.value}); });
/* Chart tooltip, positioned inside the chart so it never fights the page's other tooltips. */
function modelTip(e) {
  const g = e.target.closest?.(".mrow"), chart = e.target.closest?.(".mchart"), tip = chart?.querySelector(".mtip");
  document.querySelectorAll(".mrow.on").forEach(r => r !== g && r.classList.remove("on"));
  if (!tip) return;
  if (!g) { tip.hidden = true; return; }
  g.classList.add("on");
  tip.textContent = g.dataset.tip;
  tip.hidden = false;
  const c = chart.getBoundingClientRect(), r = g.getBoundingClientRect();
  tip.style.left = Math.min(c.width - tip.offsetWidth - 8, Math.max(8, (e.clientX || r.left + 220) - c.left + 14)) + "px";
  tip.style.top = (r.top - c.top - tip.offsetHeight - 4) + "px";
}
document.addEventListener("pointermove", modelTip);
document.addEventListener("focusin", modelTip);
