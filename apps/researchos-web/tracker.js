"use strict";
/* Submission plans: papers a team member intends to submit, with a target call and a status.
   Each plan is a GitHub issue in the team repository, so everyone with access sees one tracker.
   Status and target changes are also posted as issue comments, which keeps a dated history. */

const PLAN_STAGES = [
  ["Idea", "planning"], ["Drafting", "planning"], ["Internal review", "planning"], ["Ready to submit", "planning"],
  ["Submitted", "submitted"], ["Under review", "submitted"],
  ["Accepted", "decided"], ["Rejected", "decided"], ["Withdrawn", "decided"],
];
const PLAN_STATUSES = PLAN_STAGES.map(([s]) => s);
const stageOf = s => (PLAN_STAGES.find(([x]) => x === s) || PLAN_STAGES[0])[1];
const PLAN_RE = /<!-- researchos-plan (\{[\s\S]*?\}) -->/;
/* The plan's JSON sits inside an HTML comment, so "--" is escaped. It can only occur inside strings. */
const planJson = plan => JSON.stringify(plan).replace(/--/g, "-\\u002d");
const PLAN_FIELDS = ["researcher", "researcherName", "title", "abstract", "topics", "status", "venue", "created"];
const planOnly = p => Object.fromEntries(PLAN_FIELDS.map(k => [k, p[k]]));
const tracker = {plans: null};

function readPlan(issue) {
  const m = issue.body?.match(PLAN_RE);
  if (!m) return null;
  try { return {...JSON.parse(m[1]), number: issue.number, url: issue.html_url, updated: issue.updated_at}; } catch { return null; }
}
async function loadPlans(fresh) {
  if (tracker.plans && !fresh) return tracker.plans;
  const issues = await loadIssues(fresh);
  return tracker.plans = issues.map(readPlan).filter(Boolean).sort((a, b) => b.updated.localeCompare(a.updated));
}
const planByNumber = n => tracker.plans?.find(p => p.number === Number(n));

/* ---------- Calls ---------- */
const callById = id => allVenues().find(v => v.id === id);
const targetDue = plan => { const v = callById(plan.venue); return v?.steps ? paperDue(v) : ""; };
const callWhen = ({status, v}) => status === "open" ? `${day(nextStep(v)[1])}, ${daysLeft(nextStep(v)[1]).toLowerCase()}` : status === "expected" ? "dates not announced" : "rolling";
/* Calls that fit a planned paper. Most relevant first: how many of the paper's areas the call covers, plus a keyword match,
   then the narrowest scope (one area beats all of NLP, which beats every area). `keyword` is the text that matched, if any. */
function suggestCalls(plan) {
  const p = {title: plan.title || "", summary: plan.abstract || "", topics: plan.topics || []};
  if (!p.title && !p.summary && !p.topics.length) return [];
  const breadth = v => { const r = VENUE_FIT[v.id]; return !r.topics && !r.re ? 99 : r.topics ? r.topics.length : 1; };
  const score = v => {
    const r = VENUE_FIT[v.id], areas = (r.topics || []).filter(t => p.topics.includes(t));
    const keyword = r.re?.exec(p.title + " " + p.summary)?.[0] || "";
    return {areas, keyword, relevance: areas.length + (keyword ? 1 : 0)};
  };
  return callList().filter(([, v]) => fitsVenue(v, p)).map(([status, v]) => ({status, v, breadth: breadth(v), ...score(v)}))
    .sort((a, b) => b.relevance - a.relevance || a.breadth - b.breadth || CALL_ORDER[a.status] - CALL_ORDER[b.status] || !!a.v.workshop - !!b.v.workshop ||
      (a.status === "open" ? closes(nextStep(a.v)[1]) - closes(nextStep(b.v)[1]) : 0));
}
function dueText(plan) {
  const due = targetDue(plan);
  if (!plan.venue) return "No target call yet";
  if (!due) return "Deadline not announced";
  if (stageOf(plan.status) !== "planning") return `Paper was due ${day(due)}`;
  return closes(due) < Date.now() ? `Deadline passed on ${day(due)}` : `Paper due ${day(due)}, ${daysLeft(due).toLowerCase()}`;
}
/* In preparation with the deadline passed or under two weeks away. */
const urgent = plan => { const due = targetDue(plan); return !!due && stageOf(plan.status) === "planning" && closes(due) - Date.now() < 14 * DAY; };

/* ---------- Views ---------- */
const statusPicker = plan => `<select class="field status-pick ${stageOf(plan.status)}" data-plan-status="${plan.number}" aria-label="Status of ${esc(plan.title)}">${each(PLAN_STATUSES, s => `<option${s === plan.status ? " selected" : ""}>${s}</option>`)}</select>`;
function planCard(plan) {
  const v = callById(plan.venue);
  const ideas = stageOf(plan.status) === "planning" ? suggestCalls(plan).filter(x => x.v.id !== plan.venue).slice(0, 4) : [];
  return `<article class="plan">
    <div class="plan-head"><h3>${esc(plan.title)}</h3>${statusPicker(plan)}</div>
    <p class="small"><b>${v ? esc(v.name) : "No target call"}</b> · <span class="${urgent(plan) ? "warn" : "mute"}">${esc(dueText(plan))}</span></p>
    ${plan.topics?.length ? `<p class="small mute">${esc(plan.topics.map(t => topics[t]?.name || t).join(", "))}</p>` : ""}
    ${plan.abstract ? `<p class="plan-abstract">${esc(plan.abstract)}</p>` : ""}
    ${ideas.length ? `<div class="plan-sugg"><p class="small mute">${v ? "Other calls that fit" : "Suggested calls"}</p>${each(ideas, s => `<div><span>${esc(s.v.name)} <span class="mute small">${esc(callWhen(s))}</span></span><button class="link" data-plan="target" data-number="${plan.number}" data-venue="${esc(s.v.id)}">Set as target</button></div>`)}</div>` : ""}
    <div class="actions"><button class="btn" data-plan="edit" data-number="${plan.number}">Edit</button>${out(plan.url, "History on GitHub")}<span class="mute small">Updated ${esc(stamp(plan.updated))}</span></div>
  </article>`;
}
function planTables(plans) {
  if (!plans.length) return empty("No plans yet. Add the first paper the team intends to submit.");
  const byDue = (a, b) => (targetDue(a) || "9999").localeCompare(targetDue(b) || "9999");
  return each([["planning", "In preparation"], ["submitted", "Submitted"], ["decided", "Decided"]], ([stage, name]) => {
    const rows = plans.filter(p => stageOf(p.status) === stage).sort(byDue);
    return rows.length ? section(name, `<table class="tbl plans"><thead><tr><th>Paper</th><th>Researcher</th><th>Target call</th><th>Deadline</th><th class="r">Status</th></tr></thead><tbody>${each(rows, p => `<tr>
      <td>${out(p.url, p.title, "name")}</td><td data-l="Researcher">${showResearchers ? link("researchers/" + p.researcher, p.researcherName) : esc(p.researcherName)}</td>
      <td data-l="Target">${esc(callById(p.venue)?.name || "Not chosen")}</td><td data-l="Deadline" class="${urgent(p) ? "warn" : ""}">${esc(dueText(p))}</td>
      <td class="r" data-l="Status">${statusPicker(p)}</td></tr>`)}</tbody></table>`, `<span class="num">${rows.length}</span>`) : "";
  });
}
async function drawPlans(box) {
  const id = box.dataset.plans;
  if (!gh.token) {
    box.innerHTML = `<p>Plans are kept as issues in the private GitHub repository <b>${esc(TEAM.repo)}</b>, so the whole team sees the same list. Connect GitHub to see and add plans.</p><div class="actions"><button class="btn" data-social="connect">Connect GitHub</button></div>`;
    return;
  }
  if (!box.innerHTML || !tracker.plans) box.innerHTML = '<p class="mute" role="status">Loading plans…</p>';
  try {
    const plans = await loadPlans();
    const mine = plans.filter(p => !id || p.researcher === id);
    box.innerHTML = id ? (mine.length ? each(mine.sort((a, b) => PLAN_STATUSES.indexOf(a.status) - PLAN_STATUSES.indexOf(b.status)), planCard) : empty("No planned submissions yet. Add a paper to get suggested calls and track it.")) : planTables(mine);
  } catch (e) {
    box.innerHTML = `<p class="warn">${esc(e.message)}</p><div class="actions"><button class="btn" data-plan="retry">Try again</button></div>`;
  }
}
/* Runs after every render. */
function startTracker() { document.querySelectorAll("[data-plans]").forEach(drawPlans); }
function submissionSeed(plan){
  const areas=plan.paperIds.flatMap(id=>experimentSource(id)?.topics || []);
  return {title:plan.title,topics:[...new Set(areas)].filter(id=>topics[id])};
}
function trackerPage() {
  const id=route().query.get("experiment");
  const plan=id && experimentPlans().find(p=>p.id===id);
  if(id && !plan)return empty("This experiment is unavailable in this browser.",link("experiments","My experiments"));
  const seed=plan && submissionSeed(plan);
  const matches=plan && suggestCalls(seed).filter(x=>x.relevance>0).slice(0,3);
  const review=plan ? researchTrail("tracker",plan.ideaId && ideation.find(plan.ideaId),plan)+
    `<aside class="research-resume"><div><small>Local experiment · ${esc(plan.stage)}</small><strong>${esc(plan.title)}</strong></div>
      <button class="btn main" data-plan="new" data-experiment="${esc(id)}">Review submission plan</button></aside>
      <p>Only the title and research areas are copied into the form. Adding the plan shares it with your GitHub team. Conference submission is separate.</p>
      ${matches.length?section("Suggested calls",each(matches,x=>`<div class="research-resume"><div><strong>${esc(x.v.name)}</strong><small>${esc(callWhen(x))} · ${esc([...x.areas.map(id=>topics[id]?.name),x.keyword].filter(Boolean).join(", "))}</small></div>
        <button class="btn" data-plan="new" data-experiment="${esc(id)}" data-venue="${esc(x.v.id)}">Review with this call</button></div>`)):""}
      <h2>Team plans</h2>` : "";
  return submitTabs("tracker") + head("Submission tracker","Track target calls, deadlines and decisions with your team.",
    plan?"":`<button class="btn main" data-plan="new">Add a paper</button>`) + review + `<div data-plans=""></div>`;
}

/* ---------- Editing ---------- */
function venueOptions(plan) {
  const fits = suggestCalls(plan), ids = new Set(fits.map(x => x.v.id));
  const rest = callList().filter(([, v]) => !ids.has(v.id)).map(([status, v]) => ({status, v}));
  const option = x => `<option value="${esc(x.v.id)}"${x.v.id === plan.venue ? " selected" : ""}>${esc(x.v.name)} · ${esc(callWhen(x))}</option>`;
  const kept = plan.venue && !callList().some(([, v]) => v.id === plan.venue) && callById(plan.venue);
  return `<option value="">Not chosen yet</option>${kept ? `<option value="${esc(kept.id)}" selected>${esc(kept.name)} · closed</option>` : ""}` +
    (fits.length ? `<optgroup label="Suggested for this paper">${each(fits, option)}</optgroup>` : "") + `<optgroup label="${fits.length ? "Other calls" : "All calls"}">${each(rest, option)}</optgroup>`;
}
const formPlan = f => ({researcher: f.elements.researcher.value, title: f.elements.title.value.trim(), abstract: f.elements.abstract.value.trim(),
  topics: [...f.querySelectorAll("[name=topics]:checked")].map(x => x.value), status: f.elements.status.value, venue: f.elements.venue.value});
function planDialog(plan) {
  if (!plan) return;
  openDialog(plan.number ? "Edit plan" : "Add a paper", `<form class="form plan-form" id="planForm" data-number="${plan.number || ""}">
    <h2>${plan.number ? "Edit plan" : "Add a paper you plan to submit"}</h2>
    <label>Researcher<select class="field" name="researcher">${each(teamPeople, r => `<option value="${esc(r.id)}"${r.id === plan.researcher ? " selected" : ""}>${esc(r.name)}</option>`)}</select></label>
    <label>Working title<input class="field" name="title" required value="${esc(plan.title)}" autocomplete="off"></label>
    <label>Abstract or short description<textarea class="field" name="abstract" rows="4" placeholder="What the paper does and finds. Used to suggest calls.">${esc(plan.abstract)}</textarea></label>
    <fieldset class="area-checks"><legend>Research areas</legend>${each(R.topics, t => `<label class="check"><input type="checkbox" name="topics" value="${esc(t.id)}"${plan.topics.includes(t.id) ? " checked" : ""}><span>${esc(t.name)}</span></label>`)}</fieldset>
    <div class="half"><label>Status<select class="field" name="status">${each(PLAN_STATUSES, s => `<option${s === plan.status ? " selected" : ""}>${s}</option>`)}</select></label>
    <label>Target call<select class="field" name="venue">${venueOptions(plan)}</select></label></div>
    <p class="mute small">Suggestions match the call's scope to the areas, title and abstract. Confirm scope, eligibility and format in the call.</p>
    <p class="problem" role="alert"></p>
    ${plan.local?'<p class="small">Adding a plan creates a shared GitHub issue. Close this preview and connect GitHub first if you are signed out.</p>':""}
    <div class="actions"><button class="btn main" type="submit" ${!gh.token?"disabled":""}>${plan.number ? "Save changes" : "Add plan"}</button><button class="btn" type="button" data-action="close">Cancel</button></div></form>`);
}
function changeNote(old, plan) {
  const name = id => callById(id)?.name || "none";
  const lines = [old.status !== plan.status && `Status: ${old.status} → ${plan.status}`, old.venue !== plan.venue && `Target: ${name(old.venue)} → ${name(plan.venue)}`].filter(Boolean);
  return lines.length ? lines.join("\n") + `\n\n_Updated in ResearchOS by ${gh.user || "a teammate"}._` : "";
}
async function writePlan(plan, old) {
  const body = planBody(plan), title = "Submission plan: " + plan.title;
  /* A token kept from an earlier visit has no name yet. The history notes say who made each change. */
  if (!gh.user) gh.user = (await github("/user").catch(() => ({}))).login || "";
  if (!old) return github(`/repos/${TEAM.repo}/issues`, {title, body});
  await github(`/repos/${TEAM.repo}/issues/${old.number}`, {title, body, state: stageOf(plan.status) === "decided" ? "closed" : "open"}, undefined, "PATCH");
  const note = changeNote(old, plan);
  if (note) await github(`/repos/${TEAM.repo}/issues/${old.number}/comments`, {body: note});
}
function planBody(plan) {
  const v = callById(plan.venue), due = targetDue(plan);
  return [`**Researcher:** ${plan.researcherName}`, `**Status:** ${plan.status}`,
    `**Target call:** ${v ? v.name + (due ? `, paper due ${day(due, {dateStyle: "medium"})}` : "") : "Not chosen yet"}`,
    `**Areas:** ${plan.topics.map(t => topics[t]?.name || t).join(", ") || "None selected"}`,
    "", plan.abstract || "_No abstract yet._", "", "---", "Submission plan tracked in ResearchOS. Edit it there so the tracker stays in sync.",
    `<!-- researchos-plan ${planJson(plan)} -->`, ""].join("\n");
}
async function savePlan(form) {
  const button = form.querySelector("[type=submit]"), problem = form.querySelector(".problem");
  if(button.disabled || !gh.token)return;
  const data = formPlan(form), old = planByNumber(form.dataset.number);
  if(form.dataset.number && !old){
    problem.textContent="This team plan is unavailable. Reload the tracker before editing.";
    return;
  }
  const plan = {...data, researcherName: findPerson(data.researcher)?.name || data.researcher, created: old?.created || new Date().toISOString().slice(0, 10)};
  button.disabled = true;
  problem.textContent = "";
  try {
    await writePlan(plan, old);
  } catch (e) {
    problem.textContent=e.message+" Check the team tracker before retrying.";
    button.disabled=false;
    return;
  }
  if(form.isConnected)$("#dialog").close();
  tracker.plans=null;
  try{
    await loadPlans(true);
    toast(old ? "Plan updated for the team." : "Plan added. The team can see it now.");
  }catch{
    toast("Saved on GitHub. Refresh the tracker to see the updated list.");
  }
  startTracker();
}
async function updatePlan(number, change) {
  const old = planByNumber(number);
  if (!old) return;
  try {
    await writePlan({...planOnly(old), ...change}, old);
    await loadPlans(true);
    toast(change.status ? `Status set to ${change.status.toLowerCase()}.` : "Target call updated.");
  } catch (e) { toast(e.message); }
  startTracker();
}

document.addEventListener("click", e => {
  const b = e.target.closest("[data-plan]");
  if (!b) return;
  const act = b.dataset.plan;
  if (act === "new") {
    const experiment=b.dataset.experiment && experimentPlans().find(p=>p.id===b.dataset.experiment);
    if(experiment)return planDialog({...submissionSeed(experiment),abstract:"",status:"Idea",venue:b.dataset.venue || "",local:true});
    if (!gh.token) return connectDialog();
    const r = findPerson(b.dataset.researcher) || teamPeople[0];
    planDialog({researcher: r?.id, title: "", abstract: "", topics: r?.areas || [], status: "Idea", venue: ""});
  }
  if (act === "edit") planDialog(planByNumber(b.dataset.number));
  if (act === "target") updatePlan(b.dataset.number, {venue: b.dataset.venue});
  if (act === "retry") { tracker.plans = null; startTracker(); }
});
document.addEventListener("change", e => { if (e.target.dataset.planStatus) updatePlan(e.target.dataset.planStatus, {status: e.target.value}); });
/* Suggestions follow the title, abstract and areas as they are typed. */
document.addEventListener("input", e => {
  const f = e.target.closest("#planForm");
  if (!f || !["title", "abstract", "topics"].includes(e.target.name)) return;
  f.elements.venue.innerHTML = venueOptions(formPlan(f));
});
document.addEventListener("submit", e => { if (e.target.id === "planForm") { e.preventDefault(); savePlan(e.target); } });
