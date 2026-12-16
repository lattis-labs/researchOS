"use strict";
const gpuFields=["timestamp","index","name","utilization.gpu","memory.used","memory.total","temperature.gpu","power.draw"];
function gpuCaptureHelp(){
  return `<pre class="gpu-command">nvidia-smi --query-gpu=${gpuFields.join(",")} --format=csv,nounits -l 5 -f gpu.csv</pre>
    ${out("https://docs.nvidia.com/deploy/nvidia-smi/index.html","NVIDIA command reference")}`;
}
function logStats(values,unit=""){
  const xs=values.filter(Number.isFinite);
  if(!xs.length) return "—";
  const avg=xs.reduce((a,b)=>a+b,0)/xs.length;
  return avg.toFixed(1)+" / "+xs.reduce((a,b)=>Math.max(a,b))+unit;
}
function parseGPU(text){
  const lines=text.trim().split(/\r?\n/);
  const columns=lines.shift().split(",").map(s=>s.trim().split(" [")[0]);
  const positions=gpuFields.map(name=>columns.indexOf(name));
  const invalid="Use the NVIDIA CSV columns shown in the capture command.";
  if(positions.includes(-1)||!lines.length) throw Error(invalid);
  const groups=new Map();
  for(const line of lines){
    if(!line.trim()) continue;
    const fields=line.split(",").map(v=>v.trim());
    const [time,index,name,...samples]=positions.map(i=>fields[i]);
    if(fields.length!==columns.length || !time || !/^\d+$/.test(index) || !name) throw Error(invalid);
    const vals=samples.map(v=>/^(?:\[?N\/A\]?|\[Not Supported\])$/i.test(v)?null:Number(v));
    if(samples.includes("") || vals.some(Number.isNaN) || vals.some(n=>n!==null&&!Number.isFinite(n)) || vals[0]>100 || vals[0]<0) throw Error(invalid);
    if(!groups.has(index)) groups.set(index,{name,first:time,rows:[]});
    const gpu=groups.get(index);
    if(gpu.name!==name) throw Error(invalid);
    gpu.rows.push(vals);
    gpu.last=time;
  }
  return [...groups].map(([index,g])=>{
    const values=i=>g.rows.map(row=>row[i]);
    return ["GPU "+index+" · "+g.name,g.first+" → "+g.last,g.rows.length,logStats(values(0),"%"),logStats(values(1)," MiB"),logStats(values(3)," °C"),logStats(values(4)," W")];
  });
}
function parseTrainer(text){
  let history;
  try { history=JSON.parse(text)?.log_history; } catch {}
  if(!Array.isArray(history)) throw Error("Choose a Hugging Face trainer_state.json with log_history.");
  const rows=history.filter(r=>r && Number.isFinite(r.step) && ["loss","eval_loss","learning_rate","grad_norm"].some(k=>Number.isFinite(r[k])));
  if(!rows.length) throw Error("No step metrics were found in log_history.");
  return rows.map(r=>["step","epoch","loss","eval_loss","learning_rate","grad_norm"].map(k=>Number.isFinite(r[k])?r[k]:"—"));
}
function experimentLogPanel(id){
  return `<section class="experiment-logs" data-log-plan="${esc(id)}"><h2>Run logs</h2>
    <p class="mute">Attach an NVIDIA CSV or a Hugging Face trainer_state.json. Files are stored locally. Each import is saved separately.</p>
    <details><summary>Capture GPU samples every five seconds</summary>${gpuCaptureHelp()}</details>
    <label class="btn">Import run log<input type="file" accept=".csv,.json" id="experiment-file"></label>
    <p role="status"></p><div class="run-files"></div></section>`;
}
let logDatabase;
function logStore(){
  if (!logDatabase) logDatabase=new Promise((resolve,reject)=>{
    const request=indexedDB.open("rs-experiment-logs",1);
    request.onupgradeneeded=()=>request.result.createObjectStore("files",{keyPath:"key"}).createIndex("plan","plan");
    request.onsuccess=()=>resolve(request.result);
    request.onerror=()=>reject(request.error);
  });
  return logDatabase;
}
async function accessLogs(write,callback){
  const db=await logStore();
  return new Promise((resolve,reject)=>{
    const tx=db.transaction("files",write?"readwrite":"readonly");
    const req=callback(tx.objectStore("files"));
    tx.oncomplete=()=>resolve(req.result);
    tx.onabort=()=>reject(tx.error);
  });
}
function logTable(record){
  const gpu=record.kind==="GPU";
  const headings=gpu?["Device","Sample window","Samples","GPU use","Memory used","Temperature","Power"]:["Step","Epoch","Loss","Eval loss","Learning rate","Gradient norm"];
  const rows=gpu?parseGPU(record.text):parseTrainer(record.text);
  return `<article><b>${esc(record.name)}</b> · ${esc(stamp(record.created))}
    <p class="mute">${gpu?"Mean / peak from the imported samples. A dash means unavailable.":"Last "+Math.min(20,rows.length)+" of "+rows.length+" logged metric rows."}</p>
    <div class="training-grid" tabindex="0"><table><thead><tr>${each(headings,h=>`<th scope="col">${h}</th>`)}</tr></thead>
    <tbody>${each(gpu?rows:rows.slice(-20),r=>`<tr>${each(r,v=>`<td>${esc(v)}</td>`)}</tr>`)}</tbody></table></div>
    <div class="actions"><button class="link" data-export-log="${record.key}">Download original</button>
    ${workspace.active?"":`<button class="link" data-remove-log="${record.key}">Remove</button>`}</div></article>`;
}
async function startExperimentLogs(){
  const box=$("[data-log-plan]");
  if(!box) return;
  try{
    const files=workspace.active?workspace.rows("logs").filter(row=>row.plan===box.dataset.logPlan):await accessLogs(false,s=>s.index("plan").getAll(box.dataset.logPlan));
    box.querySelector(".run-files").innerHTML=each(files.sort((a,b)=>b.created-a.created),logTable);
    box.querySelector("[role=status]").textContent=files.length?"":"No logs attached yet.";
  } catch {box.querySelector("[role=status]").textContent="Unable to read local run logs in this browser.";}
}
document.addEventListener("change",async e=>{
  if(e.target.id!=="experiment-file") return;
  const file=e.target.files[0], box=e.target.closest("[data-log-plan]");
  if(!file) return;
  const status=box.querySelector("[role=status]");
  try{
    const gpu=/\.csv$/i.test(file.name);
    const text=await file.text();
    if(gpu) parseGPU(text); else parseTrainer(text);
    const record={key:crypto.randomUUID(),plan:box.dataset.logPlan,name:file.name,created:Date.now(),kind:gpu?"GPU":"Trainer",text};
    if(workspace.active)await workspace.save("logs",{...record,id:record.key,updated:record.created},null);
    else await accessLogs(true,s=>s.add(record));
    await startExperimentLogs();
  }catch(err){status.textContent=err.message || "Could not import this file.";}
  e.target.value="";
});
document.addEventListener("click",async e=>{
  const b=e.target.closest("[data-export-log],[data-remove-log]");
  if(!b) return;
  try{
    if(b.dataset.removeLog){
      if(!confirm("Remove this log from this browser?")) return;
      await accessLogs(true,s=>s.delete(b.dataset.removeLog));
      return startExperimentLogs();
    }
    const file=workspace.active?workspace.find("logs",b.dataset.exportLog):await accessLogs(false,s=>s.get(b.dataset.exportLog));
    const a=document.createElement("a");
    a.href=URL.createObjectURL(new Blob([file.text],{type:"text/plain"}));
    a.download=file.name;
    a.click();
    setTimeout(()=>URL.revokeObjectURL(a.href),10000);
  }catch{toast("Could not access the saved log.");}
});
