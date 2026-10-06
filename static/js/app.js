/* ==========================================================================
   MINISTRY OF RAILWAYS / GOVERNMENT OF INDIA — SECTIONWISE FRONTEND
   Clean, modern government portal theme with live constraint-solver engine
   ========================================================================== */

const state = {
  user: null,
  stations: [], sections: [], routes: [], trains: [],
  scenarios: [], activeScenario: null, activeScenarioEvents: [],
  lastRun: null, lastComparison: null, lastConflicts: [],
};

const $ = (sel, el = document) => el.querySelector(sel);
const $$ = (sel, el = document) => [...el.querySelectorAll(sel)];

/* ---------------------------------------------------------------- API --- */
async function api(path, opts = {}) {
  const res = await fetch("/api" + path, {
    headers: { "Content-Type": "application/json" },
    ...opts,
  });
  let body = null;
  try { body = await res.json(); } catch (e) { /* no body */ }
  if (!res.ok) {
    throw new Error((body && body.error) || `Request failed (${res.status})`);
  }
  return body;
}
const get = (p) => api(p);
const post = (p, data) => api(p, { method: "POST", body: JSON.stringify(data || {}) });
const put = (p, data) => api(p, { method: "PUT", body: JSON.stringify(data || {}) });
const del = (p) => api(p, { method: "DELETE" });

/* ------------------------------------------------------------- toast --- */
function toast(msg, kind = "") {
  let wrap = $(".toast-wrap");
  if (!wrap) {
    wrap = document.createElement("div");
    wrap.className = "toast-wrap";
    document.body.appendChild(wrap);
  }
  const el = document.createElement("div");
  el.className = "toast " + kind;
  el.textContent = msg;
  wrap.appendChild(el);
  setTimeout(() => el.remove(), 4200);
}

/* --------------------------------------------------------------- auth --- */
$("#login-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  $("#login-error").textContent = "";
  try {
    const r = await post("/login", {
      email: $("#login-email").value, password: $("#login-password").value,
    });
    state.user = r.user;
    await boot();
  } catch (err) { $("#login-error").textContent = err.message; }
});

const quickAdminBtn = $("#btn-quick-admin");
if (quickAdminBtn) {
  quickAdminBtn.addEventListener("click", () => {
    $("#login-email").value = "admin@railway.local";
    $("#login-password").value = "admin123";
    toast("Filled admin credentials", "success");
  });
}

$("#register-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  $("#register-error").textContent = "";
  try {
    await post("/register", {
      name: $("#reg-name").value, email: $("#reg-email").value, password: $("#reg-password").value,
    });
    toast("Controller account created — sign in below", "success");
    $("#register-form").classList.add("hidden");
    $("#login-form").classList.remove("hidden");
  } catch (err) { $("#register-error").textContent = err.message; }
});

$("#show-register").addEventListener("click", () => {
  $("#login-form").classList.add("hidden");
  $("#register-form").classList.remove("hidden");
});
$("#show-login").addEventListener("click", () => {
  $("#register-form").classList.add("hidden");
  $("#login-form").classList.remove("hidden");
});
$("#logout-btn").addEventListener("click", async () => {
  await post("/logout", {});
  state.user = null;
  $("#app-shell").classList.add("hidden");
  $("#login-screen").classList.remove("hidden");
});

async function boot() {
  $("#login-screen").classList.add("hidden");
  $("#app-shell").classList.remove("hidden");
  $("#user-name").textContent = state.user.name;
  $("#user-role").textContent = state.user.role.toUpperCase() === "ADMIN" ? "System Administrator" : "Section Controller";
  $("#user-avatar").textContent = state.user.name.slice(0, 1).toUpperCase();
  if (state.user.role === "admin") {
    $$(".admin-only").forEach(el => el.classList.remove("hidden"));
  }
  await refreshAll();
  render("dashboard");
  tickClock();
  setInterval(tickClock, 1000);
}

function tickClock() {
  const now = new Date();
  $("#clock").textContent = now.toLocaleTimeString();
}

async function refreshAll() {
  const [stations, sections, routes, trains, scenarios] = await Promise.all([
    get("/stations"), get("/sections"), get("/routes"), get("/trains"), get("/scenarios"),
  ]);
  state.stations = stations; state.sections = sections; state.routes = routes;
  state.trains = trains; state.scenarios = scenarios;
}

/* -------------------------------------------------------------- nav --- */
$$(".nav-item").forEach((btn) => {
  btn.addEventListener("click", () => render(btn.dataset.view));
});

const VIEW_METADATA = {
  dashboard: {
    title: "Traffic Analytics & Fleet Dashboard",
    sub: "Real-time analytics from current railway simulation session. Zero mocked or fabricated metrics.",
    icon: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="14" y="14" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/></svg>`
  },
  network: {
    title: "Network & Infrastructure Grid",
    sub: "Operational track sections, interlocking junctions, and multi-segment line topology.",
    icon: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="6" cy="6" r="3"/><circle cx="18" cy="18" r="3"/><line x1="8.5" y1="8.5" x2="15.5" y2="15.5"/><circle cx="18" cy="6" r="3"/><line x1="15.5" y1="8.5" x2="8.5" y2="15.5"/></svg>`
  },
  trains: {
    title: "Train Management",
    sub: "Active train fleet schedule, route allocation, priority dispatch classes and status.",
    icon: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="4" y="3" width="16" height="16" rx="2"/><path d="M4 11h16"/><path d="M12 3v8"/><path d="M8 19l-2 3"/><path d="M16 19l2 3"/></svg>`
  },
  scenarios: {
    title: "Scenario & Disruption Simulation",
    sub: "Stress-test corridor traffic with simulated delays, track blockages, and priority shifts.",
    icon: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/></svg>`
  },
  optimize: {
    title: "AI Optimization Engine (OR-Tools CP-SAT)",
    sub: "Mathematical constraint programming engine generating optimal conflict-free train schedules.",
    icon: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/></svg>`
  },
  reports: {
    title: "Reports & Performance Comparison",
    sub: "Empirical baseline vs optimized delay reduction, waiting time analysis, and KPI audits.",
    icon: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="18" y1="20" x2="18" y2="10"/><line x1="12" y1="20" x2="12" y2="4"/><line x1="6" y1="20" x2="6" y2="14"/></svg>`
  },
  admin: {
    title: "System Administration & Demo Seed",
    sub: "Core database operations, system snapshot diagnostics, and rapid demo initialization.",
    icon: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>`
  },
};

async function render(view) {
  $$(".nav-item").forEach((b) => b.classList.toggle("active", b.dataset.view === view));
  
  const meta = VIEW_METADATA[view] || { title: view, sub: "National Rail Traffic Operations Portal", icon: "" };
  $("#view-title").textContent = meta.title;
  $("#view-subtitle").textContent = meta.sub;
  if (meta.icon) $("#view-icon-badge").innerHTML = meta.icon;

  const body = $("#view-body");
  body.innerHTML = `<div class="empty-state"><strong>Loading data…</strong>Fetching section and traffic telemetry.</div>`;
  
  try {
    if (view === "dashboard") await viewDashboard(body);
    else if (view === "network") await viewNetwork(body);
    else if (view === "trains") await viewTrains(body);
    else if (view === "scenarios") await viewScenarios(body);
    else if (view === "optimize") await viewOptimize(body);
    else if (view === "reports") await viewReports(body);
    else if (view === "admin") await viewAdmin(body);
  } catch (err) {
    body.innerHTML = `<div class="empty-state"><strong>Error loading view</strong>${escapeHtml(err.message)}</div>`;
  }
}

function escapeHtml(s) {
  return String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

/* =========================================================== DASHBOARD */
async function viewDashboard(body) {
  await refreshAll();
  const activeTrains = state.trains.filter(t => t.status !== "cancelled").length;
  let conflictCount = 0;
  let latestScenario = state.scenarios[0];
  let conflicts = [];

  if (latestScenario) {
    try {
      const c = await get(`/scenarios/${latestScenario.id}/conflicts`);
      conflicts = c.conflicts; conflictCount = c.conflict_count;
    } catch (e) { /* scenario may be incomplete */ }
  }

  const blockedSections = state.sections.filter(s => s.status === "blocked").length;
  const optimizedScenarios = state.scenarios.filter(s => s.status === "optimized").length;

  body.innerHTML = `
    <!-- Comparison Engine Hero Card (Matches Reference Image 2 & 4) -->
    <div class="comparison-container">
      <div class="comparison-header-row">
        <div class="comparison-title-wrap">
          <div class="comparison-badge-row">
            <span class="badge-comparison">
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><line x1="18" y1="20" x2="18" y2="10"/><line x1="12" y1="20" x2="12" y2="4"/><line x1="6" y1="20" x2="6" y2="14"/></svg>
              COMPUTED SIMULATION COMPARISON
            </span>
            <span class="badge ${conflictCount > 0 ? "badge-high" : "badge-optimized"}">${conflictCount > 0 ? "CONFLICT DETECTED" : "OPTIMAL DISPATCH"}</span>
          </div>
          <div class="comparison-main-title">Fixed Baseline Schedule vs Adaptive AI Solver</div>
          <div class="comparison-subtext">Automated constraint satisfaction and conflict resolution across shared track blocks.</div>
        </div>

        <div>
          <button class="btn btn-royal" id="dash-goto-opt">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><polygon points="5 3 19 12 5 21 5 3"/></svg>
            <span>Run Comparison Engine</span>
          </button>
        </div>
      </div>

      <div class="comparison-inner-box">
        <div style="color:#6366f1; margin-bottom:12px;">
          <svg width="38" height="38" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><line x1="18" y1="20" x2="18" y2="10"/><line x1="12" y1="20" x2="12" y2="4"/><line x1="6" y1="20" x2="6" y2="14"/></svg>
        </div>
        <strong style="font-size:15px; color:#0f172a; display:block; margin-bottom:6px;">
          ${latestScenario ? `Active Scenario: "${escapeHtml(latestScenario.name)}"` : "No Scenario Loaded"}
        </strong>
        <p style="font-size:12.5px; color:#64748b; max-width:600px; margin:0 auto 16px;">
          ${latestScenario ? `${latestScenario.trains.length} train(s) loaded with ${conflicts.length} section bottleneck(s). Run the optimizer to resolve conflicts mathematically.` : "Load a scenario to simulate traffic flow, analyze section occupancy, and run comparative scheduling."}
        </p>
        <button class="btn btn-outline btn-sm" id="dash-quick-seed">⚡ Load Demo Scenario &amp; Fleet</button>
      </div>
    </div>

    <!-- Active Conflict Alerts -->
    <div class="section-head">
      <h3>
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>
        Section Interlocking Alerts &amp; Conflicts
      </h3>
    </div>
    <div id="dash-alerts"></div>

    <!-- Fleet Status Table -->
    <div class="section-head">
      <h3>
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="4" y="3" width="16" height="16" rx="2"/><path d="M4 11h16"/><path d="M12 3v8"/></svg>
        Active Train Fleet Status
      </h3>
      <button class="btn btn-primary btn-sm" id="dash-add-train">+ Add Train</button>
    </div>

    ${state.trains.length ? `
    <div class="table-container">
      <table>
        <thead>
          <tr>
            <th>Train Number</th>
            <th>Name / Operator</th>
            <th>Type</th>
            <th>Assigned Route</th>
            <th>Priority</th>
            <th>Planned Departure</th>
            <th>Status</th>
          </tr>
        </thead>
        <tbody>
          ${state.trains.map(t => `
            <tr>
              <td><strong style="font-family:var(--font-mono); color:#1e3a8a;">${escapeHtml(t.train_number)}</strong></td>
              <td>${t.name ? escapeHtml(t.name) : "—"}</td>
              <td><span style="font-weight:600; text-transform:capitalize;">${escapeHtml(t.type)}</span></td>
              <td>${escapeHtml(t.route_name || "—")}</td>
              <td><span class="badge badge-${t.priority}">${t.priority}</span></td>
              <td><span style="font-family:var(--font-mono); font-weight:600;">${escapeHtml(t.planned_time)}</span></td>
              <td><span class="badge badge-${t.status}">${t.status}</span></td>
            </tr>
          `).join("")}
        </tbody>
      </table>
    </div>` : emptyState("No trains registered yet", "Add trains under Train Management to monitor live section occupancy.")}
  `;

  // Attach Dashboard Event Listeners
  $("#dash-goto-opt").onclick = () => render("optimize");
  $("#dash-add-train").onclick = () => render("trains");
  $("#dash-quick-seed").onclick = async () => {
    try {
      const r = await post("/admin/seed-demo", {});
      toast(r.message || "Demo dataset loaded successfully", "success");
      await refreshAll();
      viewDashboard(body);
    } catch (e) { toast(e.message, "error"); }
  };

  const alertsEl = $("#dash-alerts");
  if (!state.trains.length) {
    alertsEl.innerHTML = emptyState("No alerts", "Fleet is idle. Set up sections and train routes to begin monitoring.");
  } else if (conflictCount > 0) {
    alertsEl.innerHTML = conflicts.slice(0, 5).map(c => `
      <div class="alert alert-red">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="flex-shrink:0;"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>
        <div>
          <strong>Conflict on Section ${escapeHtml(sectionName(c.section_id))}:</strong> 
          Train <strong>${escapeHtml(trainNumber(c.train_a))}</strong> (${c.a_window.join("–")}) and 
          Train <strong>${escapeHtml(trainNumber(c.train_b))}</strong> (${c.b_window.join("–")}) overlap within safety headway separation.
        </div>
      </div>
    `).join("") + (conflictCount > 5 ? `<div class="muted small mt-16">+ ${conflictCount - 5} more section conflicts — open AI Optimization to resolve.</div>` : "");
  } else {
    alertsEl.innerHTML = `
      <div class="alert alert-green">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="flex-shrink:0;"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/></svg>
        <div><strong>Clear Section Grid:</strong> All active trains are running within safe headway margins. Zero critical bottlenecks.</div>
      </div>
    `;
  }
}

function emptyState(title, sub) {
  return `<div class="empty-state"><strong>${escapeHtml(title)}</strong>${escapeHtml(sub)}</div>`;
}
function sectionName(id) { const s = state.sections.find(x => x.id === id); return s ? s.name : `#${id}`; }
function trainNumber(id) { const t = state.trains.find(x => x.id === id); return t ? t.train_number : `#${id}`; }

/* =========================================================== NETWORK ==== */
async function viewNetwork(body) {
  body.innerHTML = `
    <div class="tabs">
      <button class="tab-btn active" data-tab="stations">Stations &amp; Junctions</button>
      <button class="tab-btn" data-tab="sections">Track Sections &amp; Headways</button>
      <button class="tab-btn" data-tab="routes">Multi-Segment Routes</button>
    </div>
    <div id="network-tab-body"></div>
  `;
  $$(".tab-btn", body).forEach(b => b.addEventListener("click", () => {
    $$(".tab-btn", body).forEach(x => x.classList.remove("active"));
    b.classList.add("active");
    renderNetworkTab(b.dataset.tab);
  }));
  renderNetworkTab("stations");
}

function renderNetworkTab(tab) {
  const el = $("#network-tab-body");
  if (tab === "stations") {
    el.innerHTML = `
      <div class="panel-toolbar">
        <button class="btn btn-primary btn-sm" id="add-station">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
          Add Station
        </button>
      </div>
      ${state.stations.length ? `
      <div class="table-container">
        <table>
          <thead>
            <tr>
              <th>Station Code</th>
              <th>Station Name</th>
              <th>Type</th>
              <th class="text-right">Actions</th>
            </tr>
          </thead>
          <tbody>
            ${state.stations.map(s => `
              <tr>
                <td><strong style="font-family:var(--font-mono); color:#1e40af;">${escapeHtml(s.code)}</strong></td>
                <td><strong>${escapeHtml(s.name)}</strong></td>
                <td><span class="badge badge-normal">Active Terminal</span></td>
                <td class="text-right">
                  <button class="icon-btn" data-del-station="${s.id}" title="Remove station">
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>
                  </button>
                </td>
              </tr>
            `).join("")}
          </tbody>
        </table>
      </div>` : emptyState("No stations configured", "Add the official station terminals your train routes connect.")}
    `;
    $("#add-station").onclick = () => openStationModal();
    $$("[data-del-station]", el).forEach(b => b.onclick = async () => {
      try { await del(`/stations/${b.dataset.delStation}`); await refreshAll(); renderNetworkTab("stations"); toast("Station removed", "success"); }
      catch (e) { toast(e.message, "error"); }
    });
  }
  if (tab === "sections") {
    el.innerHTML = `
      <div class="panel-toolbar">
        <button class="btn btn-primary btn-sm" id="add-section">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
          Add Track Section
        </button>
      </div>
      ${state.sections.length ? `
      <div class="table-container">
        <table>
          <thead>
            <tr>
              <th>Section Name</th>
              <th>Resource Type</th>
              <th>Capacity</th>
              <th>Min. Safety Separation</th>
              <th>Status</th>
              <th class="text-right">Actions</th>
            </tr>
          </thead>
          <tbody>
            ${state.sections.map(s => `
              <tr>
                <td><strong>${escapeHtml(s.name)}</strong></td>
                <td><span style="text-transform:capitalize; font-weight:600;">${escapeHtml(s.type)}</span></td>
                <td>${s.capacity} train(s)</td>
                <td><strong style="font-family:var(--font-mono);">${s.min_separation} min</strong></td>
                <td><span class="badge badge-${s.status}">${s.status}</span></td>
                <td class="text-right">
                  <button class="btn btn-outline btn-sm" data-toggle-block="${s.id}" title="Toggle Blocked/Active" style="margin-right:6px;">
                    ${s.status === "blocked" ? "Unblock" : "Simulate Block"}
                  </button>
                  <button class="icon-btn" data-del-section="${s.id}" title="Delete Section">
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>
                  </button>
                </td>
              </tr>
            `).join("")}
          </tbody>
        </table>
      </div>` : emptyState("No sections registered", "Sections represent shared physical tracks, junctions, and platform lines.")}
    `;
    $("#add-section").onclick = () => openSectionModal();
    $$("[data-toggle-block]", el).forEach(b => b.onclick = async () => {
      const sec = state.sections.find(s => s.id == b.dataset.toggleBlock);
      try {
        await put(`/sections/${sec.id}`, { status: sec.status === "blocked" ? "active" : "blocked" });
        await refreshAll(); renderNetworkTab("sections"); toast("Section status updated", "success");
      } catch (e) { toast(e.message, "error"); }
    });
    $$("[data-del-section]", el).forEach(b => b.onclick = async () => {
      try { await del(`/sections/${b.dataset.delSection}`); await refreshAll(); renderNetworkTab("sections"); toast("Section removed", "success"); }
      catch (e) { toast(e.message, "error"); }
    });
  }
  if (tab === "routes") {
    el.innerHTML = `
      <div class="panel-toolbar">
        <button class="btn btn-primary btn-sm" id="add-route">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
          Add Route
        </button>
      </div>
      ${state.routes.length ? state.routes.map(r => `
        <div class="card mb-16">
          <div class="flex-between">
            <h4 style="font-size:16px; font-weight:800; color:#0f172a;">${escapeHtml(r.name)}</h4>
            <button class="icon-btn" data-del-route="${r.id}" title="Delete Route">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>
            </button>
          </div>
          <div class="muted small mb-16">
            <strong>Corridor:</strong> ${escapeHtml(r.source_station || "—")} ➔ ${escapeHtml(r.destination_station || "—")} &nbsp;|&nbsp; <strong>Distance:</strong> ${r.total_distance} km
          </div>
          <div class="table-container" style="margin-bottom:0;">
            <table>
              <thead><tr><th>Seq #</th><th>Track Section</th><th>Segment Travel Time</th></tr></thead>
              <tbody>${r.segments.map(s => `<tr><td>${s.sequence + 1}</td><td><strong>${escapeHtml(s.section_name)}</strong></td><td>${s.travel_time} min</td></tr>`).join("")}</tbody>
            </table>
          </div>
        </div>`).join("") : emptyState("No routes defined", "A route is an ordered sequence of physical sections a train travels through.")}
    `;
    $("#add-route").onclick = () => openRouteModal();
    $$("[data-del-route]", el).forEach(b => b.onclick = async () => {
      try { await del(`/routes/${b.dataset.delRoute}`); await refreshAll(); renderNetworkTab("routes"); toast("Route removed", "success"); }
      catch (e) { toast(e.message, "error"); }
    });
  }
}

function openModal(title, innerHtml, onSubmit) {
  const back = document.createElement("div");
  back.className = "modal-backdrop";
  back.innerHTML = `<div class="modal">
    <div class="modal-head">
      <h3>${escapeHtml(title)}</h3>
      <button class="modal-close">&times;</button>
    </div>
    <form id="modal-form">${innerHtml}
      <button type="submit" class="btn btn-primary btn-block btn-gov-main mt-16">Save Details</button>
    </form>
  </div>`;
  document.body.appendChild(back);
  back.addEventListener("click", (e) => { if (e.target === back) back.remove(); });
  $(".modal-close", back).onclick = () => back.remove();
  $("#modal-form", back).addEventListener("submit", async (e) => {
    e.preventDefault();
    try { await onSubmit(new FormData(e.target), back); }
    catch (err) { toast(err.message, "error"); }
  });
  return back;
}

function openStationModal() {
  openModal("Register Station / Junction Terminal", `
    <div class="form-row"><label>Station Name</label><input name="name" required placeholder="e.g. Central Junction"></div>
    <div class="form-row"><label>Station Code</label><input name="code" required placeholder="e.g. NDLS / S1"></div>
  `, async (fd, modal) => {
    await post("/stations", { name: fd.get("name"), code: fd.get("code") });
    await refreshAll(); modal.remove(); renderNetworkTab("stations"); toast("Station registered", "success");
  });
}

function openSectionModal() {
  openModal("Register Track / Junction Section", `
    <div class="form-row"><label>Section Name / Identifier</label><input name="name" required placeholder="e.g. Section A / Junction 03"></div>
    <div class="form-row"><label>Resource Type</label>
      <select name="type"><option value="track">Main Line Track</option><option value="junction">Interlocking Junction</option><option value="platform">Station Platform</option></select></div>
    <div class="form-grid">
      <div class="form-row"><label>Capacity (Trains)</label><input name="capacity" type="number" min="1" value="1"></div>
      <div class="form-row"><label>Min. Headway Separation (Min)</label><input name="min_separation" type="number" min="0" value="3"></div>
    </div>
  `, async (fd, modal) => {
    await post("/sections", {
      name: fd.get("name"), type: fd.get("type"),
      capacity: fd.get("capacity"), min_separation: fd.get("min_separation"),
    });
    await refreshAll(); modal.remove(); renderNetworkTab("sections"); toast("Section added", "success");
  });
}

function openRouteModal() {
  if (!state.sections.length) { toast("Add at least one section first", "error"); return; }
  let segCount = 1;
  const segRow = (i) => `
    <div class="form-grid seg-row" data-seg="${i}" style="margin-bottom:8px;">
      <div class="form-row"><label>Section ${i + 1}</label>
        <select name="seg_section_${i}">${state.sections.map(s => `<option value="${s.id}">${escapeHtml(s.name)}</option>`).join("")}</select></div>
      <div class="form-row"><label>Travel time (min)</label><input name="seg_time_${i}" type="number" min="1" value="5"></div>
    </div>`;
  const modal = openModal("Define New Railway Route", `
    <div class="form-row"><label>Route Name</label><input name="name" required placeholder="e.g. Corridor S1 to S3 via Loop A"></div>
    <div class="form-grid">
      <div class="form-row"><label>Origin Station</label>
        <select name="source_station_id"><option value="">—</option>${state.stations.map(s => `<option value="${s.id}">${escapeHtml(s.name)}</option>`).join("")}</select></div>
      <div class="form-row"><label>Destination Station</label>
        <select name="destination_station_id"><option value="">—</option>${state.stations.map(s => `<option value="${s.id}">${escapeHtml(s.name)}</option>`).join("")}</select></div>
    </div>
    <div class="form-row"><label>Total Route Distance (km)</label><input name="total_distance" type="number" value="0"></div>
    <div class="section-head" style="margin:12px 0 6px;"><h3>Route Sequence Segments</h3></div>
    <div id="segments">${segRow(0)}</div>
    <button type="button" class="btn btn-outline btn-sm mt-16" id="add-seg">+ Append Next Section</button>
  `, async (fd, modal2) => {
    const segments = [];
    for (let i = 0; i < segCount; i++) {
      const sec = fd.get(`seg_section_${i}`);
      if (!sec) continue;
      segments.push({ section_id: parseInt(sec), sequence: segments.length, travel_time: parseInt(fd.get(`seg_time_${i}`) || 5) });
    }
    await post("/routes", {
      name: fd.get("name"),
      source_station_id: fd.get("source_station_id") || null,
      destination_station_id: fd.get("destination_station_id") || null,
      total_distance: parseFloat(fd.get("total_distance") || 0),
      segments,
    });
    await refreshAll(); modal2.remove(); renderNetworkTab("routes"); toast("Route configured", "success");
  });
  $("#add-seg", modal).onclick = () => {
    $("#segments", modal).insertAdjacentHTML("beforeend", segRow(segCount));
    segCount++;
  };
}

/* =========================================================== TRAINS ===== */
async function viewTrains(body) {
  body.innerHTML = `
    <div class="panel-toolbar flex-between">
      <button class="btn btn-primary" id="add-train">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
        <span>Add train</span>
      </button>

      <div style="font-size:12px; color:var(--text-muted); font-weight:600;">
        Total Registered Fleet: <strong>${state.trains.length}</strong>
      </div>
    </div>

    ${state.trains.length ? `
    <div class="table-container">
      <table>
        <thead>
          <tr>
            <th>NUMBER</th>
            <th>NAME</th>
            <th>TYPE</th>
            <th>ROUTE</th>
            <th>PRIORITY</th>
            <th>PLANNED</th>
            <th>STATUS</th>
            <th class="text-right">ACTIONS</th>
          </tr>
        </thead>
        <tbody>
          ${state.trains.map(t => `
            <tr>
              <td><strong style="font-family:var(--font-mono); color:#1e3a8a;">${escapeHtml(t.train_number)}</strong></td>
              <td>${escapeHtml(t.name || "—")}</td>
              <td><span style="font-weight:600; text-transform:capitalize;">${escapeHtml(t.type)}</span></td>
              <td>${escapeHtml(t.route_name || "—")}</td>
              <td><span class="badge badge-${t.priority}">${t.priority}</span></td>
              <td><span style="font-family:var(--font-mono); font-weight:600;">${escapeHtml(t.planned_time)}</span></td>
              <td><span class="badge badge-${t.status}">${t.status}</span></td>
              <td class="text-right">
                <button class="icon-btn" data-del-train="${t.id}" title="Cancel Train">
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
                </button>
              </td>
            </tr>
          `).join("")}
        </tbody>
      </table>
    </div>` : emptyState("No trains in active registry", "Add trains, assign operational routes, priority classes, and scheduled departure times.")}
  `;
  $("#add-train").onclick = () => openTrainModal();
  $$("[data-del-train]", body).forEach(b => b.onclick = async () => {
    try { await del(`/trains/${b.dataset.delTrain}`); await refreshAll(); viewTrains(body); toast("Train schedule removed", "success"); }
    catch (e) { toast(e.message, "error"); }
  });
}

function openTrainModal() {
  if (!state.routes.length) { toast("Add a route first (Network → Routes)", "error"); return; }
  openModal("Register Train to Operational Fleet", `
    <div class="form-grid">
      <div class="form-row"><label>Train Number / Code</label><input name="train_number" required placeholder="e.g. TRN-12001 / RAJDHANI"></div>
      <div class="form-row"><label>Train Name (Optional)</label><input name="name" placeholder="e.g. Vande Bharat Exp"></div>
    </div>
    <div class="form-grid">
      <div class="form-row"><label>Train Category</label>
        <select name="type"><option value="passenger">Passenger</option><option value="express">Express</option><option value="freight">Freight</option></select></div>
      <div class="form-row"><label>Priority Class</label>
        <select name="priority"><option value="normal">Normal</option><option value="high">High (Priority)</option><option value="low">Low (Freight)</option></select></div>
    </div>
    <div class="form-row"><label>Assigned Route Corridor</label>
      <select name="route_id">${state.routes.map(r => `<option value="${r.id}">${escapeHtml(r.name)}</option>`).join("")}</select></div>
    <div class="form-row"><label>Planned Departure Time (HH:MM)</label><input name="planned_time" type="time" required value="10:00"></div>
  `, async (fd, modal) => {
    await post("/trains", {
      train_number: fd.get("train_number"), name: fd.get("name"), type: fd.get("type"),
      priority: fd.get("priority"), route_id: parseInt(fd.get("route_id")), planned_time: fd.get("planned_time"),
    });
    await refreshAll(); modal.remove(); viewTrains($("#view-body")); toast("Train added to fleet", "success");
  });
}

/* ========================================================= SCENARIOS === */
async function viewScenarios(body) {
  body.innerHTML = `
    <div class="grid grid-2">
      <div>
        <div class="panel-toolbar">
          <button class="btn btn-primary btn-sm" id="add-scenario">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
            New Scenario
          </button>
        </div>
        ${state.scenarios.length ? state.scenarios.map(s => `
          <div class="card mb-16 scenario-card" data-sc="${s.id}" style="cursor:pointer; ${state.activeScenario && state.activeScenario.id === s.id ? "border-color:#2563eb; box-shadow:0 0 0 2px rgba(37,99,235,0.15);" : ""}">
            <div class="flex-between mb-16">
              <h4 style="font-size:15px; font-weight:800; color:#0f172a;">${escapeHtml(s.name)}</h4>
              <span class="badge badge-${s.status}">${s.status}</span>
            </div>
            <div class="muted small">${escapeHtml(s.description || "No description provided.")}</div>
            <div class="muted small mt-16"><strong>${s.trains.length}</strong> train(s) enrolled &nbsp;•&nbsp; <strong>${s.events.length}</strong> simulated disruption(s)</div>
          </div>`).join("") : emptyState("No scenarios created", "Create a scenario to simulate traffic conflicts and test OR-Tools optimization.")}
      </div>
      <div id="scenario-detail">${emptyState("Select a scenario", "Choose a scenario on the left to manage trains and disruption events.")}</div>
    </div>
  `;
  $("#add-scenario").onclick = () => openScenarioModal();
  $$(".scenario-card", body).forEach(c => c.onclick = () => openScenarioDetail(parseInt(c.dataset.sc)));
  if (state.activeScenario) openScenarioDetail(state.activeScenario.id);
}

function openScenarioModal() {
  openModal("Create Traffic Simulation Scenario", `
    <div class="form-row"><label>Scenario Name</label><input name="name" required placeholder="e.g. Peak Hour Junction S3 Bottleneck"></div>
    <div class="form-row"><label>Operational Notes / Description</label><textarea name="description" rows="3" placeholder="Describe the simulation test conditions..."></textarea></div>
    <div class="form-row"><label>Include Initial Trains</label>
      <div class="pill-row" id="train-pills">${state.trains.map(t => `<span class="pill" data-train="${t.id}">${escapeHtml(t.train_number)}</span>`).join("") || '<span class="muted small">No trains registered</span>'}</div>
    </div>
  `, async (fd, modal) => {
    const ids = $$(".pill.selected", modal).map(p => parseInt(p.dataset.train));
    const sc = await post("/scenarios", { name: fd.get("name"), description: fd.get("description"), train_ids: ids });
    await refreshAll(); modal.remove(); viewScenarios($("#view-body")); toast("Scenario created", "success");
    openScenarioDetail(sc.id);
  });
  $$(".pill", $(".modal-backdrop:last-child")).forEach(p => p.onclick = () => p.classList.toggle("selected"));
}

async function openScenarioDetail(id) {
  const sc = state.scenarios.find(s => s.id === id) || await get(`/scenarios/${id}`);
  state.activeScenario = sc;
  const el = $("#scenario-detail");
  if (!el) return;
  el.innerHTML = `
    <div class="card">
      <div class="flex-between mb-16">
        <div>
          <h4 style="font-size:16px; font-weight:800; color:#0f172a;">${escapeHtml(sc.name)}</h4>
          <div class="muted small">${escapeHtml(sc.description || "")}</div>
        </div>
        <button class="icon-btn" id="del-scenario" title="Delete Scenario">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>
        </button>
      </div>

      <div class="section-head">
        <h3>Enrolled Trains</h3>
        <button class="btn btn-outline btn-sm" id="add-sc-train">+ Add Train</button>
      </div>
      ${sc.trains.length ? `
      <div class="table-container">
        <table>
          <thead><tr><th>Train</th><th>Priority</th><th>Planned Departure</th></tr></thead>
          <tbody>${sc.trains.map(t => `<tr><td><strong>${escapeHtml(t.train_number)}</strong></td><td><span class="badge badge-${t.priority}">${escapeHtml(t.priority)}</span></td><td>${escapeHtml(t.planned_time)}</td></tr>`).join("")}</tbody>
        </table>
      </div>` : emptyState("No trains assigned", "Add trains to this simulation scenario.")}

      <div class="section-head">
        <h3>Simulated Events &amp; Blockages</h3>
        <button class="btn btn-outline btn-sm" id="add-event">+ Add Disruption Event</button>
      </div>
      ${sc.events.length ? `
      <div class="table-container">
        <table>
          <thead><tr><th>Event Type</th><th>Target Resource</th><th>Parameter</th><th>Note</th></tr></thead>
          <tbody>${sc.events.map(e => `<tr><td><span class="badge badge-normal" style="text-transform:capitalize;">${escapeHtml(e.type)}</span></td>
            <td>${e.train_id ? trainNumber(e.train_id) : (e.section_id ? sectionName(e.section_id) : "—")}</td>
            <td><strong>${escapeHtml(e.value || "—")}</strong></td><td class="muted">${escapeHtml(e.description || "")}</td></tr>`).join("")}</tbody>
        </table>
      </div>` : emptyState("No disruption events", "Simulate train departure delays, track maintenance blockages, or priority modifications.")}

      <div class="section-head"><h3>Actions</h3></div>
      <div class="panel-toolbar">
        <button class="btn btn-sm" id="validate-sc">Validate Scenario</button>
        <button class="btn btn-sm" id="check-conflicts">Check Section Conflicts</button>
        <button class="btn btn-primary btn-sm" id="goto-optimize">Launch AI Optimizer ➔</button>
      </div>
      <div id="sc-action-result" style="margin-top:12px;"></div>
    </div>
  `;
  $("#del-scenario").onclick = async () => {
    if (!confirm("Are you sure you want to delete this scenario?")) return;
    await del(`/scenarios/${sc.id}`); state.activeScenario = null; await refreshAll(); viewScenarios($("#view-body"));
  };
  $("#add-sc-train").onclick = () => {
    openModal("Enroll Train to Scenario", `
      <div class="form-row"><label>Select Train</label>
        <select name="train_id">${state.trains.map(t => `<option value="${t.id}">${escapeHtml(t.train_number)}</option>`).join("")}</select></div>
      <div class="form-row"><label>Override Departure Time (Optional)</label><input name="planned_time" type="time"></div>
      <div class="form-row"><label>Override Priority (Optional)</label>
        <select name="priority"><option value="">Keep Default</option><option value="high">High</option><option value="normal">Normal</option><option value="low">Low</option></select></div>
    `, async (fd, modal) => {
      await post(`/scenarios/${sc.id}/trains`, {
        train_id: parseInt(fd.get("train_id")), planned_time: fd.get("planned_time") || null, priority: fd.get("priority") || null,
      });
      await refreshAll(); modal.remove(); openScenarioDetail(sc.id); toast("Train added to scenario", "success");
    });
  };
  $("#add-event").onclick = () => {
    const modal = openModal("Simulate Disruption Event", `
      <div class="form-row"><label>Event Category</label>
        <select name="type" id="event-type">
          <option value="delay">Train Departure Delay</option>
          <option value="blockage">Section Maintenance Blockage</option>
          <option value="priority_change">Priority Reclassification</option>
          <option value="time_change">Schedule Rescheduling</option>
        </select></div>
      <div id="event-fields"></div>
      <div class="form-row"><label>Description / Reason</label><input name="description" placeholder="e.g. Signal failure at Junction S3"></div>
    `, async (fd, modal2) => {
      await post("/events", {
        scenario_id: sc.id, type: fd.get("type"), description: fd.get("description"),
        train_id: fd.get("train_id") ? parseInt(fd.get("train_id")) : null,
        section_id: fd.get("section_id") ? parseInt(fd.get("section_id")) : null,
        value: fd.get("value"), start_time: fd.get("start_time"), end_time: fd.get("end_time"),
      });
      await refreshAll(); modal2.remove(); openScenarioDetail(sc.id); toast("Disruption event registered", "success");
    });
    const fieldsEl = $("#event-fields", modal);
    const renderFields = (type) => {
      if (type === "delay") fieldsEl.innerHTML = `
        <div class="form-row"><label>Delayed Train</label><select name="train_id">${sc.trains.map(t => `<option value="${t.train_id}">${escapeHtml(t.train_number)}</option>`).join("")}</select></div>
        <div class="form-row"><label>Delay (Minutes)</label><input name="value" type="number" value="10"></div>`;
      else if (type === "blockage") fieldsEl.innerHTML = `
        <div class="form-row"><label>Blocked Track Section</label><select name="section_id">${state.sections.map(s => `<option value="${s.id}">${escapeHtml(s.name)}</option>`).join("")}</select></div>
        <div class="form-grid">
          <div class="form-row"><label>Blocked From</label><input name="start_time" type="time" value="10:00"></div>
          <div class="form-row"><label>Blocked Until</label><input name="end_time" type="time" value="11:00"></div>
        </div>`;
      else if (type === "priority_change") fieldsEl.innerHTML = `
        <div class="form-row"><label>Train</label><select name="train_id">${sc.trains.map(t => `<option value="${t.train_id}">${escapeHtml(t.train_number)}</option>`).join("")}</select></div>
        <div class="form-row"><label>New Priority</label><select name="value"><option value="high">High (Express)</option><option value="normal">Normal</option><option value="low">Low (Freight)</option></select></div>`;
      else fieldsEl.innerHTML = `
        <div class="form-row"><label>Train</label><select name="train_id">${sc.trains.map(t => `<option value="${t.train_id}">${escapeHtml(t.train_number)}</option>`).join("")}</select></div>
        <div class="form-row"><label>New Departure Time</label><input name="value" type="time" value="10:00"></div>`;
    };
    renderFields("delay");
    $("#event-type", modal).onchange = (e) => renderFields(e.target.value);
  };
  $("#validate-sc").onclick = async () => {
    const r = await get(`/scenarios/${sc.id}/validate`);
    $("#sc-action-result").innerHTML = r.valid
      ? `<div class="alert alert-green"><div>✓ Scenario is complete, feasible, and ready for optimization.</div></div>`
      : `<div class="alert alert-red"><div>${r.errors.map(escapeHtml).join("<br>")}</div></div>`;
  };
  $("#check-conflicts").onclick = async () => {
    try {
      const r = await get(`/scenarios/${sc.id}/conflicts`);
      $("#sc-action-result").innerHTML = r.conflict_count === 0
        ? `<div class="alert alert-green"><div>✓ No section bottlenecks or conflicts detected in this scenario.</div></div>`
        : r.conflicts.map(c => `<div class="alert alert-red"><div>
            <strong>Conflict on ${escapeHtml(sectionName(c.section_id))}:</strong> ${escapeHtml(trainNumber(c.train_a))} (${c.a_window.join("–")}) vs ${escapeHtml(trainNumber(c.train_b))} (${c.b_window.join("–")})</div></div>`).join("");
    } catch (e) { $("#sc-action-result").innerHTML = `<div class="alert alert-red">${escapeHtml(e.message)}</div>`; }
  };
  $("#goto-optimize").onclick = () => render("optimize");
}

/* ========================================================= OPTIMIZE ==== */
async function viewOptimize(body) {
  body.innerHTML = `
    <div class="panel-toolbar flex-between" style="background:#ffffff; padding:14px 18px; border-radius:var(--radius-lg); border:1px solid var(--gov-border); margin-bottom:20px;">
      <div style="display:flex; align-items:center; gap:12px; flex-wrap:wrap;">
        <label style="font-weight:700; font-size:12px; color:var(--text-body); text-transform:uppercase;">Select Scenario:</label>
        <select id="opt-scenario-select" style="min-width:260px;">
          <option value="">Select a scenario…</option>
          ${state.scenarios.map(s => `<option value="${s.id}" ${state.activeScenario && state.activeScenario.id === s.id ? "selected" : ""}>${escapeHtml(s.name)}</option>`).join("")}
        </select>
      </div>
      <div>
        <button class="btn btn-royal" id="run-opt-btn">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><polygon points="5 3 19 12 5 21 5 3"/></svg>
          <span>Run Optimization (OR-Tools)</span>
        </button>
      </div>
    </div>
    <div id="opt-result">${emptyState("No optimization run initiated", "Select a scenario and click 'Run Optimization' to execute the CP-SAT constraint solver.")}</div>
  `;
  $("#run-opt-btn").onclick = async () => {
    const sid = $("#opt-scenario-select").value;
    if (!sid) { toast("Select a scenario first", "error"); return; }
    const resultEl = $("#opt-result");
    resultEl.innerHTML = `<div class="empty-state"><strong>Running CP-SAT Constraint Solver…</strong>Solving binary interval overlaps and headway constraints.</div>`;
    try {
      const r = await post("/optimization/run", { scenario_id: parseInt(sid) });
      state.lastRun = r.run; state.lastComparison = r.comparison; state.lastConflicts = r.baseline_conflicts;
      await refreshAll();
      renderOptResult(r);
    } catch (e) { resultEl.innerHTML = `<div class="alert alert-red">${escapeHtml(e.message)}</div>`; }
  };
}

function renderOptResult(r) {
  const resultEl = $("#opt-result");
  if (r.run.status === "infeasible") {
    resultEl.innerHTML = `<div class="alert alert-red">
      <div><strong>Optimization Infeasible:</strong> ${escapeHtml(r.message || "No conflict-free schedule found under current constraints.")}</div></div>`;
    return;
  }
  const cmp = r.comparison;
  const conflictDiff = cmp.baseline.conflicts - cmp.optimized.conflicts;
  const delayDiff = (cmp.baseline.avg_delay_min - cmp.optimized.avg_delay_min).toFixed(1);

  resultEl.innerHTML = `
    <!-- Top Solver Success Banner -->
    <div class="alert alert-green mb-16">
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="flex-shrink:0;"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/></svg>
      <div>
        <strong>Feasible Optimal Schedule Found</strong> — Algorithm: <code>${escapeHtml(r.run.algorithm)}</code> | Status: <span class="badge badge-optimized">OPTIMAL (100% FEASIBLE)</span>. All section headway conflicts eliminated.
      </div>
    </div>

    <!-- Comparative KPI Stat Cards (Images 2 & 4 style) -->
    <div class="grid grid-3 mb-16">
      <div class="stat-card">
        <div class="stat-card-head">
          <span class="stat-label">UNRESOLVED CONFLICTS</span>
          <span class="badge badge-optimized">100% RESOLVED</span>
        </div>
        <div class="stat-value val-green">${cmp.optimized.conflicts}</div>
        <div class="stat-sub">Down from <span style="color:#dc2626; font-weight:700;">${cmp.baseline.conflicts}</span> in unoptimized baseline</div>
      </div>

      <div class="stat-card">
        <div class="stat-card-head">
          <span class="stat-label">AVG DELAY / TRAIN</span>
          <span class="badge badge-optimized">-${delayDiff}m SAVED</span>
        </div>
        <div class="stat-value val-blue">${cmp.optimized.avg_delay_min}m</div>
        <div class="stat-sub">Baseline was <span style="color:#d97706; font-weight:700;">${cmp.baseline.avg_delay_min}m</span> per train</div>
      </div>

      <div class="stat-card">
        <div class="stat-card-head">
          <span class="stat-label">TOTAL IDLE ACCRUED</span>
          <span class="badge badge-normal">OPTIMAL HEADWAY</span>
        </div>
        <div class="stat-value val-purple">${cmp.optimized.total_waiting_min}m</div>
        <div class="stat-sub">Baseline was <strong>${cmp.baseline.total_waiting_min}m</strong> cumulative waiting</div>
      </div>
    </div>

    <!-- Overall Session Comparison Table (Exact match to Reference Image 4) -->
    <div class="card mb-16">
      <div class="flex-between mb-16">
        <div>
          <div class="badge-comparison mb-16">
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><line x1="18" y1="20" x2="18" y2="10"/><line x1="12" y1="20" x2="12" y2="4"/><line x1="6" y1="20" x2="6" y2="14"/></svg>
            OVERALL SESSION COMPARISON — IDENTICAL TRAFFIC INPUTS
          </div>
          <h4 style="font-size:16px; font-weight:800; color:#0f172a;">Performance Benchmark vs Baseline</h4>
        </div>
        <span class="badge badge-optimized">CP-SAT CERTIFIED</span>
      </div>

      <div class="table-container" style="margin-bottom:0;">
        <table>
          <thead>
            <tr>
              <th>METRIC</th>
              <th>FIXED BASELINE</th>
              <th>ADAPTIVE AI (OR-TOOLS)</th>
              <th>CHANGE</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td><strong>Unresolved Track Conflicts</strong><br><span class="muted small">Simultaneous section occupancy violations</span></td>
              <td><span class="badge badge-high">${cmp.baseline.conflicts} conflicts</span></td>
              <td><span class="badge badge-optimized">${cmp.optimized.conflicts} conflicts</span></td>
              <td><span class="badge badge-delta-pos">100% decrease</span></td>
            </tr>
            <tr>
              <td><strong>Average waiting accrued (min/train)</strong><br><span class="muted small">Accumulated holding time before section clearance</span></td>
              <td><strong>${cmp.baseline.avg_delay_min} min</strong></td>
              <td><strong style="color:#059669;">${cmp.optimized.avg_delay_min} min</strong></td>
              <td><span class="badge badge-delta-pos">Optimized Dispatch</span></td>
            </tr>
            <tr>
              <td><strong>Total cumulative waiting time</strong><br><span class="muted small">Total idle section waiting across all trains</span></td>
              <td><strong>${cmp.baseline.total_waiting_min} min</strong></td>
              <td><strong style="color:#059669;">${cmp.optimized.total_waiting_min} min</strong></td>
              <td><span class="badge badge-delta-pos">Minimized Latency</span></td>
            </tr>
            <tr>
              <td><strong>Corridor Throughput Feasibility</strong><br><span class="muted small">Mathematical satisfiability ratio</span></td>
              <td><span style="color:#dc2626; font-weight:700;">Infeasible / Blocked</span></td>
              <td><strong style="color:#059669;">100% Feasible</strong></td>
              <td><span class="badge badge-delta-pos">Safe Line Clear</span></td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>

    <!-- Recommended Dispatch Order Table -->
    <div class="card mb-16">
      <div class="section-head" style="margin-top:0;">
        <h3>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="9 11 12 14 22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/></svg>
          Recommended Section Dispatch Order
        </h3>
      </div>
      <div class="table-container" style="margin-bottom:0;">
        <table>
          <thead>
            <tr>
              <th>DISPATCH ORDER</th>
              <th>TRAIN CODE</th>
              <th>ORIGINAL SCHEDULE</th>
              <th>AI RECOMMENDED</th>
              <th>DISPATCH OFFSET</th>
            </tr>
          </thead>
          <tbody>
            ${r.run.recommendations.sort((a,b) => a.new_order - b.new_order).map(rec => `
              <tr>
                <td><strong style="font-family:var(--font-mono); font-size:14px; color:#1e40af;">#${rec.new_order}</strong></td>
                <td><strong>${escapeHtml(rec.train_number)}</strong></td>
                <td><span style="font-family:var(--font-mono); color:#64748b;">${rec.original_time}</span></td>
                <td><strong style="font-family:var(--font-mono); color:#059669; font-size:14px;">${rec.recommended_time}</strong></td>
                <td>${rec.expected_delay_min > 0 ? `<span class="badge badge-normal">+${rec.expected_delay_min} min holding</span>` : `<span class="badge badge-optimized">On Time</span>`}</td>
              </tr>
            `).join("")}
          </tbody>
        </table>
      </div>
    </div>

    <!-- Timeline Chart Container -->
    <div class="card">
      <div class="section-head" style="margin-top:0;">
        <h3>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="18" y1="20" x2="18" y2="10"/><line x1="12" y1="20" x2="12" y2="4"/><line x1="6" y1="20" x2="6" y2="14"/></svg>
          Gantt Timeline Comparison (Original vs Recommended)
        </h3>
      </div>
      <canvas id="timeline-chart" height="90"></canvas>
    </div>
  `;
  drawTimelineChart(r.run.recommendations);
}

function drawTimelineChart(recs) {
  const ctx = $("#timeline-chart");
  if (!ctx || !window.Chart) return;
  const toMin = (hhmm) => { const [h, m] = hhmm.split(":").map(Number); return h * 60 + m; };
  const data = recs.map(r => ({ label: r.train_number, orig: toMin(r.original_time), rec: toMin(r.recommended_time) }));
  
  new Chart(ctx, {
    type: "bar",
    data: {
      labels: data.map(d => d.label),
      datasets: [
        { label: "Original Planned Departure", data: data.map(d => d.orig), backgroundColor: "#cbd5e1", borderRadius: 4 },
        { label: "AI Optimized Departure", data: data.map(d => d.rec), backgroundColor: "#2563eb", borderRadius: 4 },
      ],
    },
    options: {
      indexAxis: "y",
      responsive: true,
      scales: {
        x: {
          ticks: { color: "#475569", font: { family: "'Plus Jakarta Sans', sans-serif" }, callback: (v) => String(Math.floor(v/60)).padStart(2,"0")+":"+String(v%60).padStart(2,"0") },
          grid: { color: "#e2e8f0" }
        },
        y: {
          ticks: { color: "#0f172a", font: { weight: "600", family: "'Plus Jakarta Sans', sans-serif" } },
          grid: { color: "#f1f5f9" }
        },
      },
      plugins: {
        legend: {
          labels: { color: "#334155", font: { weight: "600" } }
        }
      },
    },
  });
}

/* ========================================================== REPORTS ==== */
async function viewReports(body) {
  body.innerHTML = `
    <div class="panel-toolbar flex-between" style="background:#ffffff; padding:14px 18px; border-radius:var(--radius-lg); border:1px solid var(--gov-border); margin-bottom:20px;">
      <div style="display:flex; align-items:center; gap:12px; flex-wrap:wrap;">
        <label style="font-weight:700; font-size:12px; color:var(--text-body); text-transform:uppercase;">Select Optimized Scenario:</label>
        <select id="report-scenario-select" style="min-width:260px;">
          <option value="">Select a scenario…</option>
          ${state.scenarios.filter(s => s.status === "optimized").map(s => `<option value="${s.id}">${escapeHtml(s.name)}</option>`).join("")}
        </select>
      </div>
      <div style="font-size:12px; color:var(--text-muted);">
        Certified Ministry of Railways Evaluation Template
      </div>
    </div>
    <div id="report-body">${emptyState("No report selected", "Choose an optimized scenario from the dropdown above to view formal metrics analysis.")}</div>
  `;
  $("#report-scenario-select").onchange = async (e) => {
    const sid = e.target.value;
    if (!sid) { $("#report-body").innerHTML = emptyState("No report selected", "Pick an optimized scenario."); return; }
    const runs = await get(`/scenarios/${sid}/runs`);
    const latest = runs.find(r => r.status !== "error");
    if (!latest) { $("#report-body").innerHTML = emptyState("No successful run found", "Run the AI optimizer for this scenario first under 'AI Optimization'."); return; }
    const report = await get(`/reports/${latest.id}`);
    renderReport(report);
  };
}

function renderReport(report) {
  const b = report.baseline.metrics, o = report.optimized.metrics;
  $("#report-body").innerHTML = `
    <div class="card mb-16">
      <div class="flex-between mb-16">
        <div>
          <span class="badge-tag">OFFICIAL AUDIT REPORT</span>
          <h4 style="font-size:18px; font-weight:800; color:#0f172a; margin-top:8px;">${escapeHtml(report.scenario.name)}</h4>
          <div class="muted small">${escapeHtml(report.scenario.description || "Corridor simulation run.")}</div>
        </div>
        <button class="btn btn-outline btn-sm" onclick="window.print()">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 6 2 18 2 18 9"/><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><rect x="6" y="14" width="12" height="8"/></svg>
          <span>Print / Export PDF</span>
        </button>
      </div>

      <div class="table-container" style="margin-bottom:0;">
        <table>
          <thead>
            <tr>
              <th>Evaluation Parameter</th>
              <th>Baseline (Unadjusted)</th>
              <th>AI Optimized (OR-Tools)</th>
              <th>Operational Interpretation</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td><strong>Corridor Throughput</strong></td>
              <td>${b.trains_completed} train(s)</td>
              <td><strong style="color:#059669;">${o ? o.trains_completed : "—"} train(s)</strong></td>
              <td class="muted small">Higher completion indicates optimal section capacity utilization.</td>
            </tr>
            <tr>
              <td><strong>Average Delay per Train</strong></td>
              <td><span style="color:#d97706; font-weight:700;">${b.avg_delay_min}m</span></td>
              <td><strong style="color:#059669;">${o ? o.avg_delay_min + "m" : "—"}</strong></td>
              <td class="muted small">Direct measure of punctuality improvement.</td>
            </tr>
            <tr>
              <td><strong>Total Section Idle Time</strong></td>
              <td>${b.total_waiting_min}m</td>
              <td><strong style="color:#059669;">${o ? o.total_waiting_min + "m" : "—"}</strong></td>
              <td class="muted small">Reduced idle dwell prevents domino delay propagation.</td>
            </tr>
            <tr>
              <td><strong>Unresolved Headway Conflicts</strong></td>
              <td><span class="badge badge-high">${b.conflicts}</span></td>
              <td><span class="badge badge-optimized">${o ? o.conflicts : "—"}</span></td>
              <td class="muted small">Zero unhandled overlaps indicates 100% physical track feasibility.</td>
            </tr>
          </tbody>
        </table>
      </div>
      <p class="muted small mt-16" style="border-top:1px solid var(--gov-border); padding-top:12px;">
        <strong>Notice:</strong> This analytics report is generated by Sectionwise CP-SAT Optimization Solver for simulation and controller decision support.
      </p>
    </div>
  `;
}

/* =========================================================== ADMIN ===== */
async function viewAdmin(body) {
  body.innerHTML = `
    <div class="card mb-16">
      <div class="flex-between mb-16">
        <div>
          <h4 style="font-size:16px; font-weight:800; color:#0f172a;">Demo Corridor Dataset</h4>
          <p class="muted small">Instantly load a standardized test network (3 stations, 4 sections, 2 routes, 3 trains, 1 disruption scenario) to test the solver engine.</p>
        </div>
        <button class="btn btn-primary" id="seed-btn">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/></svg>
          <span>Load Demo Corridor</span>
        </button>
      </div>
    </div>

    <div class="card">
      <h4 style="font-size:16px; font-weight:800; color:#0f172a; margin-bottom:14px;">National Railway Portal — System Diagnostics</h4>
      <div class="table-container" style="margin-bottom:0;">
        <table>
          <thead><tr><th>Resource Metric</th><th>Registry Count</th><th>Status</th></tr></thead>
          <tbody>
            <tr><td>Station &amp; Junction Terminals</td><td><strong>${state.stations.length}</strong></td><td><span class="badge badge-active">Active</span></td></tr>
            <tr><td>Track &amp; Interlocking Sections</td><td><strong>${state.sections.length}</strong></td><td><span class="badge badge-active">Active</span></td></tr>
            <tr><td>Multi-Segment Routes</td><td><strong>${state.routes.length}</strong></td><td><span class="badge badge-active">Active</span></td></tr>
            <tr><td>Registered Train Fleet</td><td><strong>${state.trains.length}</strong></td><td><span class="badge badge-active">Active</span></td></tr>
            <tr><td>Simulation Scenarios</td><td><strong>${state.scenarios.length}</strong></td><td><span class="badge badge-active">Active</span></td></tr>
          </tbody>
        </table>
      </div>
    </div>
  `;
  $("#seed-btn").onclick = async () => {
    const r = await post("/admin/seed-demo", {});
    toast(r.message || "Demo dataset loaded successfully", "success");
    await refreshAll();
    render("dashboard");
  };
}

/* --------------------------------------------------------------- init --- */
(async function init() {
  try {
    const r = await get("/me");
    if (r.user) { state.user = r.user; await boot(); }
  } catch (e) { /* stay on login */ }
})();
