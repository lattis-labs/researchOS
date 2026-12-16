"use strict";
/* Sharing and discussion for conference calls and papers.
   Comments are GitHub issue comments, one issue per item, so the thread also lives in the repository. */

window.RS.community = {
  /* Repository whose issues hold the discussions. */
  repo: "lattis-labs/researchOS",
  /* Optional group invite, for example "https://chat.whatsapp.com/…". Anyone who can open this site can use it to join. */
  whatsappGroup: "",
  /* Public address of this site, for links in shared messages. Left empty, links are added only when the site is not running on localhost. */
  siteUrl: "",
};

const TEAM = window.RS.community;
const GH_API = "https://api.github.com";
const GH_REPO = "https://github.com/" + TEAM.repo;
const threadMark = key => `<!-- researchos:${key} -->`;

/* ---------- Items ---------- */
const allVenues = () => [...R.venues.open, ...R.venues.expected, ...R.venues.rolling];
function shareItem(key) {
  const [kind, id] = [key.slice(0, key.indexOf("/")), key.slice(key.indexOf("/") + 1)];
  if (kind === "papers") {
    const p = papers[id];
    return p && {title: p.title, url: p.url, lines: [`${firstAuthor(p)}, ${venue(p)}, ${showDate(p)}`, p.citations != null && plural(p.citations, "citation")]};
  }
  if (kind === "researchers") {
    const r = findPerson(id);
    return r && {title: `${r.name}, research profile`, url: profileLink(r)[1], lines: [r.institution, r.areas.length && `Research areas: ${r.areas.map(t => topics[t].name).join(", ")}`, r.works.length && plural(r.works.length, r.team ? "work" : "paper in the catalog")]};
  }
  if (kind === "reviewers") {
    const c = R.reviewers.calls.find(x => x.id === id);
    return c && {title: `Call for reviewers: ${c.name}`, url: c.url, lines: [`${c.role}. ${c.scope}`, `Looking for: ${c.needs}`, c.when, `Sign up: ${c.apply}`]};
  }
  const v = allVenues().find(x => x.id === id);
  if (!v) return null;
  const full = d => day(d, {weekday: "short", month: "short", day: "numeric", year: "numeric"});
  const cutoff = v.cutoffUnknown ? " (cutoff time not stated)" : ", 23:59 Anywhere on Earth";
  return {title: v.name, url: v.url, lines: v.steps ? [
    ...v.steps.filter(([, d]) => closes(d) > Date.now()).map(([what, d]) => `${what}: ${full(d)}${v.suggested ? " (suggested)" : cutoff}`),
    [v.short && `Short paper${v.short === true ? "" : ", " + v.short}`, `${v.place}, ${v.dates}`].filter(Boolean).join(". "), v.note] : [v.scope, v.known]};
}
function siteLink(key) {
  const local = ["localhost", "127.0.0.1", "[::1]", ""].includes(location.hostname);
  const base = TEAM.siteUrl || (local ? "" : location.origin + location.pathname);
  return base && base.split("#")[0] + "#" + key;
}
const shareText = key => { const i = shareItem(key), site = siteLink(key); return [i.title, ...i.lines.filter(Boolean), "", i.url, site && `In ResearchOS: ${site}`].filter(x => x !== false && x !== undefined && x !== "" || x === "").join("\n").trim(); };

const ICON = {
  share: "M10 12.5V3M6.5 6 10 2.8 13.5 6M5 9H3.5v8h13V9H15",
  talk: "M3.5 4h13v9.5H9L5.5 16.5v-3h-2z",
};
const icon = name => `<svg viewBox="0 0 20 20" width="17" height="17" aria-hidden="true"><path d="${ICON[name]}"/></svg>`;
/* The toolbar under a call or paper. The thread opens in the element that follows it. */
function social(key) {
  const name = esc(shareItem(key)?.title || "");
  return `<div class="social" data-key="${esc(key)}">
    <a class="soc" href="https://wa.me/?text=${esc(encodeURIComponent(shareText(key)))}" target="_blank" rel="noopener" aria-label="Send ${name} on WhatsApp">WhatsApp</a>
    <button class="soc" data-social="share" aria-label="Share ${name}">${icon("share")}Share</button>
    <button class="soc" data-social="talk" aria-expanded="false" aria-label="Discuss ${name}">${icon("talk")}Discuss<span class="soc-n"></span></button>
  </div><section class="thread" data-thread="${esc(key)}" aria-label="Discussion of ${name}" hidden></section>`;
}
const groupLink = () => /^https:\/\/chat\.whatsapp\.com\/[\w-]+/.test(TEAM.whatsappGroup) ? `<a class="btn" href="${esc(TEAM.whatsappGroup)}" target="_blank" rel="noopener">Join the WhatsApp group</a>` : "";

async function copyText(text) {
  try { await navigator.clipboard.writeText(text); toast("Copied. Paste it anywhere."); }
  catch { openDialog("Copy", `<div class="form"><h2>Copy this</h2><textarea class="field" rows="8" readonly>${esc(text)}</textarea><div class="actions"><button class="btn" data-action="close">Close</button></div></div>`); $("#dialog textarea").select(); }
}
async function share(key) {
  const text = shareText(key);
  if (!navigator.share) return copyText(text);
  try { await navigator.share({title: shareItem(key).title, text}); }
  catch (e) { if (e.name !== "AbortError") copyText(text); }
}

/* ---------- GitHub ---------- */
const TOKEN = "rs:github-token";
const store = where => { try { return window[where].getItem(TOKEN); } catch { return null; } };
const gh = {token: store("sessionStorage") || store("localStorage") || "", user: "", issues: null, drafts: {}};
class GitHubError extends Error { constructor(status, message) { super(message); this.status = status; } }
/* The token is sent to api.github.com and nowhere else. */
async function github(path, body, token = gh.token, method = body ? "POST" : "GET") {
  let r;
  try {
    r = await fetch(GH_API + path, {method, cache: "no-store", referrerPolicy: "no-referrer", body: body && JSON.stringify(body),
      headers: {Accept: "application/vnd.github+json", ...(token && {Authorization: "Bearer " + token})}});
  } catch { throw new GitHubError(0, "GitHub could not be reached. Check your connection and try again."); }
  if (r.ok) return r.json();
  const limited = r.status === 429 || r.headers.get("x-ratelimit-remaining") === "0";
  throw new GitHubError(r.status, limited ? "GitHub's request limit was reached. Try again in a few minutes."
    : r.status === 401 ? "GitHub rejected this token. It may have expired."
    : r.status === 403 ? "This token is not allowed to do that. It needs Issues access, read and write."
    : r.status === 404 ? "This token or account cannot see the repository."
    : r.status === 410 ? "Issues are turned off for this repository." : `GitHub returned an error (${r.status}).`);
}
async function loadIssues(fresh) {
  if (gh.issues && !fresh) return gh.issues;
  const all = [];
  for (let page = 1; page <= 5; page++) {
    const rows = await github(`/repos/${TEAM.repo}/issues?state=all&sort=created&direction=asc&per_page=100&page=${page}`);
    all.push(...rows.filter(i => !i.pull_request));
    if (rows.length < 100) break;
  }
  return gh.issues = all;
}
const issueFor = key => gh.issues?.find(i => i.body?.includes(threadMark(key)));
/* A thread started on github.com can open with a message above the divider. */
const opening = issue => (issue.body || "").replace(/\r/g, "").split("\n---\n")[0].replace(/<!--[\s\S]*?-->/g, "").trim();
const issueBody = (key, message = "") => `${message}\n\n---\nDiscussion of **${shareItem(key).title}** in ResearchOS.\n${shareItem(key).url}\n${threadMark(key)}\n`;
const newIssueUrl = key => `${GH_REPO}/issues/new?title=${encodeURIComponent("Discuss: " + shareItem(key).title)}&body=${encodeURIComponent(issueBody(key))}`;

function showCounts() {
  document.querySelectorAll(".social").forEach(el => {
    const i = issueFor(el.dataset.key), n = i ? i.comments + (opening(i) ? 1 : 0) : 0;
    el.querySelector(".soc-n").textContent = n || "";
  });
}
/* Comments are shown as plain text. Only web addresses become links. */
const commentText = t => esc(t.replace(/<!--[\s\S]*?-->/g, "").trim()).replace(/https?:\/\/[^\s<]+[^\s<.,;:!?)]/g, u => /&(?:quot|#39|lt|gt);/.test(u) ? u : `<a href="${u}" target="_blank" rel="noopener nofollow">${u}</a>`);
const comment = c => `<li><p class="who"><b>${esc(c.user?.login || "Deleted account")}</b> ${esc(stamp(c.created_at))}</p><p class="said">${commentText(c.body || "")}</p></li>`;

async function drawThread(key, fresh) {
  const box = document.querySelector(`[data-thread="${CSS.escape(key)}"]`);
  if (!box || box.hidden) return;
  if (!box.innerHTML) box.innerHTML = '<p class="mute" role="status">Loading the discussion…</p>';
  try {
    await loadIssues(fresh);
    const issue = issueFor(key);
    const replies = issue?.comments ? await github(`/repos/${TEAM.repo}/issues/${issue.number}/comments?per_page=100`) : [];
    const rows = [...(issue && opening(issue) ? [{...issue, body: opening(issue)}] : []), ...replies];
    showCounts();
    box.innerHTML = `${rows.length ? `<ol>${each(rows, comment)}</ol>` : '<p class="mute">No comments yet. Start the discussion.</p>'}
      ${issue && issue.comments > 100 ? '<p class="mute">Showing the first 100 comments.</p>' : ""}
      ${gh.token ? `<form data-post="${esc(key)}"><textarea class="field" rows="3" aria-label="Your comment" placeholder="Add a comment" required>${esc(gh.drafts[key] || "")}</textarea><div class="actions"><button class="btn main" type="submit">Post comment</button>${issue ? out(issue.html_url, "Open on GitHub") : ""}<button class="link" type="button" data-social="disconnect">Disconnect GitHub</button></div><p class="problem" role="alert"></p></form>`
        : `<div class="actions"><button class="btn main" data-social="connect">Connect GitHub to reply</button>${out(issue ? issue.html_url : newIssueUrl(key), "Reply on GitHub")}</div>`}`;
  } catch (e) {
    const lost = e.status === 404 || e.status === 401;
    box.innerHTML = `<p>${lost && !gh.token ? `Comments are kept in the private GitHub repository <b>${esc(TEAM.repo)}</b>. Connect your GitHub account to read and reply here.` : esc(e.message)}</p>
      <div class="actions">${lost ? `<button class="btn main" data-social="connect">Connect GitHub</button>` : `<button class="btn" data-social="retry">Try again</button>`}${out(newIssueUrl(key), "Start on GitHub")}</div>`;
  }
}
async function postComment(form) {
  const key = form.dataset.post, text = form.querySelector("textarea").value.trim(), button = form.querySelector("[type=submit]"), problem = form.querySelector(".problem");
  if (!text) return;
  button.disabled = true;
  problem.textContent = "";
  try {
    /* Look again first, in case a teammate has just started this thread. */
    await loadIssues(true);
    const issue = issueFor(key);
    if (issue) { await github(`/repos/${TEAM.repo}/issues/${issue.number}/comments`, {body: text}); issue.comments++; }
    else gh.issues.push(await github(`/repos/${TEAM.repo}/issues`, {title: "Discuss: " + shareItem(key).title, body: issueBody(key, text)}));
    delete gh.drafts[key];
    toast("Comment posted to GitHub.");
    drawThread(key);
  } catch (e) { problem.textContent = e.message + " Your comment is still here."; button.disabled = false; }
}

let connectFor = "";
function connectDialog(key = "") {
  connectFor = key;
  const [owner] = TEAM.repo.split("/");
  openDialog("Connect GitHub", `<form class="form" id="connectForm"><h2>Connect GitHub</h2>
    <p class="mute">Read and post comments here as yourself. Everyone in the discussion needs access to ${esc(TEAM.repo)}.</p>
    <ol class="steps"><li><span>${out("https://github.com/settings/personal-access-tokens/new", "Create a fine-grained token")} on GitHub.</span></li>
      <li><span>Set the resource owner to <b>${esc(owner)}</b> and select only <b>${esc(TEAM.repo.split("/")[1])}</b>.</span></li>
      <li><span>Under repository permissions, set <b>Issues</b> to <b>Read and write</b>. Leave everything else off.</span></li></ol>
    <label>Token<input class="field" type="password" id="ghToken" autocomplete="off" spellcheck="false" required></label>
    <label class="check"><input type="checkbox" id="ghKeep"><span>Keep me connected on this device</span></label>
    <p class="mute small">The token stays in this browser and is sent only to GitHub. Without the box ticked it is forgotten when you close the tab. Do not tick it on a shared computer.</p>
    <p class="problem" role="alert"></p>
    <div class="actions"><button class="btn main" type="submit">Connect</button><button class="btn" type="button" data-action="close">Cancel</button></div></form>`);
}
async function connect(form) {
  const token = form.querySelector("#ghToken").value.trim(), problem = form.querySelector(".problem"), button = form.querySelector("[type=submit]");
  button.disabled = true;
  problem.textContent = "";
  try {
    const user = await github("/user", null, token);
    await github(`/repos/${TEAM.repo}/issues?per_page=1`, null, token);
    disconnect();
    Object.assign(gh, {token, user: user.login});
    try { window[form.querySelector("#ghKeep").checked ? "localStorage" : "sessionStorage"].setItem(TOKEN, token); } catch {}
    $("#dialog").close();
    toast(`Connected as ${user.login}.`);
    startCommunity();
    startTracker();
    document.querySelectorAll(".thread:not([hidden])").forEach(t => drawThread(t.dataset.thread));
  } catch (e) { problem.textContent = e.message; button.disabled = false; }
}
function disconnect() {
  Object.assign(gh, {token: "", user: "", issues: null});
  for (const where of ["localStorage", "sessionStorage"]) try { window[where].removeItem(TOKEN); } catch {}
}

/* ---------- Page hooks ---------- */
function toggleThread(key, open) {
  const bar = document.querySelector(`.social[data-key="${CSS.escape(key)}"]`), box = document.querySelector(`[data-thread="${CSS.escape(key)}"]`);
  if (!box) return;
  box.hidden = open === undefined ? !box.hidden : !open;
  bar.querySelector("[data-social=talk]").setAttribute("aria-expanded", !box.hidden);
  if (!box.hidden) drawThread(key);
}
/* Runs after every render: fills in comment counts and scrolls to a linked call. */
function startCommunity() {
  if (gh.token && $(".social")) loadIssues().then(showCounts).catch(() => {});
  const {page, id} = route();
  if (!["venues", "reviewers"].includes(page) || !id) return;
  const show = () => setTimeout(() => {
    const row = document.getElementById("call-" + id);
    if (!row) return toast("That call is closed or no longer listed.");
    row.classList.add("linked");
    row.scrollIntoView({block: "center"});
  }, 30);
  /* On first load, wait until the browser has restored its own scroll position. */
  if (document.readyState === "complete") show(); else window.addEventListener("load", show, {once: true});
}
document.addEventListener("click", e => {
  const b = e.target.closest("[data-social]");
  if (!b) return;
  const key = b.closest("[data-key]")?.dataset.key || b.closest("[data-thread]")?.dataset.thread, act = b.dataset.social;
  if (act === "share") share(key);
  if (act === "talk") toggleThread(key);
  if (act === "retry") drawThread(key, true);
  if (act === "connect") connectDialog(key);
  if (act === "disconnect") { disconnect(); toast("GitHub disconnected from this browser."); showCounts(); startTracker(); document.querySelectorAll(".thread:not([hidden])").forEach(t => drawThread(t.dataset.thread)); }
});
document.addEventListener("input", e => { const f = e.target.closest("[data-post]"); if (f) gh.drafts[f.dataset.post] = e.target.value; });
document.addEventListener("submit", e => {
  if (e.target.id === "connectForm") { e.preventDefault(); connect(e.target); }
  if (e.target.dataset.post) { e.preventDefault(); postComment(e.target); }
});
