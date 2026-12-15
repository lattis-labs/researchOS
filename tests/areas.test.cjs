const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const test = require("node:test");

const context = vm.createContext({
  window:{}, document:{addEventListener(){}}, URLSearchParams,
  esc:String, each:(items,fn)=>items.map(fn).join(""),
  paperKeywords:q=>q.toLowerCase().split(" "), searchable:[], subtopicOptions:()=>[],
  route:()=>({query:new URLSearchParams("page=2")}), get:()=> "list",
  link:()=>"", paperIcon:()=>"", plural:(count,label)=>count+" "+label+"s"
});
for (const file of ["data.js","explain.js","areas.js"]) {
  vm.runInContext(readFileSync(path.join(__dirname,"../apps/researchos-web",file),"utf8"),context);
}

test("each walkthrough renders a selectable diagram and a working example",()=>{
  for (const id of vm.runInContext("Object.keys(EXPLAIN)",context)) {
    const html = context.conceptDiagram(id);
    assert.equal((html.match(/data-step=/g)||[]).length,3,id);
    assert.equal((html.match(/aria-pressed="true"/g)||[]).length,1,id);
    assert.ok(context.demoBody(id),id);
  }
});

test("the directory filters and sorts all areas before paging",()=>{
  context.R = {topics:Array.from({length:30},(_,i)=>({
    id:"test-"+i,name:(i<4?"Other ":"Match ")+String(30-i).padStart(2,"0"),color:"blue"
  }))};
  const html = context.areaCards("match","name");
  assert.match(html,/13–24 of 26 areas/);
  assert.match(html,/area-list-view/);
  assert.match(html,/Match 13/);
  assert.match(html,/Match 24/);
  assert.doesNotMatch(html,/Match 12|Match 25|Other /);
  assert.match(html,/data-area-page="3"/);
});

test("theme filters apply before paging and new areas get usable cards",()=>{
  context.R={topics:[...context.window.RS.topics,{id:"future-topic",name:"Future topic",color:"blue",description:"Example"}]};
  context.get=()=>"cards";
  for(const [family,count] of [["Training",3],["Other",1]]){
    context.route=()=>({query:new URLSearchParams({family})});
    const html=context.areaCards("","name");
    assert.equal((html.match(/class="area-cover"/g)||[]).length,count);
    if(family==="Other") assert.match(html,/Future topic/);
  }
});

test("lessons pair a definition and an instruction with the example",()=>{
  for(const entry of vm.runInContext("Object.values(EXPLAIN)",context)){
    assert.ok(entry.definition && entry.instruction && entry.idea,entry.question);
  }
});
