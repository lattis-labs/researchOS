const test = require("node:test");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const fs = require("node:fs");
const path = require("node:path");

test("research keeps the filter, evidence and proposed measure through drafting", async () => {
  const handlers={}, storage=new Map(), status={}, box={isConnected:true};
  const bar={isConnected:true,querySelector:s=>s==="[role=status]"?status:null};
  const papers=["a","b"].map(id=>({id,title:id,concepts:[],has_pdf:true,
    fields:{limitations:{text:"Known limitation",page:3}}}));
  const question={id:"q",label:"Retention",keys:["a","b"],field:"limitations",
    benchmarks:[],support:[],prior:[],matches:0,test:"Repeat.",metric:"accuracy drop",objection:"Check order."};
  const report={papers,questions:[question],themes:[],pairs:[],screened:2,run:{scope:"Retention"}};
  const location={hash:"#discover?area=all"};
  const context=vm.createContext({URLSearchParams,location,
    route:()=>({query:new URLSearchParams(location.hash.split("?")[1])}),
    go:target=>location.hash="#"+target,
    discovery:{byId:new Map(papers.map(p=>[p.id,{id:p.id,title:p.title}]))},
    workspace:{trail:()=>"",request:async(action,data)=>{
      if(action==="run-research"){
        assert.deepEqual(Array.from(data.ids),["a","b"]);
        return {id:"job1"};
      }
      if(action==="research-jobs")return [{report:"report1"}];
      assert.equal(action,"syntheses");
      return report;
    }},
    history:{replaceState:(_,__,hash)=>location.hash=hash},
    document:{addEventListener:(name,fn)=>handlers[name]=fn,querySelectorAll:()=>[],
      querySelector:s=>s===".syn-bar"?bar:box},
    sessionStorage:{getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v)},
    esc:String,each:(rows,fn)=>rows.map(fn).join(""),link:k=>k,head:String,
    out:String,plural:String,stamp:String,empty:String
  });
  const ui=vm.runInContext(fs.readFileSync(path.join(__dirname,"../apps/researchos-web/synthesis.js"),"utf8")+"\nsynthesisUI",context);
  ui.toolbar(papers,papers,"All");
  for(const p of papers)handlers.change({target:{matches:()=>true,dataset:{pick:p.id},checked:true}});
  assert.match(bar.innerHTML,/Uses the selection across filters/);
  await handlers.click({target:{closest:()=>bar,dataset:{research:""}}});
  assert.equal(location.hash,"#discover?area=all&job=job1");
  await ui.start();
  assert.equal(location.hash,"#discover?area=all&report=report1");
  assert.match(box.innerHTML,/Accept for drafting/);
  assert.equal(ui.pending().length,0);
  box.onclick({target:{matches:s=>s==="[data-proposal]",dataset:{proposal:"q"}}});
  const draft=JSON.parse(storage.get("discovery:q"));
  assert.deepEqual(draft.keys,["a","b"]);
  assert.match(draft.test,/accuracy drop/);
  assert.match(draft.risk,/No shared benchmark.*Check order/);
  assert.equal(draft.gap,"Known limitation");
  assert.match(location.hash,/^#drafts\/new/);
});

test("saved research groups reruns of the same selection and keeps distinct reports accessible",async()=>{
  const box={isConnected:true};
  const jobs=[["new",["a","b"]],["old",["b","a"]],["other",["a","c"]]]
    .map(([report,ids])=>({report,spec:{scope:"Retention",ids}}));
  const reports=jobs.map(({report:id})=>({id,title:"Same title",created:1}));
  const context=vm.createContext({
    URLSearchParams,route:()=>({query:new URLSearchParams("reports=1")}),
    document:{addEventListener(){},querySelector:()=>box},
    workspace:{request:async action=>action==="research-jobs"?jobs:reports},
    link:path=>path,head:String,stamp:String,esc:String,plural:String,each:(rows,fn)=>rows.map(fn).join("")
  });
  const ui=vm.runInContext(fs.readFileSync(path.join(__dirname,"../apps/researchos-web/synthesis.js"),"utf8")+"\nsynthesisUI",context);
  await ui.start();
  assert.equal(box.innerHTML.match(/class="saved-run"/g).length,2);
  assert.match(box.innerHTML,/Earlier reports \(1\).*?report=old/s);
  for(const {id} of reports)assert.equal(box.innerHTML.split("report="+id).length,2);
});
