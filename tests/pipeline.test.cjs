const test=require("node:test");
const assert=require("node:assert/strict");
const vm=require("node:vm");
const fs=require("node:fs");
const code=fs.readFileSync(__dirname+"/../apps/researchos-web/pipeline.js","utf8");
function setup(){
  const db=new Map();
  const localStorage={getItem:k=>db.get(k)??null,setItem:(k,v)=>db.set(k,v)};
  const api=vm.runInNewContext(code+"\n;({researchStore,pipelineRows})",{localStorage});
  return {...api,db,localStorage};
}
const draft={id:"d",keys:["pub"],title:"Draft",updated:1};
const plan={id:"p",paperIds:["pub"],title:"Plan",updated:2,ideaId:"d",draftVersion:1,notes:"Protocol",stage:"Planned"};

test("reject stale edits and experiments based on an obsolete draft",async()=>{
  const {researchStore:s}=setup();
  await s.save("idea-drafts",draft,null);
  const [{updated}]=s.read("idea-drafts");
  await s.save("idea-drafts",{...draft,title:"New"},updated);
  await assert.rejects(s.save("idea-drafts",draft,updated),/another tab/);
  await assert.rejects(s.save("experiments",{...plan,draftVersion:updated},null),/source draft changed/);
  assert.equal(s.read("idea-drafts")[0].title,"New");
  assert.equal(s.read("experiments").length,0);
});

test("malformed storage and failed writes preserve the original bytes",async()=>{
  const {researchStore:s,db,localStorage}=setup();
  const key="rs:idea-drafts";
  for(const bad of ["{","null","{}",'[{"id":"x"}]',JSON.stringify([draft,draft])]){
    db.set(key,bad);
    await assert.rejects(s.save("idea-drafts",draft,null),/Cannot read/);
    assert.equal(db.get(key),bad);
  }
  db.set(key,JSON.stringify([draft]));
  localStorage.setItem=()=>{throw new Error("Quota");};
  await assert.rejects(s.save("idea-drafts",draft,1),/storage/);
  assert.equal(db.get(key),JSON.stringify([draft]));
});

test("show each experiment once and prioritize broken links and changed drafts",()=>{
  const {pipelineRows:rows}=setup();
  const stage=(update={},resolve=()=>true)=>rows([draft],[{...plan,...update}],resolve)[0].stage;
  assert.equal(rows([draft],[],()=>true)[0].stage,"draft");
  assert.equal(rows([draft],[plan,{...plan,id:"second"}],()=>true).length,2);
  assert.equal(stage(),"plan");
  assert.equal(stage({results:"Pilot recorded"}),"results");
  assert.equal(stage({},()=>false),"attention");
  assert.equal(stage({draftVersion:2}),"attention");
  assert.equal(stage({draftVersion:2,reviewedVersion:1}),"plan");
  assert.equal(stage({stage:"On hold"}),"hold");
  assert.equal(stage({stage:"Completed"}),"results");
  assert.equal(stage({stage:"Completed",results:"Evidence"}),"review");
});

test("a confirmed team write is not retried if the list refresh fails",async()=>{
  const button={disabled:false};
  const form={dataset:{number:""},isConnected:true,querySelector:s=>s===".problem"?{}:button,
    querySelectorAll:()=>[],elements:Object.fromEntries(["researcher","title","abstract","status","venue"].map(k=>[k,{value:k}]))};
  const messages=[];
  let writes=0;
  const ctx=vm.createContext({document:{addEventListener(){},querySelectorAll:()=>[]},
    gh:{token:"mock"},findPerson:()=>null,$:()=>({close(){}}),toast:m=>messages.push(m),
    write:async()=>{writes++;},refresh:async()=>{throw new Error("offline");}});
  vm.runInContext(fs.readFileSync(__dirname+"/../apps/researchos-web/tracker.js","utf8")+
    "\nwritePlan=write;loadPlans=refresh;",ctx);
  await Promise.all([ctx.savePlan(form),ctx.savePlan(form)]);
  assert.equal(writes,1);
  assert.ok(button.disabled);
  assert.match(messages[0],/Saved on GitHub/);
});

test("editing results keeps review provenance until the draft is detached",()=>{
  let save, submit, detach=false;
  const env=vm.createContext({
    document:{addEventListener:(type,fn)=>{if(type==="submit")submit=fn;}},
    researchViews:{bySource:new Map()}, papers:{pub:{id:"pub"}},
    researchStore:{submit:(_form,_kind,row)=>save=row},
    FormData:class {
      getAll(){return ["pub"];}
      get(k){return ({title:"Plan",results:"Test entry",stage:"Planned"})[k]||"";}
      has(k){return k==="detach" && detach;}
    }
  });
  vm.runInContext(fs.readFileSync(__dirname+"/../apps/researchos-web/experiments.js","utf8"),env);
  const target={id:"experiment-form",dataset:{id:"p",idea:"d",draftVersion:"1",reviewedVersion:"2",reviewRun:"run"}};
  submit({target,preventDefault(){}});
  assert.equal(save.reviewRun,"run");
  assert.equal(save.reviewedVersion,2);
  detach=true;
  submit({target,preventDefault(){}});
  assert.equal(save.reviewRun,undefined);
  assert.equal(save.reviewedVersion,undefined);
});

test("pipeline preserves filtered evidence and routes to the linked records",()=>{
  const env=vm.createContext({
    document:{documentElement:{dataset:{workspace:"sqlite"}},addEventListener(){}},
    URLSearchParams,esc:String,each:(items,fn)=>items.map(fn).join("")
  });
  const ui=vm.runInContext(fs.readFileSync(__dirname+"/../apps/researchos-web/workspace.js","utf8")+"\nworkspace",env);
  const d={id:"d",projectId:"project",origin:"discover?area=all&year=2026&report=r"};
  const html=ui.trail("experiment",d,{id:"exp",results:"recorded"});
  assert.equal(html.match(/aria-current="step"/g).length,1);
  assert.match(html,/href="#discover\?area=all&year=2026"/);
  assert.match(html,/href="#discover\?area=all&year=2026&report=r"/);
  assert.match(html,/href="#projects\/project\?review=1"/);
  assert.match(html,/href="#experiments\/exp\?view=results"/);
  assert.match(ui.trail("experiment",d,{id:"exp"}),/#experiments\/exp\?edit=1&focus=results/);
  assert.doesNotMatch(ui.trail("areas"),/href="#(?:experiments|projects|tracker|drafts)/);
});
