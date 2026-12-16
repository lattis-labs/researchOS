const assert=require('node:assert/strict');
const test=require('node:test');
const {readFileSync}=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const context=vm.createContext({window:{RS:{}},document:{addEventListener(){}},URLSearchParams});
const read=file=>readFileSync(path.join(__dirname,'../apps/researchos-web',file+'.js'),'utf8');
for(const file of ['data','idea-evidence','idea-studio'])vm.runInContext(read(file),context);
const app=read("app");
vm.runInContext(app.slice(app.indexOf("const subtopicRules"),app.indexOf("const subtopicMap")),context);
const studio=vm.runInContext("ideaStudio",context);
const rules=vm.runInContext("subtopicRules",context);
const query=(area,subtopic,anchor,study)=>new URLSearchParams({area,subtopic,anchor,study});
test("all areas have at least one supported subtopic and use only matching sources",()=>{
  for(const t of context.window.RS.topics){
    let covered=0;
    for(const [sub,re] of Object.entries(rules[t.id])){
      const matches=studio.eligible(t.id,sub);
      for(const p of matches){
        assert.ok(p.topics.includes(t.id)&&re.test(p.title));
        assert.ok(p.page&&p.gapPage&&p.idea&&p.gap);
      }
      if(!matches.length)continue;
      covered++;
      const anchor=matches[0].id;
      const studies=studio.modes.map(m=>studio.fromQuery(query(t.id,sub,anchor,m)));
      assert.equal(new Set(studies.map(s=>s.question)).size,3);
      for(const d of studies){
        assert.equal(d.keys[0],anchor);
        assert.ok(d.test.includes(matches[0].title));
        assert.ok(d.metric&&d.guard&&d.venue&&d.alt);
        assert.ok(d.gap.includes(matches[0].gap));
      }
    }
    assert.ok(covered,t.id);
  }
});
test("a stale URL cannot cross areas, change source or silently use a different topic",()=>{
  const p=studio.eligible('retrieval','RAG')[0];
  for(const q of [query('agents','Tool use',p.id,'drift'),query('retrieval','RAG','removed','drift'),
      query('retrieval','unknown',p.id,'budget'),query('retrieval','RAG',p.id,'unknown')]){
    assert.equal(studio.fromQuery(q),null);
  }
});
test("changing the reported limitation changes the planned intervention conditions",()=>{
  const p=studio.eligible('agents','Tool use')[0];
  const design=gap=>studio.design('agents','Tool use',{...p,gap},'drift');
  assert.match(design("multilingual transfer").test,/bilingual/);
  assert.match(design("off-reference histories").test,/wrong turn/);
});
