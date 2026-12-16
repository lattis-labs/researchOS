const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const test = require("node:test");

const context = vm.createContext({
  window: { RS: {} },
  document: { addEventListener() {}, querySelectorAll: () => [] },
  controls: [],
  URLSearchParams,
  history: { replaceState(_a, _b, url) { context.url = url; } },
  $: selector => selector === "#catalog-controls" ? { querySelectorAll: () => context.controls } : context.results,
  results: {},
  esc: String, out: (url, label) => `<a href="${url}">${label}</a>`, plural: String, each: (items, fn) => items.map(fn).join("")
});
for (const file of ["model-data.js", "catalog.js"]) {
  vm.runInContext(readFileSync(path.join(__dirname, "../apps/researchos-web", file), "utf8"), context);
}

test("one table sorts the entire catalog before paging", () => {
  const rows = context.matchingModels({find:"", by:"size"});
  const size = m => m.nominal || m.total || 0;
  assert.equal(rows.length, Object.values(context.window.RS.catalog.groups).flat().length);
  assert.ok(rows.every((m,i) => !i || size(m) <= size(rows[i-1])));
  const html = context.catalogResults({find:"", by:"size", page:2});
  assert.equal(html.match(/<table /g).length, 1);
  assert.equal(html.match(/class="catalog-pager"/g).length, 2);
  assert.match(html, /51–100 of /);
  assert.equal(html.match(/aria-haspopup="dialog"/g).length, 50);
  assert.doesNotMatch(html, /<th>(Total|Active\/token|Input \/ 1M|Output \/ 1M)<\/th>/);
  assert.match(html, /data-model-sort="small">Parameters ↓/);
  assert.equal(html.match(/<th[ >]/g).length, 8);
  assert.equal(html.match(/<td[ >]/g).length, 50 * 8);
  assert.ok(html.includes('aria-haspopup="dialog">' + rows[50].id + "</button>"));
});

test("changing filters returns to page one and restricts endpoint details", () => {
  context.controls = [{name:"find",value:""}];
  context.updateCatalog(2);
  assert.match(context.url, /page=2/);
  context.controls.push({name:"provider",value:"bedrock"}, {name:"lab",value:"openai"});
  context.updateCatalog();
  assert.equal(context.url, "#models?provider=bedrock&lab=openai");
  const html = context.results.innerHTML;
  const details = context.matchingModels({find:"",provider:"bedrock",lab:"openai"}).map(context.endpointDetails).join("");
  assert.match(details, /<strong>bedrock\//);
  assert.doesNotMatch(details, /<strong>(?!bedrock\/)/);
  assert.match(html, /data-model-lab="openai">OpenAI<\/button>/);
});

test("references open directly from the model table", () => {
  const html = context.catalogResults({find:"gpt-oss-120b", lab:"openai"});
  assert.match(html, /data-model-sort="name">Model<.*<th scope="col">References<\/th>/);
  assert.match(html, /<td><div class="model-links"/);
  for (const url of ["https://huggingface.co/openai/gpt-oss-120b", "https://arxiv.org/abs/2508.10925",
                     "https://developers.openai.com/api/docs/models/gpt-oss-120b"]) {
    assert.ok(html.includes(`href="${url}"`));
  }
});

test("small filtered lists show why Next is disabled and page at smaller sizes", () => {
  const filter = {find:"",provider:"alibaba"};
  const all = context.matchingModels(filter);
  const html = context.catalogResults(filter);
  assert.match(html, /Page 1 of 1/);
  assert.match(html, /disabled>Next/);
  assert.match(html, /href="#models\?lab=alibaba"/);
  const first = context.catalogResults({...filter, size:"5"});
  const last = context.catalogResults({...filter, size:"5", page:2});
  assert.match(first, /Page 1 of 2/);
  assert.doesNotMatch(first, /disabled>Next/);
  assert.match(last, /Page 2 of 2/);
  assert.match(last, /disabled>Next/);
  assert.deepEqual([...first.concat(last).matchAll(/aria-haspopup="dialog">(.*?)<\/button>/g)].map(m=>m[1]),
    Array.from(all,m=>m.id));
});

test("provider with over 50 models has another page at the default size", () => {
  const filter = {find:"",provider:"deepinfra"};
  assert.doesNotMatch(context.catalogResults(filter), /disabled>Next/);
  assert.match(context.catalogResults({...filter,page:2}), /51–/);
});

test("model headings sort filtered results in both directions and keep missing values last",()=>{
  for (const [descending,ascending,value] of [
    ["size","small",m=>m.nominal || m.total],
    ["output","low",m=>m.routes?.[0].max_output_tokens],
    ["context","short",m=>m.routes?.[0].context_window]
  ]) {
    const values=by=>Array.from(context.matchingModels({find:"",by}),value);
    const down=values(descending), up=values(ascending);
    const known=down.filter(n=>n!=null);
    assert.ok(known.length);
    assert.deepEqual(up.slice(0,known.length),known.slice().reverse());
    assert.ok(up.slice(known.length).every(n=>n==null));
    assert.ok(down.slice(known.length).every(n=>n==null));
    assert.ok(known.every((n,i)=>!i || known[i-1]>=n));
  }
});

test("generic provider directory belongs in endpoint details, not every table row", () => {
  const f = {find:"", scope:"routes"};
  const rows = context.matchingModels(f);
  assert.ok(rows.length > 0);
  assert.doesNotMatch(context.catalogResults(f, rows), /www\.requesty\.ai\/models/);
  assert.match(context.endpointDetails(rows[0]), /www\.requesty\.ai\/models/);
});
