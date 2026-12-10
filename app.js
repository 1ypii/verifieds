const api = "";

const state = { users: [], changes: [], query: "", page: 1 };

const pageSize = 60;

const rows = document.getElementById("rows");
const empty = document.getElementById("empty");
const search = document.getElementById("search");
const pagers = [document.getElementById("pager-top"), document.getElementById("pager-bottom")];
const changesList = document.getElementById("changes-list");
const changesEmpty = document.getElementById("changes-empty");

const profile = document.getElementById("profile");
const profileName = document.getElementById("profile-name");
const profileBody = document.getElementById("profile-body");

const byId = new Map();
const profiles = new Map();
const avatars = new Map();
const pendingAvatars = new Set();

const badge = `<img class="verified-badge" src="badge.png" alt="verified">`;

const placeholder = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 42 42'%3E%3Ccircle cx='21' cy='16' r='7' fill='%234b4f56'/%3E%3Cellipse cx='21' cy='34' rx='12' ry='8' fill='%234b4f56'/%3E%3C/svg%3E";

const changeText = {
  added: "added",
  unverified: "lost badge",
  banned: "terminated"
};

const escMap = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" };

function esc(s) {
  return String(s).replace(/[&<>"]/g, c => escMap[c]);
}

function ago(date) {
  const days = Math.floor((Date.now() - new Date(date + "T00:00:00Z")) / 86400000);
  if (days <= 0) return "today";
  if (days === 1) return "yesterday";
  if (days < 30) return `${days} days ago`;
  if (days < 365) return `${Math.floor(days / 30)} months ago`;
  return `${Math.floor(days / 365)} years ago`;
}

function row(u) {
  return `<a class="user" href="https://www.roblox.com/users/${u.id}/profile" target="_blank" rel="noopener" data-open="${u.id}">
    <div class="user-display"><span class="name-text">${esc(u.displayName)}</span>${badge}</div>
    <img class="avatar" src="${avatars.get(u.id) || placeholder}" data-id="${u.id}" alt="" loading="lazy">
    <div class="user-rows">
      <div><span>username</span><b class="user-handle">@${esc(u.username)}</b></div>
      <div><span>added</span><b>${u.added ? ago(u.added) : "unknown"}</b></div>
    </div>
  </a>`;
}

function feedRow(c) {
  return `<a class="feed-row" href="https://www.roblox.com/users/${c.id}/profile" target="_blank" rel="noopener"${byId.has(c.id) ? ` data-open="${c.id}"` : ""}>
    <img class="feed-avatar" src="${avatars.get(c.id) || placeholder}" data-id="${c.id}" alt="" loading="lazy">
    <div class="feed-info">
      <div class="feed-user"><span>@${esc(c.username)}</span>${c.type === "added" ? badge : ""}</div>
      <div class="feed-when">${ago(c.date)}</div>
    </div>
    <span class="feed-what ${esc(c.type)}">${changeText[c.type] || esc(c.type)}</span>
  </a>`;
}

function filtered() {
  const q = state.query.toLowerCase();
  if (!q) return state.users;
  return state.users.filter(u => (u.username + " " + u.displayName).toLowerCase().includes(q));
}

function pagerHtml(page, last) {
  const nums = new Set([1, last, page - 1, page, page + 1]);
  if (page <= 3) [2, 3, 4, 5].forEach(n => nums.add(n));
  if (page >= last - 2) [last - 1, last - 2, last - 3, last - 4].forEach(n => nums.add(n));
  const list = [...nums].filter(n => n >= 1 && n <= last).sort((a, b) => a - b);
  let html = `<button data-page="${page - 1}" ${page === 1 ? "disabled" : ""} aria-label="previous page">&#9664;</button>`;
  let prev = 0;
  for (const n of list) {
    if (n - prev > 1) html += `<span>...</span>`;
    html += `<button data-page="${n}" ${n === page ? 'class="on"' : ""}>${n}</button>`;
    prev = n;
  }
  return html + `<button data-page="${page + 1}" ${page === last ? "disabled" : ""} aria-label="next page">&#9654;</button>`;
}

function render() {
  const list = filtered();
  const last = Math.max(1, Math.ceil(list.length / pageSize));
  state.page = Math.min(Math.max(state.page, 1), last);
  const slice = list.slice((state.page - 1) * pageSize, state.page * pageSize);
  rows.innerHTML = slice.map(row).join("");
  empty.hidden = list.length > 0;
  const html = last > 1 ? pagerHtml(state.page, last) : "";
  pagers.forEach(el => el.innerHTML = html);
  loadAvatars(slice.map(u => u.id));
}

function renderStats() {
  const today = new Date().toISOString().slice(0, 10);
  const weekAgo = new Date(Date.now() - 6 * 86400000).toISOString().slice(0, 10);
  const removed = state.changes.filter(c => c.type !== "added" && c.date === today);
  document.getElementById("stat-tracked").textContent = state.users.length.toLocaleString();
  document.getElementById("stat-today").textContent = state.users.filter(u => u.added === today).length.toLocaleString();
  document.getElementById("stat-week").textContent = state.users.filter(u => u.added >= weekAgo).length.toLocaleString();
  document.getElementById("stat-removed").textContent = removed.length.toLocaleString();
}

function renderChanges() {
  changesList.innerHTML = state.changes.map(feedRow).join("");
  changesEmpty.hidden = state.changes.length > 0;
  loadAvatars(state.changes.map(c => c.id));
}

function applyAvatars() {
  document.querySelectorAll("img[data-id]").forEach(img => {
    const url = avatars.get(Number(img.dataset.id));
    if (url && img.src !== url) img.src = url;
  });
}

async function loadAvatars(ids) {
  const need = [...new Set(ids)].filter(id => !avatars.has(id) && !pendingAvatars.has(id));
  if (!need.length) return;
  need.forEach(id => pendingAvatars.add(id));
  for (let i = 0; i < need.length; i += 100) {
    const chunk = need.slice(i, i + 100);
    try {
      const res = await fetch(`${api}/api/thumbs?ids=${chunk.join(",")}`);
      if (res.ok) {
        const data = await res.json();
        for (const t of data.data) avatars.set(t.targetId, t.imageUrl);
      }
    } catch {}
    chunk.forEach(id => pendingAvatars.delete(id));
    applyAvatars();
  }
}

async function loadData() {
  try {
    const res = await fetch(`${api}/api/data`, { cache: "no-store" });
    const data = await res.json();
    if (data.updated === state.updated) return;
    state.updated = data.updated;
    state.users = data.users.sort((a, b) =>
      (b.added || "").localeCompare(a.added || "") || a.username.localeCompare(b.username)
    );
    state.changes = data.changes || [];
    document.querySelectorAll("#directory > .spinner, #changes > .spinner").forEach(el => el.remove());
    byId.clear();
    for (const u of state.users) byId.set(u.id, u);
    renderStats();
    render();
    renderChanges();
  } catch {}
}

async function poll() {
  if (document.hidden) return;
  try {
    const res = await fetch(`${api}/api/meta`, { cache: "no-store" });
    const { updated } = await res.json();
    if (updated === state.updated) return;
    await loadData();
  } catch {}
}

function stat(label, value) {
  if (value === null || value === undefined) return "";
  return `<div><span>${label}</span><b>${value}</b></div>`;
}

function count(label, p, value) {
  if (!p) return "";
  if (value === null) return `<div><span>${label}</span><i>roblox didnt share this</i></div>`;
  return stat(label, value.toLocaleString());
}

function groupRow(g) {
  return `<a class="group" href="https://www.roblox.com/communities/${g.id}" target="_blank" rel="noopener">
    <img src="${g.icon || placeholder}" alt="" loading="lazy">
    <div class="group-info">
      <div class="group-name"><span class="name-text">${esc(g.name)}</span>${g.verified ? badge : ""}</div>
      <div class="group-role">${esc(g.role)}, ${g.members.toLocaleString()} members</div>
    </div>
    ${g.owner ? `<span class="pill">owner</span>` : ""}
  </a>`;
}

function gameTile(g) {
  return `<a class="game" href="https://www.roblox.com/games/${g.place}" target="_blank" rel="noopener">
    <img src="${g.icon || placeholder}" alt="" loading="lazy">
    <div class="game-name">${esc(g.name)}</div>
    <div class="game-visits">${g.visits.toLocaleString()} visits</div>
  </a>`;
}

function renderProfile(u, p, failed) {
  const joined = p && p.created
    ? new Date(p.created).toLocaleDateString("en", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" })
    : null;
  let more = `<div class="spinner" role="status" aria-label="loading profile"></div>`;
  if (failed) more = `<p class="profile-note">could not load this profile from roblox right now</p>`;
  if (p) {
    more = "";
    if (p.names && p.names.length) {
      more += `<h3>previous usernames</h3><div class="names">${p.names.map(n => `<span>${esc(n)}</span>`).join("")}</div>`;
    }
    if (p.groups && p.groups.length) {
      more += `<h3>groups <span>${p.groups.length}</span></h3><div class="groups">${p.groups.map(groupRow).join("")}</div>`;
    }
    const games = (p.games || []).filter(g => g.place);
    if (games.length) {
      more += `<h3>games</h3><div class="games">${games.map(gameTile).join("")}</div>`;
    }
  }
  profileName.textContent = u.displayName;
  profileBody.innerHTML = `<div class="profile-top">
    <div class="profile-side">
      <img class="profile-avatar" src="${(p && p.avatar) || avatars.get(u.id) || placeholder}" alt="">
      <a class="button" href="https://www.roblox.com/users/${u.id}/profile" target="_blank" rel="noopener">view on roblox</a>
    </div>
    <div class="profile-stats">
      ${stat("username", `@${esc(u.username)}`)}
      ${stat("user id", u.id)}
      ${count("followers", p, p && p.followers)}
      ${count("friends", p, p && p.friends)}
      ${stat("joined roblox", joined)}
      ${stat("added to registry", u.added ? ago(u.added) : null)}
    </div>
  </div>
  ${more}`;
}

async function openProfile(id) {
  const u = byId.get(id);
  if (!u) return;
  state.open = id;
  renderProfile(u, profiles.get(id));
  profileBody.scrollTop = 0;
  if (!profile.open) {
    profile.showModal();
    profile.focus();
  }
  if (profiles.has(id)) return;
  let data = null;
  try {
    const res = await fetch(`${api}/api/profile?id=${id}`);
    if (res.ok) data = await res.json();
  } catch {}
  if (data) profiles.set(id, data);
  if (state.open !== id || !profile.open) return;
  renderProfile(u, data, !data);
}

document.addEventListener("click", e => {
  if (e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey) return;
  const link = e.target.closest("a[data-open]");
  if (!link) return;
  e.preventDefault();
  openProfile(Number(link.dataset.open));
});

profile.addEventListener("click", e => {
  if (e.target === profile) profile.close();
});

document.getElementById("profile-close").addEventListener("click", () => profile.close());

setInterval(poll, 60000);

loadData();

search.addEventListener("input", e => {
  state.query = e.target.value;
  state.page = 1;
  render();
});

pagers.forEach(el => el.addEventListener("click", e => {
  const btn = e.target.closest("button[data-page]");
  if (!btn) return;
  state.page = Number(btn.dataset.page);
  render();
  if (el === pagers[1]) document.getElementById("directory").scrollIntoView();
}));
