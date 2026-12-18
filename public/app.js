const $ = (selector) => document.querySelector(selector);
const $$ = (selector) => [...document.querySelectorAll(selector)];
let levels = [];
let toastTimer;
let participant = null;
let viewHistory = ["overview"];
let backGuardArmed = false;

function savedTeamName() {
  return participant?.teamName || "";
}

function updateParticipantProfile() {
  const teamName = savedTeamName();
  $("#participant-profile-name").textContent = teamName || "Your team";
  $("#participant-avatar").textContent = teamName
    ? teamName.split(/\s+/).slice(0, 2).map(part => part[0]).join("").toUpperCase()
    : "AA";
  $("#participant-profile-email").textContent = participant?.email || "Signed in participant";
  $("#teamName").value = teamName;
  if (!teamName) {
    $("#participant-submissions").textContent = "0";
    $("#participant-score").innerHTML = "— <small>points</small>";
    $("#participant-rank").textContent = "—";
  }
}

function toast(message) {
  const el = $("#toast");
  el.textContent = message;
  el.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove("show"), 2600);
}
function go(view, pushToHistory = true) {
  const current = $(".view.active")?.id?.replace(/^view-/, "") || "overview";
  if (pushToHistory && view !== current) viewHistory.push(view);
  $$(".view").forEach(el => el.classList.toggle("active", el.id === `view-${view}`));
  $$(".nav-item").forEach(el => el.classList.toggle("active", el.dataset.view === view));
  $("#crumb").textContent = ({overview:"Overview",levels:"Challenge levels",submit:"Submit an API",leaderboard:"Leaderboard"})[view] || "Overview";
  if (view === "leaderboard") loadLeaderboard();
  if (view === "submit") loadSubmissions();
  window.scrollTo({top:0,behavior:"smooth"});
}
$$(".nav-item").forEach(el => el.addEventListener("click", () => go(el.dataset.view)));
$$("[data-go]").forEach(el => el.addEventListener("click", () => go(el.dataset.go)));

function levelCard(level, detailed = false) {
  const locked = level.status === "locked";
  if (!detailed) return `<article class="level-card ${locked ? "" : "open"}" ${locked ? "" : `data-level-submit="${level.id}" style="cursor:pointer"`}><div class="level-top"><span class="level-num">LVL 0${level.id}</span><span class="level-state">${locked ? "LOCKED" : "OPEN"}</span></div><h3>${escapeHtml(level.title)}</h3><p>${escapeHtml(level.description)}</p><span class="card-arrow">${locked ? "↗" : "→"}</span></article>`;
  return `<article class="level-detail challenge-detail ${locked ? "locked" : ""}"><div class="level-big-num">0${level.id}</div><div><div class="challenge-type">${escapeHtml(level.type)} challenge · ${escapeHtml(level.difficulty)}</div><h3>${escapeHtml(level.title)}</h3><p>${escapeHtml(level.description)}</p><div class="challenge-brief"><b>QUESTION / SCENARIO</b><p class="challenge-pre">${escapeHtml(level.briefing)}</p></div><div class="challenge-brief deliverable-brief"><b>DELIVERABLE</b><p>${escapeHtml(level.deliverable)}</p></div><ul>${level.points.map(p=>`<li>${escapeHtml(p)}</li>`).join("")}</ul><div class="challenge-dataset"><b>DATASET</b> ${escapeHtml(level.dataset)}</div><div class="endpoint-list">${level.endpoints.map(e=>`<div class="endpoint"><span class="method">${escapeHtml(e.method)}</span>${escapeHtml(e.path)} <span style="color:#7585a1">— ${escapeHtml(e.purpose)}</span></div>`).join("")}</div></div><div class="level-side"><div class="unlock">${level.id === 5 ? "Final round" : `Unlock: ${level.unlockScore}+ pts`}</div><button class="btn ${locked ? "ghost" : "primary"}" ${locked ? "disabled" : `data-level-submit="${level.id}"`}>${locked ? "Locked" : "Start challenge →"}</button></div></article>`;
}
function renderActiveChallengeQuestion(levelId) {
  const target = $("#active-challenge-question");
  if (!target) return;
  const level = levels.find(x => x.id === Number(levelId));
  if (!level) { target.hidden = true; return; }
  target.hidden = false;
  target.innerHTML = `<div class="panel-heading"><div><div class="eyebrow">LEVEL 0${escapeHtml(level.id)} · ${escapeHtml(String(level.type || "api").toUpperCase())} · ${escapeHtml(level.difficulty)}</div><h3>${escapeHtml(level.title)}</h3></div><span class="tag open-tag">${level.status === "open" ? "OPEN" : "LOCKED"}</span></div>
    <p class="active-question-desc">${escapeHtml(level.description)}</p>
    <div class="challenge-brief"><b>QUESTION / PROBLEM STATEMENT</b><p class="challenge-pre">${escapeHtml(level.briefing)}</p></div>
    <div class="active-question-meta">
      <div class="challenge-brief deliverable-brief"><b>DELIVERABLE</b><p>${escapeHtml(level.deliverable)}</p></div>
      <div class="challenge-brief"><b>DATASET / INPUT</b><p>${escapeHtml(level.dataset)}</p></div>
    </div>`;
}
async function loadLevels() {
  try {
    const res = await fetch("/api/v1/levels");
    if (!res.ok) throw new Error("Level information is unavailable.");
    const json = await res.json();
    levels = json.data || [];
  } catch (error) {
    $("#overview-levels").innerHTML = `<p>${escapeHtml(error.message || "Unable to load challenge levels. Start the API server and refresh.")}</p>`;
    return;
  }
  $("#overview-levels").innerHTML = levels.map(l => levelCard(l)).join("");
  $("#all-levels").innerHTML = levels.map(l => levelCard(l, true)).join("");
  $("#levelId").innerHTML = levels.map(l => `<option value="${l.id}" ${l.status === "locked" ? "disabled" : ""}>Level 0${l.id} — ${l.title}${l.status === "locked" ? " (locked)" : ""}</option>`).join("");
  const firstOpen = levels.find(l => l.status === "open");
  if (firstOpen) $("#levelId").value = String(firstOpen.id);
  $("#levelId").dispatchEvent(new Event("change"));
  $$("[data-level-submit]").forEach(btn => btn.addEventListener("click", () => {
    $("#levelId").value = btn.dataset.levelSubmit;
    $("#levelId").dispatchEvent(new Event("change"));
    go("submit");
  }));
}
async function loadEventControls() {
  const banner = $("#submissionFreezeBanner");
  try {
    const response = await fetch("/api/v1/events/current");
    if (!response.ok) throw new Error("Could not load event controls.");
    const result = await response.json();
    const frozen = result.submissionsFrozen === true;
    banner.hidden = !frozen;
    banner.classList.remove("submission-freeze-error");
    $("#submission-form").classList.toggle("submission-form-frozen", frozen);
    $("#submission-form button[type='submit']").disabled = frozen;
  } catch {
    banner.hidden = false;
    banner.textContent = "Event submission status is unavailable. Submissions are disabled until the status can be confirmed.";
    banner.classList.add("submission-freeze-error");
    $("#submission-form").classList.add("submission-form-frozen");
    $("#submission-form button[type='submit']").disabled = true;
  }
}
function renderTeams(rows, target) {
  target.innerHTML = rows.length
    ? rows.map(row => `<div class="mini-leader-row"><span class="rank">#${row.rank}</span><div><div class="team-name">${escapeHtml(row.team)}</div><div class="team-meta">Level ${row.level} · ${escapeHtml(row.status)}</div></div><span class="team-score">${row.score}</span></div>`).join("")
    : `<div class="empty-state">No scores published yet.</div>`;
}
async function loadLeaderboard() {
  try {
    const res = await fetch("/api/v1/leaderboard");
    if (!res.ok) throw new Error("Leaderboard is unavailable.");
    const json = await res.json();
    const rows = json.data || [];
    renderTeams(rows.slice(0,5), $("#mini-leaderboard"));
    $("#leaderboard-body").innerHTML = rows.length
      ? rows.map(row => `<tr><td><span class="table-rank">#${row.rank}</span></td><td><b>${escapeHtml(row.team)}</b></td><td>Level ${row.level}</td><td><span class="table-score">${row.score}</span></td><td><span class="table-status">${escapeHtml(row.status)}</span></td></tr>`).join("")
      : `<tr><td colspan="5" class="empty-cell">No evaluated submissions yet. Rankings will appear here after organizers publish scores.</td></tr>`;
    $("#leaderboard-note").textContent = rows.length
      ? "Rankings are based on evaluated submissions."
      : "Rankings update when organizers publish evaluated scores.";
    const teamName = savedTeamName();
    const ownRank = rows.find(row => row.team.toLowerCase() === teamName.toLowerCase());
    $("#participant-rank").textContent = ownRank ? `#${ownRank.rank}` : "—";
    $("#participant-score").innerHTML = ownRank ? `${ownRank.score} <small>points</small>` : "— <small>points</small>";
  } catch (error) {
    $("#mini-leaderboard").textContent = error.message || "Leaderboard unavailable.";
    $("#leaderboard-body").innerHTML = `<tr><td colspan="5" class="empty-cell">Leaderboard unavailable. Please try again.</td></tr>`;
  }
}
function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, ch => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[ch]));
}
function selectedMode() { return document.querySelector('input[name="mode"]:checked')?.value || "url"; }
function configureMode() {
  const mode = selectedMode(), isUrl = mode === "url";
  $("#url-field").hidden = !isUrl; $("#artifact-field").hidden = isUrl;
  $("#targetUrl").required = isUrl; $("#artifact").required = !isUrl;
  $("#artifact").accept = mode === "json" ? ".json,application/json" : mode === "sql" ? ".sql,text/plain" : mode === "integrated" ? ".zip" : ".cpp,.zip,.tar,.gz";
  $("#artifact-help").textContent = mode === "json" ? "Upload a .json result file. Level 3 is auto-evaluated and queued for organizer approval." :
    mode === "sql" ? "Upload a .sql query file. SQL execution is disabled; organizer review is used." :
    mode === "integrated" ? "Upload the integrated final challenge ZIP bundle." : "Upload a .cpp source file. It will be queued for compilation and test-case evaluation.";
  $$(".mode-option").forEach(el => el.classList.toggle("selected", el.querySelector("input").checked));
}
$$('input[name="mode"]').forEach(input => input.addEventListener("change", configureMode));
$("#levelId").addEventListener("change", () => {
  const level = levels.find(x => x.id === Number($("#levelId").value));
  const preferred = ({api:"url",sql:"sql",json:"json",code:"code",integrated:"integrated"})[level?.type] || "url";
  const control = document.querySelector(`input[name="mode"][value="${preferred}"]`);
  if (control) control.checked = true;
  renderActiveChallengeQuestion($("#levelId").value);
  configureMode();
});
$("#submission-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const form = event.currentTarget, message = $("#submit-message");
  message.classList.remove("error"); message.textContent = "Sending submission…";
  try {
    const res = await fetch("/api/v1/submissions", { method: "POST", body: new FormData(form) });
    const result = await res.json();
    if (!res.ok) throw new Error(result.message || "Submission failed.");
    message.textContent = `${result.message} ${result.data?.score !== undefined ? `Score: ${result.data.score}/100.` : ""}`;
    form.reset();
    updateParticipantProfile();
    configureMode(); toast("Submission received"); await loadSubmissions();
  } catch (err) {
    message.classList.add("error"); message.textContent = err.message || "Could not submit. Check that the API server is running.";
  }
});
async function loadSubmissions() {
  const target = $("#recent-submissions");
  try {
    const res = await fetch("/api/v1/submissions");
    if (!res.ok) throw new Error("Could not load submissions.");
    const json = await res.json();
    const rows = json.data || [];
    $("#participant-submissions").textContent = String(rows.length);
    if (!rows.length) {
      target.className = "empty-state";
      target.textContent = "No submissions for this team yet. Your first attempt will appear here.";
      return;
    }
    target.className = "";
    target.innerHTML = rows.slice(0,10).map(row => {
      const evalLabel = row.evalStatus === "queued" ? " · QUEUED FOR AUTO-EVAL" :
        row.evalStatus === "running" ? " · AUTO-EVALUATING" :
        row.evalStatus === "done" ? " · AUTO-EVALUATED · AWAITING APPROVAL" :
        row.evalStatus === "failed" ? " · AUTO-EVALUATION FAILED" : "";
      return `<div class="submission-row"><div><b>Level 0${row.levelId} · ${escapeHtml(row.mode.toUpperCase())}</b><small>${row.mode === "url" ? escapeHtml(row.targetUrl || "") : escapeHtml(row.sourceFileName || "Uploaded artifact")} · ${new Date(row.submittedAt).toLocaleString()}</small>${row.evaluation?.summary ? `<small>${escapeHtml(row.evaluation.summary)}</small>` : ""}</div><span class="submission-status">${escapeHtml(row.status.toUpperCase())}${evalLabel}${row.score !== undefined ? ` · ${row.score}/100` : ""}</span></div>`;
    }).join("");
  } catch (error) {
    target.className = "empty-state";
    target.textContent = error.message || "Could not load submissions.";
  }
}
async function signOutAndRedirect(target = "/login.html") {
  try { await fetch("/api/v1/auth/logout", { method: "POST", keepalive: true }); } catch {}
  window.location.replace(target);
}
$("#refresh-submissions").addEventListener("click", loadSubmissions);
$("#logout").addEventListener("click", () => signOutAndRedirect("/login.html"));
$("#navBack").addEventListener("click", () => {
  if (viewHistory.length > 1) {
    viewHistory.pop();
    go(viewHistory[viewHistory.length - 1], false);
  } else {
    signOutAndRedirect("/");
  }
});
window.addEventListener("popstate", () => {
  if (!backGuardArmed) return;
  backGuardArmed = false;
  if (navigator.sendBeacon) navigator.sendBeacon("/api/v1/auth/logout");
  else fetch("/api/v1/auth/logout", { method: "POST", keepalive: true });
  window.location.replace("/");
});
window.addEventListener("pageshow", event => {
  if (event.persisted) startParticipantDashboard();
});

async function startParticipantDashboard() {
  try {
    const response = await fetch("/api/v1/auth/me");
    if (!response.ok) throw new Error("Sign in to access the participant dashboard.");
    const result = await response.json();
    if (result.data?.role !== "PARTICIPANT") throw new Error("This dashboard is for participant accounts.");
    participant = result.data.user;
    if (!backGuardArmed) {
      history.replaceState({ guard: true }, "", window.location.href);
      history.pushState({ active: true }, "", window.location.href);
      backGuardArmed = true;
    }
    updateParticipantProfile();
    await Promise.all([loadLevels(), loadLeaderboard(), loadSubmissions(), loadEventControls()]);
  } catch {
    window.location.replace("/login.html?next=%2Fdashboard.html");
  }
}

startParticipantDashboard();
