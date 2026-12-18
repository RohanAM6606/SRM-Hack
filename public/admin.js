const $ = selector => document.querySelector(selector);
let submissions = [];
let participants = [];
let cachedLevels = [];
let activeEditLevelId = 3;
let adminBackGuardArmed = false;
let currentLevelTestCases = [];
let submissionsFrozen = false;

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, char => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  }[char]));
}

function message(text, isError = false) {
  const target = $("#adminMessage");
  target.textContent = text;
  target.classList.toggle("error", isError);
}

async function readResponse(response) {
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body.message || body.error || `Request failed (${response.status}).`);
  return body;
}

async function api(url, options = {}) {
  return readResponse(await fetch(url, {
    ...options,
    headers: { ...(options.headers || {}), "Content-Type": "application/json" }
  }));
}

function statusLabel(status) {
  return String(status || "received").replaceAll("_", " ");
}

function renderSubmissions() {
  const search = $("#submissionSearch").value.trim().toLowerCase();
  const status = $("#statusFilter").value;
  const level = $("#levelFilter").value;
  const rows = submissions.filter(submission => {
    const searchable = [
      submission.teamName, submission.levelId, submission.mode, submission.targetUrl,
      submission.sourceFileName, submission.evaluation?.summary
    ].join(" ").toLowerCase();
    return (status === "all" || submission.status === status)
      && (level === "all" || String(submission.levelId) === level)
      && searchable.includes(search);
  });

  $("#submissionCount").textContent = `${rows.length} of ${submissions.length} submissions`;
  const target = $("#adminSubmissions");
  target.classList.toggle("empty-state", rows.length === 0);
  if (!rows.length) {
    target.textContent = submissions.length ? "No submissions match these filters." : "No submissions have been received yet.";
    return;
  }
  target.innerHTML = rows.map(submission => {
    const id = escapeHtml(submission.id);
    const destination = submission.targetUrl || submission.sourceFileName || "No artifact";
    const score = submission.score === undefined ? (submission.evaluation?.suggestedScore === undefined ? "" : submission.evaluation.suggestedScore) : submission.score;
    const autoBadge = submission.evaluation?.suggestedScore !== undefined ? ` (Auto-eval: ${submission.evaluation.suggestedScore}/100)` : "";
    const queueLabel = submission.evalStatus === "queued" ? "Queue: queued" :
      submission.evalStatus === "running" ? "Queue: running" :
      submission.evalStatus === "done" ? "Queue: complete" :
      submission.evalStatus === "failed" ? "Queue: failed" : "";
    const checkDetails = Array.isArray(submission.evaluation?.checks)
      ? submission.evaluation.checks.map(check => `<li>${check.passed ? "PASS" : "FAIL"} — ${escapeHtml(check.name)}: ${escapeHtml(check.detail)}</li>`).join("")
      : "";
    return `<article class="admin-submission" data-submission="${id}">
      <div class="admin-submission-heading"><div>
        <div class="admin-submission-title">${escapeHtml(submission.teamName)} <span>·</span> Level ${escapeHtml(submission.levelId)} <span>·</span> ${escapeHtml(submission.mode.toUpperCase())}</div>
        <div class="admin-submission-meta">${escapeHtml(destination)} <span>·</span> ${escapeHtml(new Date(submission.submittedAt).toLocaleString())}</div>
        <p class="admin-evaluation">${escapeHtml((submission.evaluation?.summary || "No evaluation details.") + autoBadge)}${queueLabel ? ` · ${escapeHtml(queueLabel)}` : ""}</p>
        ${checkDetails ? `<ul class="admin-eval-checks">${checkDetails}</ul>` : ""}
      </div><span class="submission-status status-${escapeHtml(submission.status)}">${escapeHtml(statusLabel(submission.status).toUpperCase())}</span></div>
      <div class="admin-review-fields">
        <label>Status<select data-field="status">
          <option value="needs_review" ${submission.status === "needs_review" ? "selected" : ""}>Needs review</option>
          <option value="evaluated" ${submission.status === "evaluated" ? "selected" : ""}>Evaluated</option>
          <option value="rejected" ${submission.status === "rejected" ? "selected" : ""}>Rejected</option>
        </select></label>
        <label>Score (0–100)<input data-field="score" type="number" min="0" max="100" step="1" value="${escapeHtml(score)}" placeholder="Optional"></label>
        <label class="admin-note-field">Organizer note<input data-field="note" type="text" maxlength="500" value="${escapeHtml(submission.adminNote || "")}" placeholder="Feedback or decision"></label>
        <div class="admin-review-actions">
          ${submission.sourceFileName ? `<button class="btn ghost" type="button" data-action="download" data-id="${id}" data-filename="${escapeHtml(submission.sourceFileName)}">Download</button>` : ""}
          <button class="btn primary" type="button" data-action="save" data-id="${id}">Save review</button>
          ${submission.status !== "evaluated" ? `<button class="btn primary" type="button" data-action="approve" data-id="${id}">Approve &amp; release</button>` : ""}
        </div>
      </div>
    </article>`;
  }).join("");
}

function renderParticipants() {
  const search = $("#participantSearch").value.trim().toLowerCase();
  const rows = participants.filter(participant =>
    [participant.displayName, participant.teamName, participant.email].join(" ").toLowerCase().includes(search)
  );
  $("#participantCount").textContent = `${participants.length} PARTICIPANTS`;
  const target = $("#adminParticipants");
  target.classList.toggle("empty-state", rows.length === 0);
  if (!rows.length) {
    target.textContent = participants.length ? "No participants match this search." : "No participant accounts registered yet.";
    return;
  }
  target.innerHTML = rows.map(participant => {
    const locked = participant.status === "locked";
    return `<article class="participant-row">
      <div class="participant-avatar">${escapeHtml(participant.teamName.slice(0, 2).toUpperCase())}</div>
      <div class="participant-details"><b>${escapeHtml(participant.teamName)}</b><span>${escapeHtml(participant.displayName)} · ${escapeHtml(participant.email)}</span><small>${escapeHtml(participant.submissionCount)} submissions</small></div>
      <span class="tag ${locked ? "locked-tag" : "open-tag"}">${locked ? "LOCKED" : "ACTIVE"}</span>
      <button class="btn ${locked ? "primary" : "ghost"}" type="button" data-action="participant-status" data-id="${escapeHtml(participant.id)}" data-status="${locked ? "active" : "locked"}">${locked ? "Unlock participant" : "Lock participant"}</button>
    </article>`;
  }).join("");
}

function renderLeaderboard(rows) {
  const target = $("#adminLeaderboard");
  target.innerHTML = rows.length
    ? rows.map(row => `<tr><td><span class="table-rank">#${escapeHtml(row.rank)}</span></td><td><b>${escapeHtml(row.team)}</b></td><td>Level ${escapeHtml(row.level)}</td><td><span class="table-score">${escapeHtml(row.score)}</span></td></tr>`).join("")
    : `<tr><td colspan="4" class="empty-cell">No scores have been published yet.</td></tr>`;
}

function renderLevels(levels) {
  $("#levelControls").innerHTML = levels.map(level => {
    const isOpen = level.status === "open";
    const isStartingLevel = level.id === 1;
    return `<article class="level-detail admin-level">
      <div class="level-big-num">0${escapeHtml(level.id)}</div>
      <div><h3>${escapeHtml(level.title)}</h3><p>${escapeHtml(level.description)}</p><span class="tag ${isOpen ? "open-tag" : ""}">${isOpen ? "OPEN" : "LOCKED"}</span></div>
      <div class="level-side"><button class="btn ${isOpen ? "ghost" : "primary"}" type="button" data-action="toggle-level" data-id="${escapeHtml(level.id)}" data-unlocked="${!isOpen}" ${isOpen && isStartingLevel ? "disabled" : ""}>${isOpen && isStartingLevel ? "Starting level" : isOpen ? "Lock level" : "Unlock level"}</button></div>
    </article>`;
  }).join("");
}

function renderFreezeControl(frozen) {
  submissionsFrozen = frozen;
  $("#freezeBadge").textContent = frozen ? "FROZEN" : "OPEN";
  $("#freezeBadge").classList.toggle("freeze-tag", frozen);
  $("#freezeTitle").textContent = frozen ? "Submissions are paused" : "Submissions are open";
  $("#freezeDescription").textContent = frozen
    ? "Participants cannot submit until you reopen the window."
    : "Participants can submit to any level currently unlocked.";
  $("#freezeToggle").textContent = frozen ? "Resume submissions" : "Freeze submissions";
  $("#freezeToggle").classList.toggle("primary", frozen);
  $("#freezeToggle").classList.toggle("danger-btn", !frozen);
  $("#freezeToggle").disabled = false;
}

function renderLevelStudioTabs() {
  const target = $("#levelStudioTabs");
  if (!target) return;
  target.innerHTML = cachedLevels.map(lvl => {
    const isActive = lvl.id === activeEditLevelId;
    const isOpen = lvl.status === "open";
    return `<button type="button" role="tab" aria-selected="${isActive}" class="level-tab${isActive ? " active" : ""}" data-edit-level="${lvl.id}">
      <div class="level-tab-top"><span class="level-tab-num">LEVEL 0${escapeHtml(lvl.id)}</span><span class="level-tab-status ${isOpen ? "open" : "locked"}">${isOpen ? "OPEN" : "LOCKED"}</span></div>
      <div class="level-tab-title">${escapeHtml(lvl.title)}</div>
      <div class="level-tab-meta">${escapeHtml(String(lvl.type || "api").toUpperCase())} · ${escapeHtml(lvl.difficulty || "Standard")}</div>
    </button>`;
  }).join("");
}

function renderTestCasesEditor() {
  const list = $("#levelTestCasesList");
  if (!list) return;
  if (!currentLevelTestCases.length) {
    list.innerHTML = `<div class="empty-state">No test cases added for Level 0${activeEditLevelId} yet. Click "+ Add test case" to enable automatic .cpp grading.</div>`;
    return;
  }
  list.innerHTML = currentLevelTestCases.map((tc, idx) => `
    <div class="testcase-row" data-tc-index="${idx}">
      <div class="testcase-head"><span>TEST CASE #${idx + 1}</span><button class="text-btn" type="button" data-remove-tc="${idx}">Remove</button></div>
      <div class="level-studio-grid level-studio-grid-2">
        <label class="level-studio-field"><span>Input (stdin)</span><textarea rows="3" data-tc-field="input" placeholder="e.g. 5&#10;1 2 3 4 5">${escapeHtml(tc.input)}</textarea></label>
        <label class="level-studio-field"><span>Expected output (stdout)</span><textarea rows="3" data-tc-field="expectedOutput" placeholder="e.g. 15">${escapeHtml(tc.expectedOutput)}</textarea></label>
      </div>
    </div>`).join("");
}

async function loadLevelTestCases(levelId) {
  try {
    const res = await api(`/api/v1/admin/levels/${levelId}/test-cases`);
    currentLevelTestCases = Array.isArray(res.data) ? res.data : [];
  } catch {
    currentLevelTestCases = [];
  }
  renderTestCasesEditor();
}

function populateLevelEditor(levelId) {
  activeEditLevelId = Number(levelId);
  const lvl = cachedLevels.find(x => x.id === activeEditLevelId);
  if (!lvl) return;
  renderLevelStudioTabs();
  void loadLevelTestCases(activeEditLevelId);
  const isOpen = lvl.status === "open";
  const badge = $("#editLevelStatusBadge");
  badge.textContent = `LEVEL 0${lvl.id} · ${isOpen ? "OPEN" : "LOCKED"}`;
  badge.className = `tag${isOpen ? "" : " locked-tag"}`;
  const lockBtn = $("#toggleEditLevelLock");
  lockBtn.textContent = isOpen ? "Lock level" : "Unlock level";
  lockBtn.disabled = lvl.id === 1 && isOpen;
  $("#editLevelType").value = lvl.type || "api";
  $("#editLevelDifficulty").value = lvl.difficulty || "";
  $("#editLevelUnlockScore").value = lvl.unlockScore ?? 0;
  $("#editLevelTitle").value = lvl.title || "";
  $("#editLevelDescription").value = lvl.description || "";
  $("#editLevelBriefing").value = lvl.briefing || "";
  $("#editLevelDeliverable").value = lvl.deliverable || "";
  $("#editLevelDataset").value = lvl.dataset || "";
}

async function refresh() {
  const [overview, levelResponse, submissionResponse, participantResponse, leaderboardResponse] = await Promise.all([
    api("/api/v1/admin/overview"),
    fetch("/api/v1/levels").then(readResponse),
    api("/api/v1/admin/submissions"),
    api("/api/v1/admin/participants"),
    api("/api/v1/leaderboard")
  ]);
  cachedLevels = levelResponse.data || [];
  populateLevelEditor(activeEditLevelId);
  const rows = submissionResponse.data || [];
  const selectedLevel = $("#levelFilter").value;
  const levels = [...new Set(rows.map(row => String(row.levelId)))].sort((a, b) => Number(a) - Number(b));
  $("#levelFilter").innerHTML = `<option value="all">All levels</option>${levels.map(level => `<option value="${escapeHtml(level)}">Level 0${escapeHtml(level)}</option>`).join("")}`;
  if (selectedLevel === "all" || levels.includes(selectedLevel)) $("#levelFilter").value = selectedLevel;
  $("#statAll").textContent = overview.data.submissionCount;
  $("#statEval").textContent = overview.data.evaluatedCount;
  $("#statReview").textContent = overview.data.reviewCount;
  $("#statRejected").textContent = overview.data.rejectedCount;
  $("#reviewNavCount").textContent = overview.data.reviewCount;
  submissions = rows;
  participants = participantResponse.data || [];
  $("#statTeams").textContent = participants.length;
  renderLevels(levelResponse.data || []);
  renderSubmissions();
  renderParticipants();
  renderLeaderboard(leaderboardResponse.data || []);
  renderFreezeControl(overview.data.submissionsFrozen);
  $("#lastUpdated").textContent = `Updated ${new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`;
  message("Live event data refreshed.");
}

async function signOutAdminAndRedirect(target = "/login.html?mode=organizer") {
  adminBackGuardArmed = false;
  try { await fetch("/api/v1/auth/logout", { method: "POST", keepalive: true }); } catch {}
  window.location.replace(target);
}

$("#navBack").addEventListener("click", () => {
  const hash = window.location.hash;
  if (hash && hash !== "#overview") {
    window.location.hash = "#overview";
  } else {
    signOutAdminAndRedirect("/");
  }
});

window.addEventListener("popstate", () => {
  if (!adminBackGuardArmed) return;
  if (window.history.state?.guard) {
    adminBackGuardArmed = false;
    if (navigator.sendBeacon) navigator.sendBeacon("/api/v1/auth/logout");
    else fetch("/api/v1/auth/logout", { method: "POST", keepalive: true });
    window.location.replace("/");
  }
});

window.addEventListener("pageshow", event => {
  if (event.persisted) startOrganizerDashboard();
});

async function startOrganizerDashboard() {
  try {
    const session = await api("/api/v1/auth/me");
    if (session.data?.role !== "ORGANIZER") throw new Error("Organizer access is required.");
    const organizer = session.data.user;
    if (!organizer) throw new Error("Organizer profile could not be loaded.");
    if (!adminBackGuardArmed) {
      history.replaceState({ guard: true }, "", window.location.href);
      history.pushState({ active: true }, "", window.location.href);
      adminBackGuardArmed = true;
    }
    const rawDisplayName = String(organizer.displayName || "").trim();
    const nameAndDesignation = rawDisplayName.match(/^(.*?)\s*\[([^\]]+)\]\s*$/);
    const displayName = nameAndDesignation ? nameAndDesignation[1].trim() : rawDisplayName;
    const designation = nameAndDesignation ? nameAndDesignation[2].trim() : "Organizer";
    const email = String(organizer.email || "").trim();
    $("#organizer-name").textContent = displayName || "Organizer";
    $("#organizer-designation").textContent = designation;
    $("#organizer-email").textContent = email;
    $("#welcomeBackName").textContent = (displayName || "Organizer").toUpperCase();
    $("#welcomeBackDesignation").textContent = designation.toUpperCase();
    $("#welcomeBack").hidden = false;
    $("#organizer-avatar").textContent = displayName
      .split(/\s+/)
      .slice(0, 2)
      .map(part => part.charAt(0))
      .join("")
      .toUpperCase() || "OR";
    await refresh();
  } catch {
    window.location.replace("/login.html?mode=organizer");
  }
}

$("#logout").addEventListener("click", async () => {
  await fetch("/api/v1/auth/logout", { method: "POST" });
  window.location.replace("/login.html?mode=organizer");
});
$("#refresh").addEventListener("click", async () => {
  try { await refresh(); } catch (error) { message(error.message || "Could not refresh event data.", true); }
});
$("#refreshDashboard").addEventListener("click", async event => {
  const button = event.currentTarget;
  button.disabled = true;
  try { await refresh(); } catch (error) { message(error.message || "Could not refresh event data.", true); }
  finally { button.disabled = false; }
});
$("#refreshLeaderboard").addEventListener("click", async () => {
  try {
    const result = await api("/api/v1/leaderboard");
    renderLeaderboard(result.data || []);
  } catch (error) { message(error.message || "Could not refresh leaderboard.", true); }
});
$("#submissionSearch").addEventListener("input", renderSubmissions);
$("#statusFilter").addEventListener("change", renderSubmissions);
$("#levelFilter").addEventListener("change", renderSubmissions);
$("#participantSearch").addEventListener("input", renderParticipants);
$("#clearSubmissionFilters").addEventListener("click", () => {
  $("#submissionSearch").value = "";
  $("#statusFilter").value = "all";
  $("#levelFilter").value = "all";
  renderSubmissions();
});

function openSubmissionQueue(status = "all") {
  $("#statusFilter").value = status;
  $("#levelFilter").value = "all";
  renderSubmissions();
  $("#submissions").scrollIntoView({ behavior: "smooth", block: "start" });
}

document.querySelectorAll("[data-dashboard-filter]").forEach(card => {
  const activate = () => {
    if (card.dataset.dashboardFilter === "participants") {
      $("#participants").scrollIntoView({ behavior: "smooth", block: "start" });
      $("#participantSearch").focus({ preventScroll: true });
    } else {
      openSubmissionQueue(card.dataset.dashboardFilter);
    }
  };
  card.addEventListener("click", activate);
  card.addEventListener("keydown", event => {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      activate();
    }
  });
});

document.querySelectorAll(".quick-action").forEach(button => {
  button.addEventListener("click", () => {
    if (button.dataset.jump === "submissions") openSubmissionQueue(button.dataset.status || "all");
    else document.getElementById(button.dataset.jump)?.scrollIntoView({ behavior: "smooth", block: "start" });
  });
});

document.querySelectorAll(".admin-navigation [data-section]").forEach(link => {
  link.addEventListener("click", () => {
    document.querySelectorAll(".admin-navigation .nav-item").forEach(item => item.classList.toggle("active", item === link));
    const sectionNames = {
      overview: "Dashboard", submissions: "Submissions", participants: "Participants",
      levels: "Challenge access", leaderboard: "Leaderboard", "event-controls": "Event controls"
    };
    document.querySelector(".breadcrumb b").textContent = sectionNames[link.dataset.section];
  });
});

const navigationSections = [...document.querySelectorAll(".admin-navigation [data-section]")]
  .map(link => ({ link, section: document.getElementById(link.dataset.section) }))
  .filter(item => item.section);
window.addEventListener("scroll", () => {
  const current = navigationSections.filter(item => item.section.getBoundingClientRect().top <= 150).at(-1);
  if (!current) return;
  document.querySelectorAll(".admin-navigation .nav-item").forEach(item => item.classList.toggle("active", item === current.link));
}, { passive: true });

$("#exportSubmissions").addEventListener("click", () => {
  const rows = submissions.filter(submission => {
    const search = $("#submissionSearch").value.trim().toLowerCase();
    const status = $("#statusFilter").value;
    const level = $("#levelFilter").value;
    const searchable = [submission.teamName, submission.levelId, submission.mode, submission.targetUrl, submission.sourceFileName, submission.evaluation?.summary].join(" ").toLowerCase();
    return (status === "all" || submission.status === status)
      && (level === "all" || String(submission.levelId) === level)
      && searchable.includes(search);
  });
  const columns = ["Team", "Submission ID", "Level", "Mode", "Status", "Submitted At", "Score", "Target or File", "Organizer Note"];
  const csvCell = value => {
    let text = String(value ?? "");
    if (/^[\s]*[=+\-@]/.test(text)) text = `'${text}`;
    return `"${text.replaceAll('"', '""')}"`;
  };
  const csv = [columns, ...rows.map(row => [
    row.teamName, row.id, row.levelId, row.mode, row.status, row.submittedAt,
    row.score, row.targetUrl || row.sourceFileName, row.adminNote
  ])].map(row => row.map(csvCell).join(",")).join("\r\n");
  const url = URL.createObjectURL(new Blob([`\uFEFF${csv}`], { type: "text/csv;charset=utf-8" }));
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = `api-arena-submissions-${new Date().toISOString().slice(0, 10)}.csv`;
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  message(`Exported ${rows.length} submissions.`);
});

$("#freezeToggle").addEventListener("click", async () => {
  const button = $("#freezeToggle");
  button.disabled = true;
  try {
    const result = await api("/api/v1/admin/event-controls", {
      method: "PATCH",
      body: JSON.stringify({ submissionsFrozen: !submissionsFrozen })
    });
    renderFreezeControl(result.data.frozen);
    message(result.message);
  } catch (error) {
    button.disabled = false;
    message(error.message || "Could not update submission window.", true);
  }
});

$("#levelControls").addEventListener("click", async event => {
  const button = event.target.closest('[data-action="toggle-level"]');
  if (!button) return;
  button.disabled = true;
  try {
    await api(`/api/v1/admin/levels/${button.dataset.id}/unlock`, {
      method: "POST", body: JSON.stringify({ unlocked: button.dataset.unlocked === "true" })
    });
    await refresh();
  } catch (error) {
    message(error.message || "Could not update level access.", true);
    button.disabled = false;
  }
});

$("#adminParticipants").addEventListener("click", async event => {
  const button = event.target.closest('[data-action="participant-status"]');
  if (!button) return;
  button.disabled = true;
  try {
    const result = await api(`/api/v1/admin/participants/${encodeURIComponent(button.dataset.id)}`, {
      method: "PATCH", body: JSON.stringify({ status: button.dataset.status })
    });
    message(result.message);
    await refresh();
  } catch (error) {
    message(error.message || "Could not update participant access.", true);
    button.disabled = false;
  }
});

$("#adminSubmissions").addEventListener("click", async event => {
  const button = event.target.closest("[data-action]");
  if (!button) return;
  const row = button.closest("[data-submission]");
  if (button.dataset.action === "download") {
    button.disabled = true;
    try {
      const response = await fetch(`/api/v1/admin/submissions/${encodeURIComponent(button.dataset.id)}/artifact`);
      if (!response.ok) await readResponse(response);
      const objectUrl = URL.createObjectURL(await response.blob());
      const anchor = document.createElement("a");
      anchor.href = objectUrl;
      anchor.download = button.dataset.filename || "submission-artifact";
      anchor.click();
      setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
      message("Artifact downloaded.");
    } catch (error) {
      message(error.message || "Artifact download failed.", true);
    } finally { button.disabled = false; }
    return;
  }
  if (button.dataset.action !== "save" && button.dataset.action !== "approve") return;
  const status = row.querySelector('[data-field="status"]').value;
  const scoreText = row.querySelector('[data-field="score"]').value.trim();
  let score = scoreText === "" ? undefined : Number(scoreText);
  if (button.dataset.action === "approve") {
    if (score === undefined) {
      const suggested = row.closest("[data-submission]")
        ? submissions.find(item => item.id === button.dataset.id)?.evaluation?.suggestedScore
        : undefined;
      if (suggested !== undefined) score = suggested;
    }
  }
  if ((status === "evaluated" || button.dataset.action === "approve") && score === undefined) {
    message("Enter a score before marking a submission as evaluated.", true);
    row.querySelector('[data-field="score"]').focus();
    return;
  }
  if (score !== undefined && (!Number.isInteger(score) || score < 0 || score > 100)) {
    message("Score must be a whole number from 0 to 100.", true);
    row.querySelector('[data-field="score"]').focus();
    return;
  }
  button.disabled = true;
  try {
    const releaseStatus = button.dataset.action === "approve" ? "evaluated" : status;
    await api(`/api/v1/admin/submissions/${encodeURIComponent(button.dataset.id)}`, {
      method: "PATCH",
      body: JSON.stringify({
        status: releaseStatus, ...(score !== undefined ? { score } : {}),
        adminNote: row.querySelector('[data-field="note"]').value.trim()
      })
    });
    await refresh();
    message(button.dataset.action === "approve" ? "Score approved and released to the participant." : "Submission review saved.");
  } catch (error) {
    message(error.message || "Could not save submission review.", true);
    button.disabled = false;
  }
});

$("#levelStudioTabs").addEventListener("click", event => {
  const tab = event.target.closest("[data-edit-level]");
  if (!tab) return;
  populateLevelEditor(Number(tab.dataset.editLevel));
});

$("#toggleEditLevelLock").addEventListener("click", async () => {
  const lvl = cachedLevels.find(x => x.id === activeEditLevelId);
  if (!lvl) return;
  const button = $("#toggleEditLevelLock");
  button.disabled = true;
  try {
    await api(`/api/v1/admin/levels/${lvl.id}/unlock`, {
      method: "POST",
      body: JSON.stringify({ unlocked: lvl.status !== "open" })
    });
    await refresh();
  } catch (error) {
    message(error.message || "Could not update level status.", true);
    button.disabled = false;
  }
});

$("#saveLevelConfig").addEventListener("click", async () => {
  const button = $("#saveLevelConfig");
  const levelId = activeEditLevelId;
  const unlockScoreVal = $("#editLevelUnlockScore").value.trim();
  const unlockScore = unlockScoreVal === "" ? undefined : Number(unlockScoreVal);
  if (unlockScore !== undefined && (!Number.isInteger(unlockScore) || unlockScore < 0 || unlockScore > 100)) {
    message("Unlock score must be a whole number from 0 to 100.", true);
    return;
  }
  button.disabled = true;
  try {
    await api(`/api/v1/admin/levels/${levelId}/config`, {
      method: "PUT",
      body: JSON.stringify({
        type: $("#editLevelType").value,
        difficulty: $("#editLevelDifficulty").value.trim(),
        ...(unlockScore !== undefined ? { unlockScore } : {}),
        title: $("#editLevelTitle").value.trim(),
        description: $("#editLevelDescription").value.trim(),
        briefing: $("#editLevelBriefing").value.trim(),
        deliverable: $("#editLevelDeliverable").value.trim(),
        dataset: $("#editLevelDataset").value.trim()
      })
    });
    await refresh();
    message(`Level ${levelId} configuration saved.`);
  } catch (error) {
    message(error.message || "Could not save level configuration.", true);
  } finally {
    button.disabled = false;
  }
});

function syncTestCasesFromDom() {
  currentLevelTestCases = [...document.querySelectorAll("#levelTestCasesList .testcase-row")].map(row => ({
    input: row.querySelector('[data-tc-field="input"]').value,
    expectedOutput: row.querySelector('[data-tc-field="expectedOutput"]').value
  }));
}

$("#addTestCaseBtn").addEventListener("click", () => {
  syncTestCasesFromDom();
  currentLevelTestCases.push({ input: "", expectedOutput: "" });
  renderTestCasesEditor();
});

$("#levelTestCasesList").addEventListener("click", event => {
  const btn = event.target.closest("[data-remove-tc]");
  if (!btn) return;
  syncTestCasesFromDom();
  currentLevelTestCases.splice(Number(btn.dataset.removeTc), 1);
  renderTestCasesEditor();
});

$("#saveLevelTestCases").addEventListener("click", async () => {
  const button = $("#saveLevelTestCases");
  syncTestCasesFromDom();
  button.disabled = true;
  try {
    await api(`/api/v1/admin/levels/${activeEditLevelId}/test-cases`, {
      method: "PUT",
      body: JSON.stringify({ testCases: currentLevelTestCases })
    });
    message(`Saved ${currentLevelTestCases.length} test case(s) for Level ${activeEditLevelId}.`);
  } catch (error) {
    message(error.message || "Could not save test cases.", true);
  } finally {
    button.disabled = false;
  }
});

startOrganizerDashboard();
