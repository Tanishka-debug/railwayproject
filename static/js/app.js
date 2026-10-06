/* Sectionwise — dashboard frontend.
   Talks to the Flask REST API (same origin) defined in app.py.
   No build step: vanilla JS, fetch, and Chart.js (loaded via CDN in index.html). */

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

$("#register-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  $("#register-error").textContent = "";
  try {
    await post("/register", {
      name: $("#reg-name").value, email: $("#reg-email").value, password: $("#reg-password").value,
    });
    toast("Account created — sign in below", "success");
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
  $("#user-role").textContent = state.user.role;
  $("#user-avatar").textContent = state.user.name.slice(0, 1).toUpperCase();
  if (state.user.role === "admin") $(".admin-only").classList.remove("hidden");
  await refreshAll();
  render("dashboard");
  tickClock();
  setInterval(tickClock, 1000);
}

function tickClock() {
  $("#clock").textContent = new Date().toLocaleTimeString();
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

const TITLES = {
  dashboard: "Dashboard", network: "Network Management", trains: "Train Management",
  scenarios: "Scenario & Event Management", optimize: "AI Optimization", reports: "Reports & Comparison",
  admin: "Administration",
};

async function render(view) {
  $$(".nav-item").forEach((b) => b.classList.toggle("active", b.dataset.view === view));
  $("#view-title").textContent = TITLES[view] || view;
  const body = $("#view-body");
  body.innerHTML = `<div class="empty-state">Loading…</div>`;
  try {
    if (view === "dashboard") await viewDashboard(body);
    else if (view === "network") await viewNetwork(body);
    else if (view === "trains") await viewTrains(body);
    else if (view === "scenarios") await viewScenarios(body);
    else if (view === "optimize") await viewOptimize(body);
    else if (view === "reports") await viewReports(body);
    else if (view === "admin") await viewAdmin(body);
  } catch (err) {
    body.innerHTML = `<div class="empty-state">${escapeHtml(err.message)}</div>`;
  }
}

function escapeHtml(s) {
  return String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

/* =========================================================== DASHBOARD */
async function viewDashboard(body) {
  await refreshAll();
  const activeTrains = state.trains.filter(t => t.status !== "cancelled").length;
  let conflictCount = 0, avgDelay = "—", throughput = "—";
  let latestScenario = state.scenarios[0];
  let conflicts = [];

  if (latestScenario) {
    try {
      const c = await get(`/scenarios/${latestScenario.id}/conflicts`);
      conflicts = c.conflicts; conflictCount = c.conflict_count;
    } catch (e) { /* scenario may be incomplete */ }
  }

  body.innerHTML = `
    <div class="grid grid-4">
      <div class="card"><div class="card-title">Active Trains</div>
        <div class="kpi-value">${activeTrains}</div>
        <div class="kpi-sub">${state.trains.length} total in system</div></div>
      <div class="card"><div class="card-title">Conflicts Detected</div>
        <div class="kpi-value ${conflictCount ? "red" : "green"}">${conflictCount}</div>
        <div class="kpi-sub">${latestScenario ? escapeHtml(latestScenario.name) : "no scenario yet"}</div></div>
      <div class="card"><div class="card-title">Network Sections</div>
        <div class="kpi-value">${state.sections.length}</div>
        <div class="kpi-sub">${state.sections.filter(s => s.status === "blocked").length} blocked</div></div>
      <div class="card"><div class="card-title">Scenarios</div>
        <div class="kpi-value">${state.scenarios.length}</div>
        <div class="kpi-sub">${state.scenarios.filter(s => s.status === "optimized").length} optimized</div></div>
    </div>

    <div class="section-head"><h3>Alerts</h3></div>
    <div id="dash-alerts"></div>

    <div class="section-head"><h3>Fleet Status</h3></div>
    ${state.trains.length ? `
    <table><thead><tr><th>Train</th><th>Type</th><th>Route</th><th>Priority</th><th>Planned</th><th>Status</th></tr></thead>
    <tbody>${state.trains.map(t => `
      <tr><td>${escapeHtml(t.train_number)} ${t.name ? "· " + escapeHtml(t.name) : ""}</td>
      <td>${escapeHtml(t.type)}</td><td>${escapeHtml(t.route_name || "—")}</td>
      <td><span class="badge badge-${t.priority}">${t.priority}</span></td>
      <td>${escapeHtml(t.planned_time)}</td>
      <td><span class="badge badge-${t.status}">${t.status}</span></td></tr>`).join("")}
    </tbody></table>` : emptyState("No trains yet", "Add trains under Train Management to see fleet status here.")}
  `;

  const alertsEl = $("#dash-alerts");
  if (!state.trains.length) {
    alertsEl.innerHTML = emptyState("Nothing to report", "Set up your network and trains to start monitoring.");
  } else if (conflictCount > 0) {
    alertsEl.innerHTML = conflicts.slice(0, 5).map(c => `
      <div class="alert alert-red"><span class="dot dot-red"></span>
        <div>Conflict on section ${sectionName(c.section_id)}: trains ${trainNumber(c.train_a)} (${c.a_window.join("–")})
        and ${trainNumber(c.train_b)} (${c.b_window.join("–")}) overlap within the minimum separation window.</div></div>
    `).join("") + (conflictCount > 5 ? `<div class="muted small">+ ${conflictCount - 5} more — see Optimization.</div>` : "");
  } else {
    alertsEl.innerHTML = `<div class="alert alert-green"><span class="dot dot-green"></span>
      <div>No conflicts detected in the latest scenario.</div></div>`;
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
      <button class="tab-btn active" data-tab="stations">Stations</button>
      <button class="tab-btn" data-tab="sections">Sections</button>
      <button class="tab-btn" data-tab="routes">Routes</button>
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
      <div class="panel-toolbar"><button class="btn btn-primary btn-sm" id="add-station">+ Add station</button></div>
      ${state.stations.length ? `<table><thead><tr><th>Code</th><th>Name</th><th></th></tr></thead>
        <tbody>${state.stations.map(s => `<tr><td>${escapeHtml(s.code)}</td><td>${escapeHtml(s.name)}</td>
          <td class="text-right"><button class="icon-btn" data-del-station="${s.id}">✕</button></td></tr>`).join("")}</tbody></table>`
        : emptyState("No stations yet", "Add the stations your routes connect.")}
    `;
    $("#add-station").onclick = () => openStationModal();
    $$("[data-del-station]", el).forEach(b => b.onclick = async () => {
      try { await del(`/stations/${b.dataset.delStation}`); await refreshAll(); renderNetworkTab("stations"); toast("Station removed", "success"); }
      catch (e) { toast(e.message, "error"); }
    });
  }
  if (tab === "sections") {
    el.innerHTML = `
      <div class="panel-toolbar"><button class="btn btn-primary btn-sm" id="add-section">+ Add section</button></div>
      ${state.sections.length ? `<table><thead><tr><th>Name</th><th>Type</th><th>Min. Separation</th><th>Status</th><th></th></tr></thead>
        <tbody>${state.sections.map(s => `<tr><td>${escapeHtml(s.name)}</td><td>${escapeHtml(s.type)}</td>
          <td>${s.min_separation} min</td>
          <td><span class="badge badge-${s.status}">${s.status}</span></td>
          <td class="text-right">
            <button class="icon-btn" style="color:var(--signal-amber)" data-toggle-block="${s.id}" title="Toggle blocked">⟲</button>
            <button class="icon-btn" data-del-section="${s.id}">✕</button></td></tr>`).join("")}</tbody></table>`
        : emptyState("No sections yet", "Sections are the shared track/junction/platform resources trains compete for.")}
    `;
    $("#add-section").onclick = () => openSectionModal();
    $$("[data-toggle-block]", el).forEach(b => b.onclick = async () => {
      const sec = state.sections.find(s => s.id == b.dataset.toggleBlock);
      try {
        await put(`/sections/${sec.id}`, { status: sec.status === "blocked" ? "active" : "blocked" });
        await refreshAll(); renderNetworkTab("sections"); toast("Section updated", "success");
      } catch (e) { toast(e.message, "error"); }
    });
    $$("[data-del-section]", el).forEach(b => b.onclick = async () => {
      try { await del(`/sections/${b.dataset.delSection}`); await refreshAll(); renderNetworkTab("sections"); toast("Section removed", "success"); }
      catch (e) { toast(e.message, "error"); }
    });
  }
  if (tab === "routes") {
    el.innerHTML = `
      <div class="panel-toolbar"><button class="btn btn-primary btn-sm" id="add-route">+ Add route</button></div>
      ${state.routes.length ? state.routes.map(r => `
        <div class="card mb-16">
          <div class="flex-between"><h4>${escapeHtml(r.name)}</h4>
            <button class="icon-btn" data-del-route="${r.id}">✕</button></div>
          <div class="muted small mb-16">${escapeHtml(r.source_station || "—")} → ${escapeHtml(r.destination_station || "—")} · ${r.total_distance} km</div>
          <table><thead><tr><th>#</th><th>Section</th><th>Travel time</th></tr></thead>
          <tbody>${r.segments.map(s => `<tr><td>${s.sequence + 1}</td><td>${escapeHtml(s.section_name)}</td><td>${s.travel_time} min</td></tr>`).join("")}</tbody></table>
        </div>`).join("") : emptyState("No routes yet", "A route is an ordered sequence of sections a train travels through.")}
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
    <div class="modal-head"><h3>${escapeHtml(title)}</h3><button class="modal-close">&times;</button></div>
    <form id="modal-form">${innerHtml}<button type="submit" class="btn btn-primary btn-block mt-16">Save</button></form>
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
  openModal("Add station", `
    <div class="form-row"><label>Name</label><input name="name" required placeholder="e.g. Central Junction"></div>
    <div class="form-row"><label>Code</label><input name="code" required placeholder="e.g. S1"></div>
  `, async (fd, modal) => {
    await post("/stations", { name: fd.get("name"), code: fd.get("code") });
    await refreshAll(); modal.remove(); renderNetworkTab("stations"); toast("Station added", "success");
  });
}

function openSectionModal() {
  openModal("Add section", `
    <div class="form-row"><label>Name</label><input name="name" required placeholder="e.g. Section A"></div>
    <div class="form-row"><label>Type</label>
      <select name="type"><option value="track">Track</option><option value="junction">Junction</option><option value="platform">Platform</option></select></div>
    <div class="form-grid">
      <div class="form-row"><label>Capacity</label><input name="capacity" type="number" min="1" value="1"></div>
      <div class="form-row"><label>Min. separation (min)</label><input name="min_separation" type="number" min="0" value="3"></div>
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
    <div class="form-grid seg-row" data-seg="${i}">
      <div class="form-row"><label>Section ${i + 1}</label>
        <select name="seg_section_${i}">${state.sections.map(s => `<option value="${s.id}">${escapeHtml(s.name)}</option>`).join("")}</select></div>
      <div class="form-row"><label>Travel time (min)</label><input name="seg_time_${i}" type="number" min="1" value="5"></div>
    </div>`;
  const modal = openModal("Add route", `
    <div class="form-row"><label>Name</label><input name="name" required placeholder="e.g. S1 to S3 via A"></div>
    <div class="form-grid">
      <div class="form-row"><label>Source station</label>
        <select name="source_station_id"><option value="">—</option>${state.stations.map(s => `<option value="${s.id}">${escapeHtml(s.name)}</option>`).join("")}</select></div>
      <div class="form-row"><label>Destination station</label>
        <select name="destination_station_id"><option value="">—</option>${state.stations.map(s => `<option value="${s.id}">${escapeHtml(s.name)}</option>`).join("")}</select></div>
    </div>
    <div class="form-row"><label>Total distance (km)</label><input name="total_distance" type="number" value="0"></div>
    <div id="segments">${segRow(0)}</div>
    <button type="button" class="btn btn-ghost btn-sm mt-16" id="add-seg">+ Add section to route</button>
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
    await refreshAll(); modal2.remove(); renderNetworkTab("routes"); toast("Route added", "success");
  });
  $("#add-seg", modal).onclick = () => {
    $("#segments", modal).insertAdjacentHTML("beforeend", segRow(segCount));
    segCount++;
  };
}

/* =========================================================== TRAINS ===== */
async function viewTrains(body) {
  body.innerHTML = `
    <div class="panel-toolbar"><button class="btn btn-primary btn-sm" id="add-train">+ Add train</button></div>
    ${state.trains.length ? `<table><thead><tr><th>Number</th><th>Name</th><th>Type</th><th>Route</th><th>Priority</th><th>Planned</th><th>Status</th><th></th></tr></thead>
    <tbody>${state.trains.map(t => `<tr>
      <td>${escapeHtml(t.train_number)}</td><td>${escapeHtml(t.name || "—")}</td><td>${escapeHtml(t.type)}</td>
      <td>${escapeHtml(t.route_name || "—")}</td>
      <td><span class="badge badge-${t.priority}">${t.priority}</span></td>
      <td>${escapeHtml(t.planned_time)}</td>
      <td><span class="badge badge-${t.status}">${t.status}</span></td>
      <td class="text-right"><button class="icon-btn" data-del-train="${t.id}">✕</button></td>
    </tr>`).join("")}</tbody></table>` : emptyState("No trains yet", "Add a train, assign it a route, priority, and planned departure time.")}
  `;
  $("#add-train").onclick = () => openTrainModal();
  $$("[data-del-train]", body).forEach(b => b.onclick = async () => {
    try { await del(`/trains/${b.dataset.delTrain}`); await refreshAll(); viewTrains(body); toast("Train cancelled", "success"); }
    catch (e) { toast(e.message, "error"); }
  });
}

function openTrainModal() {
  if (!state.routes.length) { toast("Add a route first (Network → Routes)", "error"); return; }
  openModal("Add train", `
    <div class="form-grid">
      <div class="form-row"><label>Train number</label><input name="train_number" required placeholder="e.g. TRN-101"></div>
      <div class="form-row"><label>Name</label><input name="name" placeholder="optional"></div>
    </div>
    <div class="form-grid">
      <div class="form-row"><label>Type</label>
        <select name="type"><option value="passenger">Passenger</option><option value="express">Express</option><option value="freight">Freight</option></select></div>
      <div class="form-row"><label>Priority</label>
        <select name="priority"><option value="normal">Normal</option><option value="high">High</option><option value="low">Low</option></select></div>
    </div>
    <div class="form-row"><label>Route</label>
      <select name="route_id">${state.routes.map(r => `<option value="${r.id}">${escapeHtml(r.name)}</option>`).join("")}</select></div>
    <div class="form-row"><label>Planned departure (HH:MM)</label><input name="planned_time" type="time" required value="10:00"></div>
  `, async (fd, modal) => {
    await post("/trains", {
      train_number: fd.get("train_number"), name: fd.get("name"), type: fd.get("type"),
      priority: fd.get("priority"), route_id: parseInt(fd.get("route_id")), planned_time: fd.get("planned_time"),
    });
    await refreshAll(); modal.remove(); viewTrains($("#view-body")); toast("Train added", "success");
  });
}

/* ========================================================= SCENARIOS === */
async function viewScenarios(body) {
  body.innerHTML = `
    <div class="grid grid-2">
      <div>
        <div class="panel-toolbar"><button class="btn btn-primary btn-sm" id="add-scenario">+ New scenario</button></div>
        ${state.scenarios.length ? state.scenarios.map(s => `
          <div class="card mb-16 scenario-card" data-sc="${s.id}" style="cursor:pointer; ${state.activeScenario && state.activeScenario.id === s.id ? "border-color:var(--signal-blue)" : ""}">
            <div class="flex-between"><h4>${escapeHtml(s.name)}</h4><span class="badge badge-${s.status}">${s.status}</span></div>
            <div class="muted small">${escapeHtml(s.description || "no description")}</div>
            <div class="muted small mt-16">${s.trains.length} train(s) · ${s.events.length} event(s)</div>
          </div>`).join("") : emptyState("No scenarios yet", "Create a scenario, add trains, then simulate delays or blockages.")}
      </div>
      <div id="scenario-detail">${emptyState("Select a scenario", "Choose a scenario on the left to manage its trains and events.")}</div>
    </div>
  `;
  $("#add-scenario").onclick = () => openScenarioModal();
  $$(".scenario-card", body).forEach(c => c.onclick = () => openScenarioDetail(parseInt(c.dataset.sc)));
  if (state.activeScenario) openScenarioDetail(state.activeScenario.id);
}

function openScenarioModal() {
  openModal("New scenario", `
    <div class="form-row"><label>Name</label><input name="name" required placeholder="e.g. Morning peak conflict"></div>
    <div class="form-row"><label>Description</label><textarea name="description" rows="3"></textarea></div>
    <div class="form-row"><label>Include trains</label>
      <div class="pill-row" id="train-pills">${state.trains.map(t => `<span class="pill" data-train="${t.id}">${escapeHtml(t.train_number)}</span>`).join("") || '<span class="muted small">No trains available yet</span>'}</div>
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
      <div class="flex-between"><h4>${escapeHtml(sc.name)}</h4>
        <button class="icon-btn" id="del-scenario">✕</button></div>
      <div class="muted small mb-16">${escapeHtml(sc.description || "")}</div>

      <div class="section-head"><h3>Trains in scenario</h3>
        <button class="btn btn-ghost btn-sm" id="add-sc-train">+ Add train</button></div>
      ${sc.trains.length ? `<table><thead><tr><th>Train</th><th>Priority</th><th>Planned</th></tr></thead>
        <tbody>${sc.trains.map(t => `<tr><td>${escapeHtml(t.train_number)}</td><td>${escapeHtml(t.priority)}</td><td>${escapeHtml(t.planned_time)}</td></tr>`).join("")}</tbody></table>`
        : emptyState("No trains", "Add trains to this scenario.")}

      <div class="section-head"><h3>Simulated events</h3>
        <button class="btn btn-ghost btn-sm" id="add-event">+ Add event</button></div>
      ${sc.events.length ? `<table><thead><tr><th>Type</th><th>Target</th><th>Value</th><th>Note</th></tr></thead>
        <tbody>${sc.events.map(e => `<tr><td>${escapeHtml(e.type)}</td>
          <td>${e.train_id ? trainNumber(e.train_id) : (e.section_id ? sectionName(e.section_id) : "—")}</td>
          <td>${escapeHtml(e.value || "—")}</td><td class="muted">${escapeHtml(e.description || "")}</td></tr>`).join("")}</tbody></table>`
        : emptyState("No events", "Simulate a delay, blockage, altered running time, or priority change.")}

      <div class="section-head"><h3>Actions</h3></div>
      <div class="panel-toolbar">
        <button class="btn btn-sm" id="validate-sc">Validate scenario</button>
        <button class="btn btn-sm" id="check-conflicts">Check conflicts</button>
        <button class="btn btn-primary btn-sm" id="goto-optimize">Run optimization →</button>
      </div>
      <div id="sc-action-result"></div>
    </div>
  `;
  $("#del-scenario").onclick = async () => {
    if (!confirm("Delete this scenario?")) return;
    await del(`/scenarios/${sc.id}`); state.activeScenario = null; await refreshAll(); viewScenarios($("#view-body"));
  };
  $("#add-sc-train").onclick = () => {
    openModal("Add train to scenario", `
      <div class="form-row"><label>Train</label>
        <select name="train_id">${state.trains.map(t => `<option value="${t.id}">${escapeHtml(t.train_number)}</option>`).join("")}</select></div>
      <div class="form-row"><label>Override planned time (optional)</label><input name="planned_time" type="time"></div>
      <div class="form-row"><label>Override priority (optional)</label>
        <select name="priority"><option value="">—</option><option value="high">High</option><option value="normal">Normal</option><option value="low">Low</option></select></div>
    `, async (fd, modal) => {
      await post(`/scenarios/${sc.id}/trains`, {
        train_id: parseInt(fd.get("train_id")), planned_time: fd.get("planned_time") || null, priority: fd.get("priority") || null,
      });
      await refreshAll(); modal.remove(); openScenarioDetail(sc.id); toast("Train added to scenario", "success");
    });
  };
  $("#add-event").onclick = () => {
    const modal = openModal("Add event", `
      <div class="form-row"><label>Type</label>
        <select name="type" id="event-type">
          <option value="delay">Delay a train</option>
          <option value="blockage">Block a section</option>
          <option value="priority_change">Change train priority</option>
          <option value="time_change">Alter running time</option>
        </select></div>
      <div id="event-fields"></div>
      <div class="form-row"><label>Description</label><input name="description" placeholder="optional note"></div>
    `, async (fd, modal2) => {
      await post("/events", {
        scenario_id: sc.id, type: fd.get("type"), description: fd.get("description"),
        train_id: fd.get("train_id") ? parseInt(fd.get("train_id")) : null,
        section_id: fd.get("section_id") ? parseInt(fd.get("section_id")) : null,
        value: fd.get("value"), start_time: fd.get("start_time"), end_time: fd.get("end_time"),
      });
      await refreshAll(); modal2.remove(); openScenarioDetail(sc.id); toast("Event added", "success");
    });
    const fieldsEl = $("#event-fields", modal);
    const renderFields = (type) => {
      if (type === "delay") fieldsEl.innerHTML = `
        <div class="form-row"><label>Train</label><select name="train_id">${sc.trains.map(t => `<option value="${t.train_id}">${escapeHtml(t.train_number)}</option>`).join("")}</select></div>
        <div class="form-row"><label>Delay (minutes)</label><input name="value" type="number" value="10"></div>`;
      else if (type === "blockage") fieldsEl.innerHTML = `
        <div class="form-row"><label>Section</label><select name="section_id">${state.sections.map(s => `<option value="${s.id}">${escapeHtml(s.name)}</option>`).join("")}</select></div>
        <div class="form-grid">
          <div class="form-row"><label>Blocked from</label><input name="start_time" type="time" value="10:00"></div>
          <div class="form-row"><label>Blocked until</label><input name="end_time" type="time" value="11:00"></div>
        </div>`;
      else if (type === "priority_change") fieldsEl.innerHTML = `
        <div class="form-row"><label>Train</label><select name="train_id">${sc.trains.map(t => `<option value="${t.train_id}">${escapeHtml(t.train_number)}</option>`).join("")}</select></div>
        <div class="form-row"><label>New priority</label><select name="value"><option value="high">High</option><option value="normal">Normal</option><option value="low">Low</option></select></div>`;
      else fieldsEl.innerHTML = `
        <div class="form-row"><label>Train</label><select name="train_id">${sc.trains.map(t => `<option value="${t.train_id}">${escapeHtml(t.train_number)}</option>`).join("")}</select></div>
        <div class="form-row"><label>New departure time</label><input name="value" type="time" value="10:00"></div>`;
    };
    renderFields("delay");
    $("#event-type", modal).onchange = (e) => renderFields(e.target.value);
  };
  $("#validate-sc").onclick = async () => {
    const r = await get(`/scenarios/${sc.id}/validate`);
    $("#sc-action-result").innerHTML = r.valid
      ? `<div class="alert alert-green"><span class="dot dot-green"></span><div>Scenario is complete and valid.</div></div>`
      : `<div class="alert alert-red"><span class="dot dot-red"></span><div>${r.errors.map(escapeHtml).join("<br>")}</div></div>`;
  };
  $("#check-conflicts").onclick = async () => {
    try {
      const r = await get(`/scenarios/${sc.id}/conflicts`);
      $("#sc-action-result").innerHTML = r.conflict_count === 0
        ? `<div class="alert alert-green"><span class="dot dot-green"></span><div>No conflicts detected.</div></div>`
        : r.conflicts.map(c => `<div class="alert alert-red"><span class="dot dot-red"></span><div>
            ${sectionName(c.section_id)}: ${trainNumber(c.train_a)} (${c.a_window.join("–")}) vs ${trainNumber(c.train_b)} (${c.b_window.join("–")})</div></div>`).join("");
    } catch (e) { $("#sc-action-result").innerHTML = `<div class="alert alert-red">${escapeHtml(e.message)}</div>`; }
  };
  $("#goto-optimize").onclick = () => render("optimize");
}

/* ========================================================= OPTIMIZE ==== */
async function viewOptimize(body) {
  body.innerHTML = `
    <div class="panel-toolbar">
      <select id="opt-scenario-select"><option value="">Select a scenario…</option>
        ${state.scenarios.map(s => `<option value="${s.id}" ${state.activeScenario && state.activeScenario.id === s.id ? "selected" : ""}>${escapeHtml(s.name)}</option>`).join("")}</select>
      <button class="btn btn-primary btn-sm" id="run-opt-btn">Run optimization</button>
    </div>
    <div id="opt-result">${emptyState("No run yet", "Choose a scenario and run the AI optimizer to see a conflict-free recommended schedule.")}</div>
  `;
  $("#run-opt-btn").onclick = async () => {
    const sid = $("#opt-scenario-select").value;
    if (!sid) { toast("Select a scenario first", "error"); return; }
    const resultEl = $("#opt-result");
    resultEl.innerHTML = `<div class="empty-state">Running constraint solver…</div>`;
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
    resultEl.innerHTML = `<div class="alert alert-red"><span class="dot dot-red"></span>
      <div>${escapeHtml(r.message || "No feasible schedule found under the current constraints.")}</div></div>`;
    return;
  }
  const cmp = r.comparison;
  resultEl.innerHTML = `
    <div class="alert alert-green"><span class="dot dot-green"></span>
      <div>Feasible schedule found (${escapeHtml(r.run.algorithm)}, status: ${escapeHtml(r.run.status)}). All section conflicts resolved.</div></div>

    <div class="grid grid-3 mb-16">
      <div class="card"><div class="card-title">Conflicts</div>
        <div class="kpi-value red">${cmp.baseline.conflicts}</div><div class="kpi-sub">→ <span style="color:var(--signal-green)">${cmp.optimized.conflicts}</span> after optimization</div></div>
      <div class="card"><div class="card-title">Avg delay / train</div>
        <div class="kpi-value amber">${cmp.baseline.avg_delay_min}m</div><div class="kpi-sub">→ ${cmp.optimized.avg_delay_min}m recommended</div></div>
      <div class="card"><div class="card-title">Total waiting time</div>
        <div class="kpi-value">${cmp.baseline.total_waiting_min}m</div><div class="kpi-sub">→ ${cmp.optimized.total_waiting_min}m recommended</div></div>
    </div>

    <div class="section-head"><h3>Recommended order</h3></div>
    <table><thead><tr><th>Order</th><th>Train</th><th>Original</th><th>Recommended</th><th>Delay applied</th></tr></thead>
    <tbody>${r.run.recommendations.sort((a,b) => a.new_order - b.new_order).map(rec => `
      <tr><td>${rec.new_order}</td><td>${escapeHtml(rec.train_number)}</td><td>${rec.original_time}</td>
      <td><strong>${rec.recommended_time}</strong></td><td>${rec.expected_delay_min > 0 ? "+" + rec.expected_delay_min + "m" : "on time"}</td></tr>
    `).join("")}</tbody></table>

    <div class="section-head"><h3>Timeline (recommended)</h3></div>
    <canvas id="timeline-chart" height="90"></canvas>
    <p class="muted small mt-16">Full report with baseline vs optimized breakdown available under Reports.</p>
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
        { label: "Original", data: data.map(d => d.orig), backgroundColor: "#8CA0BD55" },
        { label: "Recommended", data: data.map(d => d.rec), backgroundColor: "#4C8DF2" },
      ],
    },
    options: {
      indexAxis: "y",
      scales: {
        x: { ticks: { color: "#8CA0BD", callback: (v) => String(Math.floor(v/60)).padStart(2,"0")+":"+String(v%60).padStart(2,"0") }, grid: { color: "#253046" } },
        y: { ticks: { color: "#E7EDF5" }, grid: { color: "#253046" } },
      },
      plugins: { legend: { labels: { color: "#E7EDF5" } } },
    },
  });
}

/* ========================================================== REPORTS ==== */
async function viewReports(body) {
  body.innerHTML = `
    <div class="panel-toolbar">
      <select id="report-scenario-select"><option value="">Select a scenario…</option>
        ${state.scenarios.filter(s => s.status === "optimized").map(s => `<option value="${s.id}">${escapeHtml(s.name)}</option>`).join("")}</select>
    </div>
    <div id="report-body">${emptyState("No report selected", "Pick an optimized scenario to compare its baseline and recommended schedules.")}</div>
  `;
  $("#report-scenario-select").onchange = async (e) => {
    const sid = e.target.value;
    if (!sid) { $("#report-body").innerHTML = emptyState("No report selected", "Pick an optimized scenario."); return; }
    const runs = await get(`/scenarios/${sid}/runs`);
    const latest = runs.find(r => r.status !== "error");
    if (!latest) { $("#report-body").innerHTML = emptyState("No successful run", "Run the optimizer for this scenario first."); return; }
    const report = await get(`/reports/${latest.id}`);
    renderReport(report);
  };
}

function renderReport(report) {
  const b = report.baseline.metrics, o = report.optimized.metrics;
  $("#report-body").innerHTML = `
    <div class="card mb-16">
      <h4>${escapeHtml(report.scenario.name)}</h4>
      <div class="muted small">${escapeHtml(report.scenario.description || "")}</div>
    </div>
    <table>
      <thead><tr><th>Metric</th><th>Baseline</th><th>Optimized</th><th>Interpretation</th></tr></thead>
      <tbody>
        <tr><td>Trains completed</td><td>${b.trains_completed}</td><td>${o ? o.trains_completed : "—"}</td><td class="muted small">Higher indicates improved throughput</td></tr>
        <tr><td>Average delay per train</td><td>${b.avg_delay_min}m</td><td>${o ? o.avg_delay_min + "m" : "—"}</td><td class="muted small">Lower indicates improved punctuality</td></tr>
        <tr><td>Total waiting time</td><td>${b.total_waiting_min}m</td><td>${o ? o.total_waiting_min + "m" : "—"}</td><td class="muted small">Lower indicates less idle time</td></tr>
        <tr><td>Unresolved conflicts</td><td>${b.conflicts}</td><td>${o ? o.conflicts : "—"}</td><td class="muted small">Lower indicates better feasibility</td></tr>
      </tbody>
    </table>
    <p class="muted small mt-16">This is a simulation-based prototype comparison, not a measurement from live railway operations.</p>
  `;
}

/* =========================================================== ADMIN ===== */
async function viewAdmin(body) {
  body.innerHTML = `
    <div class="card mb-16">
      <h4>Demo data</h4>
      <p class="muted small">Load a small demo network (3 stations, 4 sections, 2 routes, 3 trains, 1 scenario with a delay event) to explore the system quickly.</p>
      <button class="btn btn-primary btn-sm" id="seed-btn">Load demo data</button>
    </div>
    <div class="card">
      <h4>System snapshot</h4>
      <table><tbody>
        <tr><td>Stations</td><td>${state.stations.length}</td></tr>
        <tr><td>Sections</td><td>${state.sections.length}</td></tr>
        <tr><td>Routes</td><td>${state.routes.length}</td></tr>
        <tr><td>Trains</td><td>${state.trains.length}</td></tr>
        <tr><td>Scenarios</td><td>${state.scenarios.length}</td></tr>
      </tbody></table>
    </div>
  `;
  $("#seed-btn").onclick = async () => {
    const r = await post("/admin/seed-demo", {});
    toast(r.message || "Demo data loaded", "success");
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
