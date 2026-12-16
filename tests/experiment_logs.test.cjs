const test = require("node:test");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const {readFileSync} = require("node:fs");
const path = require("node:path");
const context = vm.createContext({document:{addEventListener(){}}});
for (const file of ["research-ideas.js","reported-experiments.js","experiment-logs.js"]) {
  vm.runInContext(readFileSync(path.join(__dirname,"../apps/researchos-web",file),"utf8"),context);
}
const header="timestamp, index, name, utilization.gpu [%], memory.used [MiB], memory.total [MiB], temperature.gpu, power.draw [W]";
test("GPU statistics separate devices and ignore unavailable measurements",()=>{
  const rows=context.parseGPU([header,"t1,0,Mock,30,15,100,40,[N/A]","t1,1,Mock,95,80,100,65,120","t2,0,Mock,70,20,100,42,75"].join("\n"));
  assert.equal(rows.length,2);
  assert.equal(rows[0][3],"50.0 / 70%");
  assert.equal(rows[0][6],"75.0 / 75 W");
  assert.equal(rows[1][3],"95.0 / 95%");
  assert.throws(()=>context.parseGPU(header+"\nt,0,Mock,140,40,100,50,75"));
  assert.throws(()=>context.parseGPU("wrong,columns"));
});
test("trainer history distinguishes evaluation and training loss",()=>{
  const rows=context.parseTrainer(JSON.stringify({log_history:[{step:2,loss:0.4},{step:2,eval_loss:0.6}]}));
  assert.equal(rows[0][2],0.4);
  assert.equal(rows[1][2],"—");
  assert.equal(rows[1][3],0.6);
  assert.throws(()=>context.parseTrainer('{"log_history":[]}'));
});
test("each proposed study has its own research question, source and measurable draft",()=>{
  const gaps=vm.runInContext('reportedExperiments["oa-W7125915072"].gaps',context);
  assert.equal(new Set(gaps.map(g=>g.key)).size,gaps.length);
  for(const g of gaps){
    assert.ok(g.evidence.length && g.related.length && g.limitation);
    assert.ok(context.gapDraft(g).includes(g.measure));
  }
});
test("Table 5 comparison isolates instruction following without mixing training tasks",()=>{
  assert.deepEqual(Array.from(context.retentionDelta(0,2)),[0.32,-7.5,-59/60]);
  for(const idea of vm.runInContext("sdftProposals",context)){
    const draft=context.gapDraft(idea);
    for(const field of ["hypothesis","test","measure","stop"]) assert.ok(draft.includes(idea[field]));
  }
});
