const test = require("node:test");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const fs = require("node:fs");
const path = require("node:path");

const context = vm.createContext({window:{RS:{}},document:{addEventListener(){}},URLSearchParams});
for(const name of ["workflow-data","pipeline","workflow","research-briefs","proposals"]){
  vm.runInContext(fs.readFileSync(path.join(__dirname,"../apps/researchos-web/"+name+".js"),"utf8"),context);
}
const data = context.window.RS.workflowData;
const views = vm.runInContext("researchViews",context);
const esc = x=>String(x??"").replaceAll("<","&lt;").replaceAll('"',"&quot;");
Object.assign(context,{localStorage:{getItem:()=>null},esc,each:(rows,fn)=>rows.map(fn).join(""),topics:{},papers:{},
  head:(t,d,s)=>t+d+(s||""),link:(k,v)=>k+" "+v,out:(k,v)=>k+" "+v,
  defs:rows=>rows.flat().join(" "),empty:t=>t,lines:rows=>rows.join(" "),
  section:(t,b)=>t+b,plural:(n,t)=>n+" "+t,notFound:()=>"not found"});

context.R = {topics:[]};
const methods = data.papers.filter(p=>p.idea);
test("only official proceedings contribute to the exported analysis",()=>{
  const ids = new Set(data.papers.map(p=>p.id));
  assert.equal(ids.size,data.papers.length);
  assert.ok(ids.size>0);
  for(const p of data.papers){
    if(p.venue==="ICML 2026") assert.match(p.url,/^https:\/\/proceedings\.mlr\.press\/v306\/[a-z0-9-]+\.html$/);
    else {
      assert.equal(p.venue,"ACL 2026 · Long papers");
      assert.match(p.url,/^https:\/\/aclanthology\.org\/2026\.acl-long\.\d+\/$/);
    }
    assert.ok(data.clusters[p.cluster]);
    assert.ok(p.related.every(r=>ids.has(r.id)));
    assert.ok(!("question" in p));
  }
  assert.equal(Object.keys(data.reviews).length,0);
  assert.equal(data.ideas,undefined);
});

test("method filter and pagination survive detail navigation",()=>{
  context.route=()=>({page:"intelligence",query:new URLSearchParams("kind=idea&p=2")});
  assert.ok(views.intelligence().includes("intelligence/"+methods[12].id+"?kind=idea&p=2"));
  assert.ok(views.intelligence(String(methods[12].id)).includes("intelligence?kind=idea&p=2"));
});

test("venue filters and source-linked inventory",()=>{
  assert.equal(views.papersFrom(new URLSearchParams("venue=ICML+2026&area=agents")),"papers?kind=ICML&topic=agents");
  context.route=()=>({page:"inventory",query:new URLSearchParams()});
  const detail=views.inventory(String(methods[0].id));
  assert.ok(detail.includes(esc(methods[0].idea)));
  assert.ok(detail.includes(methods[0].url));
  assert.equal(views.inventory("generated"),"not found");
});

test("discovery filters survive the method and experiment handoff",()=>{
  const p=methods[0];
  const query=new URLSearchParams({kind:"ACL",q:"language models",p:"2",from:"papers",citations:"unknown"});
  context.route=()=>({page:"inventory",query});
  const html=views.inventory(String(p.id));
  const filters=new URLSearchParams(query);
  filters.delete("from");
  assert.ok(html.includes("papers?"+filters));
  assert.ok(html.includes("experiments/new?paper="+views.sourceId(p)+"&return="+encodeURIComponent("inventory/"+p.id+"?"+query)));
  assert.equal(views.bySource.size,data.papers.length);
  assert.equal(views.sourceId({...p,id:999999}),views.sourceId(p));
});

test("shared papers retain catalog IDs, analysis, and plan links across both sources",()=>{
  const library=vm.createContext({window:{RS:{sources:[]}}});
  vm.runInContext(fs.readFileSync(path.join(__dirname,"../apps/researchos-web/lab-data.js"),"utf8"),library);
  const r=library.window.RS;
  const catalog=[...r.papers,...r.recent,...r.archive];
  const rows=views.mergePapers(catalog);
  const papers=Object.fromEntries(rows.map(p=>[p.id,p]));
  const sandbox=vm.createContext({researchViews:views,papers,document:{addEventListener(){}}});
  vm.runInContext(fs.readFileSync(path.join(__dirname,"../apps/researchos-web/experiments.js"),"utf8"),sandbox);
  assert.equal(rows.length,new Set(rows.map(p=>p.url)).size);
  assert.equal(rows.length,new Set(rows.map(p=>p.title.toLowerCase())).size);
  assert.equal(rows.filter(p=>p.record).length,data.papers.length);
  for(const p of catalog) assert.equal(papers[p.id].citations,p.citations);
  for(const row of data.papers){
    const p=sandbox.experimentSource(views.sourceId(row));
    assert.equal(p.record.url,row.url);
    assert.ok(p.sourceIds.includes(p.conference==="ACL"?"acl":"pmlr"));
    if(!p.id.startsWith("oa-")) assert.equal(p.citations,null);
  }
  assert.equal(sandbox.experimentSource("missing"),undefined);
  const paper=rows.find(p=>p.record);
  sandbox.ideaStudio={sources:new Map([["study-test",{id:"study-test",url:paper.url}]])};
  assert.ok(sandbox.experimentIncludes({paperIds:["study-test"]},paper));
  assert.ok(!sandbox.experimentIncludes({paperIds:["missing"]},paper));
});

test("citation thresholds and both sort directions distinguish missing counts from zero",()=>{
  const sandbox=vm.createContext({document:{addEventListener(){},querySelector(){return this}},
    window:{addEventListener(){}},when:()=>0});
  vm.runInContext(fs.readFileSync(path.join(__dirname,"../apps/researchos-web/table.js"),"utf8"),sandbox);
  const rows=[{citations:null},{citations:0},{citations:10}];
  sandbox.rows=rows;
  for(const [filter,expected] of [["known",[0,10]],["unknown",[null]],["10",[10]]]){
    assert.deepEqual(rows.filter(p=>sandbox.matchesCitations(p,filter)).map(p=>p.citations),expected);
  }
  for(const order of ["cited","least"]){
    assert.equal(vm.runInContext('sortPapers(rows,"'+order+'").at(-1).citations',sandbox),null);
  }
});

vm.runInContext(fs.readFileSync(path.join(__dirname,"../apps/researchos-web/ideation.js"),"utf8"),context);
const ideation=vm.runInContext("ideation",context);
test("new ideas stay separate from author excerpts and require available sources",()=>{
  const first=methods[0], second=methods[1], before=first.idea;
  const keys=[first,second].map(views.sourceId);
  assert.equal(ideation.starter([]),null);
  assert.equal(ideation.starter(["unknown"]),null);
  assert.equal(ideation.starter([views.sourceId(data.papers.find(p=>!p.idea))]),null);
  const study=ideation.starter(keys);
  assert.equal(study,null); // No generic claim for an arbitrary pair.
  assert.equal(first.idea,before);
  const editor=ideation.view("new");
  assert.ok(editor.includes("New draft"));
  assert.ok(editor.includes("1. Source papers"));
  assert.ok(editor.includes("Save draft"));
});

test("the example is grounded in the selected citation and reranking papers",()=>{
  const keys=["CiteGuard","SARK"].map(term=>views.sourceId(methods.find(p=>p.idea.includes(term))));
  const example=ideation.starter(keys.reverse());
  assert.match(example.question,/CiteGuard/);
  assert.match(example.hypothesis,/SARK/);
  assert.match(example.test,/CiteME/);
  assert.equal(new Set(example.keys).size,2);
});

const briefs=vm.runInContext("proposals",context);
test("proposal coverage and source integrity",()=>{
  assert.equal(briefs.briefs.length,6);
  assert.equal(new Set(briefs.briefs.flatMap(b=>b.keys)).size,12);
  assert.equal(new Set(briefs.briefs.flatMap(b=>b.areas)).size,10);
  for(const b of briefs.briefs){
    assert.ok(b.keys.every(k=>views.bySource.get(k)?.idea));
    assert.ok(b.metric && b.guard && b.gap && b.risk && b.venue && b.test);
    assert.equal(ideation.starter(b.keys).id,b.id);
  }
});
test("a pilot reward requires measurements and cannot be positive after a protected rate falls",()=>{
  const pilot={base:56,trial:62,before:80,after:80};
  assert.equal(briefs.evaluate({}),null);
  assert.equal(briefs.evaluate({...pilot,trial:105}),null);
  assert.equal(briefs.evaluate(pilot).reward,6);
  assert.equal(briefs.evaluate({...pilot,after:79}).reward,0);
  assert.equal(briefs.evaluate({...pilot,trial:55}).reward,-1);
});

test("browsing and generation have separate screens and keep the area filter",()=>{
  const previous={route:context.route,topics:context.topics,R:context.R,
    reportedExperiments:context.reportedExperiments,get:context.get,experimentPlans:context.experimentPlans};
  Object.assign(context,{reportedExperiments:{},get:()=>[],experimentPlans:()=>[]});
  try {
    const areas=[...new Set(briefs.briefs.flatMap(b=>b.areas))].map(id=>({id,name:id}));
    context.topics=Object.fromEntries(areas.map(t=>[t.id,t]));
    context.R={topics:areas};
    const query=new URLSearchParams({area:"distillation"});
    context.route=()=>({page:"inventory",query});
    context.ideaStudio={panel:area=>"Generator for "+area};
    const home=views.inventory();
    assert.ok(home.includes("Curated proposals") && home.includes("reasoning-reward"));
    assert.ok(!home.includes("Generator for") && !home.includes("citation-style"));
    query.set("view","generate");
    const studio=views.inventory();
    assert.ok(studio.includes("Generator for distillation") && !studio.includes("Curated proposals"));
    query.delete("view");
    query.set("subtopic","Self-distillation");
    assert.ok(views.inventory().includes("Generator for distillation"));
  } finally {
    Object.assign(context,previous);
    delete context.ideaStudio;
  }
});

test("report handoffs keep the selected study and distinguish a gap from a proposal",()=>{
  const sandbox=vm.createContext({document:{addEventListener(){}}});
  for(const file of ["research-ideas","reported-experiments","experiments"]){
    vm.runInContext(fs.readFileSync(path.join(__dirname,"../apps/researchos-web/"+file+".js"),"utf8"),sandbox);
  }
  const id="oa-W7125915072";
  const report=vm.runInContext('reportedExperiments["'+id+'"]',sandbox);
  for(const [kind,list,view] of [["gap",report.gaps,"gaps"],["proposal",report.proposals,"ideas"]]){
    for(const study of list){
      const selected=sandbox.reportStudy(id,kind,study.key);
      assert.equal(selected.path,"experiments/reported?paper="+id+"&view="+view);
      assert.ok(sandbox.gapDraft(selected.study).includes(study.protocol));
      assert.ok(sandbox.gapDraft(selected.study).includes(study.measure));
    }
  }
  assert.equal(sandbox.reportStudy(id,"gap","blind"),null);
  assert.equal(sandbox.reportStudy("missing","proposal","blind"),null);
});

test("metadata-only sources support manual drafts and preserve the return route",()=>{
  const before=context.route;
  try {
    const p={id:"oa-test",url:"https://example.org/publication",title:"Test paper",topics:[]};
    ideation.registerPapers([p]);
    const origin="papers?q=some+words&p=3";
    context.route=()=>({page:"drafts",query:new URLSearchParams({source:p.id,return:origin})});
    const editor=ideation.view("new");
    assert.ok(editor.includes('name="source" value="oa-test"'));
    assert.ok(editor.includes("No method excerpt"));
    assert.ok(editor.includes(origin));
    assert.equal(ideation.starter([p.id]),null);
  } finally {context.route=before;}
});

test("paper methods links and draft cancellation return to the selected search",()=>{
  const before=context.route;
  try{
    context.route=()=>({page:"intelligence",query:new URLSearchParams()});
    assert.ok(views.intelligence().includes("inventory?view=papers"));
    const query=new URLSearchParams({view:"papers",q:"CiteGuard"});
    context.route=()=>({page:"inventory",query});
    const origin="inventory?"+query;
    assert.ok(views.inventory().includes("&return="+encodeURIComponent(origin)));
    context.route=()=>({page:"drafts",query:new URLSearchParams({source:views.sourceId(methods[0]),return:origin})});
    assert.ok(ideation.view("new").includes(origin));
  }finally{context.route=before;}
});

test("workspace method cards use one detail link and a single navigation path",()=>{
  const before=context.route;
  try{
    context.workspace={active:true};
    context.route=()=>({page:"inventory",query:new URLSearchParams("view=papers")});
    const html=views.inventory();
    assert.ok(html.includes("inventory/"+methods[0].id+"?view=papers"));
    assert.doesNotMatch(html,/View details|My drafts/);
    assert.match(html,/data-flow-reset hidden/);
    assert.equal(html.split("Next →").length,2);
  }finally{
    delete context.workspace;
    context.route=before;
  }
});
