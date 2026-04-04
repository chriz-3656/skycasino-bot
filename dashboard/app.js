const currency = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  maximumFractionDigits: 0
});
const ADMIN_KEY_STORAGE_KEY = "skycasino_admin_key";

const state = {
  adminKey: "",
  userPage: 1,
  userLimit: 12,
  userSearch: "",
  commandsExpanded: false
};

function formatDuration(ms) {
  if (!Number.isFinite(ms) || ms <= 0) {
    return "0s";
  }

  const totalSeconds = Math.floor(ms / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  return [hours && `${hours}h`, minutes && `${minutes}m`, `${seconds}s`].filter(Boolean).join(" ");
}

function setText(id, value) {
  const element = document.getElementById(id);
  if (element) {
    element.textContent = value;
  }
}

function drawLineChart(canvasId, points, color, formatter) {
  const canvas = document.getElementById(canvasId);
  if (!canvas) {
    return;
  }

  const ctx = canvas.getContext("2d");
  const width = canvas.width = canvas.clientWidth * window.devicePixelRatio;
  const height = canvas.height = 180 * window.devicePixelRatio;
  const padding = 28 * window.devicePixelRatio;

  ctx.clearRect(0, 0, width, height);
  ctx.fillStyle = "#111827";
  ctx.fillRect(0, 0, width, height);

  if (!points.length) {
    ctx.fillStyle = "#94a3b8";
    ctx.font = `${14 * window.devicePixelRatio}px sans-serif`;
    ctx.fillText("No data yet", padding, height / 2);
    return;
  }

  const values = points.map((point) => point.value);
  const minValue = Math.min(...values);
  const maxValue = Math.max(...values);
  const range = Math.max(1, maxValue - minValue);

  ctx.strokeStyle = "#334155";
  ctx.lineWidth = 1;
  for (let i = 0; i < 4; i += 1) {
    const y = padding + ((height - padding * 2) / 3) * i;
    ctx.beginPath();
    ctx.moveTo(padding, y);
    ctx.lineTo(width - padding, y);
    ctx.stroke();
  }

  ctx.strokeStyle = color;
  ctx.lineWidth = 3 * window.devicePixelRatio;
  ctx.beginPath();

  points.forEach((point, index) => {
    const x = padding + ((width - padding * 2) / Math.max(1, points.length - 1)) * index;
    const y = height - padding - ((point.value - minValue) / range) * (height - padding * 2);

    if (index === 0) {
      ctx.moveTo(x, y);
    } else {
      ctx.lineTo(x, y);
    }
  });

  ctx.stroke();

  ctx.fillStyle = "#94a3b8";
  ctx.font = `${12 * window.devicePixelRatio}px sans-serif`;
  ctx.fillText(formatter(maxValue), padding, padding - 8);
  ctx.fillText(formatter(minValue), padding, height - 10);
}

function drawBarChart(canvasId, items, color, formatter) {
  const canvas = document.getElementById(canvasId);
  if (!canvas) {
    return;
  }

  const ctx = canvas.getContext("2d");
  const width = canvas.width = canvas.clientWidth * window.devicePixelRatio;
  const height = canvas.height = 180 * window.devicePixelRatio;
  const padding = 24 * window.devicePixelRatio;

  ctx.clearRect(0, 0, width, height);
  ctx.fillStyle = "#111827";
  ctx.fillRect(0, 0, width, height);

  if (!items.length) {
    ctx.fillStyle = "#94a3b8";
    ctx.font = `${14 * window.devicePixelRatio}px sans-serif`;
    ctx.fillText("No data yet", padding, height / 2);
    return;
  }

  const max = Math.max(...items.map((item) => item.value), 1);
  const barWidth = (width - padding * 2) / items.length - 10;

  items.forEach((item, index) => {
    const barHeight = ((height - padding * 2) * item.value) / max;
    const x = padding + index * ((width - padding * 2) / items.length);
    const y = height - padding - barHeight;

    ctx.fillStyle = color;
    ctx.fillRect(x, y, barWidth, barHeight);

    ctx.fillStyle = "#94a3b8";
    ctx.font = `${11 * window.devicePixelRatio}px sans-serif`;
    ctx.fillText(item.label.slice(0, 8), x, height - 8);
  });

  ctx.fillStyle = "#94a3b8";
  ctx.font = `${12 * window.devicePixelRatio}px sans-serif`;
  ctx.fillText(formatter(max), padding, padding - 4);
}

function renderTopUsers(users) {
  const container = document.getElementById("top-users");
  if (!users.length) {
    container.innerHTML = '<div class="empty">No user data yet.</div>';
    return;
  }

  container.innerHTML = users.map((user, index) => `
    <div class="list-row">
      <span>#${index + 1} ${user.userId}</span>
      <strong>${currency.format(user.netWorth)}</strong>
    </div>
  `).join("");
}

function renderActivity(items) {
  const container = document.getElementById("activity-feed");
  if (!items.length) {
    container.innerHTML = '<div class="empty">No activity recorded yet.</div>';
    return;
  }

  container.innerHTML = items.map((item) => `
    <div class="activity-item">
      <div class="activity-main">
        <strong>${item.summary}</strong>
        <span class="subtle">${new Date(item.at).toLocaleString()}</span>
      </div>
      <span class="activity-status status-${item.status}">${item.status}</span>
    </div>
  `).join("");
}

function renderCommands(items, prefix) {
  const container = document.getElementById("commands-list");
  container.innerHTML = items.map((command) => `
    <div class="command-card">
      <div><code>/${command.name}</code></div>
      <div><code>${prefix}${command.usage}</code></div>
      <p class="muted">${command.description}</p>
    </div>
  `).join("");
}

function hasSavedAdminKey() {
  return Boolean(state.adminKey);
}

function setAdminLockedMessage(message = "User management is locked until the admin key is saved.") {
  const tbody = document.getElementById("users-table");
  if (tbody) {
    tbody.innerHTML = `<tr><td colspan="6" class="muted">${message}</td></tr>`;
  }
}

function syncAdminPanel() {
  const controls = document.getElementById("admin-controls");
  const status = document.getElementById("admin-access-state");
  const note = document.getElementById("admin-access-note");
  const search = document.getElementById("user-search");
  const prev = document.getElementById("prev-page");
  const next = document.getElementById("next-page");
  const clear = document.getElementById("clear-admin-key");
  const unlocked = hasSavedAdminKey();

  if (controls) {
    controls.classList.toggle("is-locked", !unlocked);
  }

  if (search) {
    search.disabled = !unlocked;
  }

  if (prev) {
    prev.disabled = !unlocked;
  }

  if (next) {
    next.disabled = !unlocked;
  }

  if (clear) {
    clear.disabled = !unlocked;
  }

  if (status) {
    status.textContent = unlocked ? "Unlocked" : "Locked";
  }

  if (note) {
    note.textContent = unlocked
      ? "Admin key saved in this browser. User management tools are unlocked."
      : "Save the correct admin key to unlock user management tools in this browser.";
  }

  if (!unlocked) {
    setText("page-state", "Locked");
    setAdminLockedMessage();
  }
}

function syncCommandsPanel() {
  const panel = document.getElementById("commands-panel");
  const wrap = document.getElementById("commands-list-wrap");
  const toggle = document.getElementById("commands-toggle");

  if (!panel || !wrap || !toggle) {
    return;
  }

  panel.classList.toggle("is-collapsed", !state.commandsExpanded);
  wrap.classList.toggle("is-collapsed", !state.commandsExpanded);
  wrap.classList.toggle("is-expanded", state.commandsExpanded);
  toggle.textContent = state.commandsExpanded ? "Minimize" : "Expand";
  toggle.setAttribute("aria-expanded", String(state.commandsExpanded));
}

function promptAmount(label) {
  const raw = window.prompt(`Enter ${label} amount:`, "1000");
  if (raw === null) {
    return null;
  }

  const value = Number.parseInt(raw, 10);
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new Error("Amount must be a non-negative whole number.");
  }

  return value;
}

async function adminPost(url, payload) {
  if (!hasSavedAdminKey()) {
    throw new Error("Save the admin key before using management actions.");
  }

  const response = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-admin-key": state.adminKey
    },
    body: JSON.stringify(payload)
  });

  const data = await response.json();
  if (!response.ok) {
    throw new Error(data.error || "Admin action failed.");
  }

  return data;
}

async function adminFetch(url, options = {}) {
  if (!hasSavedAdminKey()) {
    throw new Error("Save the admin key before using management actions.");
  }

  const response = await fetch(url, {
    cache: "no-store",
    ...options,
    headers: {
      ...(options.headers || {}),
      "x-admin-key": state.adminKey
    }
  });

  const data = await response.json();
  if (!response.ok) {
    throw new Error(data.error || "Admin request failed.");
  }

  return data;
}

function loadSavedAdminKey() {
  const savedKey = window.localStorage.getItem(ADMIN_KEY_STORAGE_KEY) || "";
  if (!savedKey) {
    syncAdminPanel();
    return;
  }

  state.adminKey = savedKey;
  const input = document.getElementById("admin-key");
  if (input) {
    input.value = savedKey;
  }
  syncAdminPanel();
}

async function saveAdminKey() {
  const input = document.getElementById("admin-key");
  const value = input ? input.value.trim() : "";

  if (!value) {
    window.alert("Enter the admin key before saving.");
    return;
  }

  state.adminKey = value;
  window.localStorage.setItem(ADMIN_KEY_STORAGE_KEY, value);
  syncAdminPanel();
  await refreshUsers();
}

function clearAdminKey() {
  state.adminKey = "";
  window.localStorage.removeItem(ADMIN_KEY_STORAGE_KEY);

  const input = document.getElementById("admin-key");
  if (input) {
    input.value = "";
  }

  syncAdminPanel();
}

function bindUserActions() {
  document.querySelectorAll(".add-wallet").forEach((button) => {
    button.onclick = async () => {
      try {
        const userId = button.dataset.userId;
        const amount = promptAmount("wallet");
        if (amount === null) {
          return;
        }
        await adminPost("/api/admin/add-money", { userId, wallet: amount, bank: 0 });
        await refreshUsers();
        await refreshStats();
      } catch (error) {
        window.alert(error.message);
      }
    };
  });

  document.querySelectorAll(".add-bank").forEach((button) => {
    button.onclick = async () => {
      try {
        const userId = button.dataset.userId;
        const amount = promptAmount("bank");
        if (amount === null) {
          return;
        }
        await adminPost("/api/admin/add-money", { userId, wallet: 0, bank: amount });
        await refreshUsers();
        await refreshStats();
      } catch (error) {
        window.alert(error.message);
      }
    };
  });

  document.querySelectorAll(".reset-user").forEach((button) => {
    button.onclick = async () => {
      try {
        const userId = button.dataset.userId;
        if (!window.confirm(`Reset economy data for ${userId}?`)) {
          return;
        }
        await adminPost("/api/admin/reset-user", { userId });
        await refreshUsers();
        await refreshStats();
      } catch (error) {
        window.alert(error.message);
      }
    };
  });
}

async function refreshUsers() {
  if (!hasSavedAdminKey()) {
    setAdminLockedMessage();
    return;
  }

  const params = new URLSearchParams({
    page: String(state.userPage),
    limit: String(state.userLimit),
    search: state.userSearch
  });
  const data = await adminFetch(`/api/users?${params.toString()}`);
  const tbody = document.getElementById("users-table");

  if (!data.items.length) {
    tbody.innerHTML = '<tr><td colspan="6" class="muted">No matching users.</td></tr>';
    setText("page-state", `Page ${data.page}`);
    return;
  }

  tbody.innerHTML = data.items.map((user) => `
    <tr>
      <td>${user.userId}</td>
      <td>${currency.format(user.wallet)}</td>
      <td>${currency.format(user.bank)}</td>
      <td>${currency.format(user.netWorth)}</td>
      <td>${currency.format(user.totalEarnings)}</td>
      <td>
        <div class="table-actions">
          <button class="button button-success add-wallet" type="button" data-user-id="${user.userId}">+ Wallet</button>
          <button class="button button-accent add-bank" type="button" data-user-id="${user.userId}">+ Bank</button>
          <button class="button button-danger reset-user" type="button" data-user-id="${user.userId}">Reset</button>
        </div>
      </td>
    </tr>
  `).join("");

  setText("page-state", `Page ${data.page} of ${Math.max(1, Math.ceil(data.total / data.limit))}`);
  bindUserActions();
}

async function refreshCommands(prefix) {
  const response = await fetch("/api/commands", { cache: "no-store" });
  const data = await response.json();
  renderCommands(data.items, prefix);
}

async function refreshActivity() {
  const response = await fetch("/api/activity", { cache: "no-store" });
  const data = await response.json();
  renderActivity(data.items);
}

async function refreshStats() {
  const response = await fetch("/api/stats", { cache: "no-store" });
  if (!response.ok) {
    throw new Error(`Stats request failed: ${response.status}`);
  }

  const data = await response.json();
  const statusBadge = document.getElementById("status-badge");
  const storageBadge = document.getElementById("storage-badge");

  statusBadge.textContent = data.bot.ready ? "Online" : "Starting";
  statusBadge.className = `badge ${data.bot.ready ? "badge-online" : "badge-offline"}`;
  storageBadge.textContent = data.bot.storage;

  setText("bot-tag", data.bot.tag);
  setText("bot-ping", `${data.bot.pingMs}`);
  setText("bot-uptime", formatDuration(data.bot.uptimeMs));
  setText("bot-guilds", String(data.bot.guilds));
  setText("bot-users", String(data.bot.cachedUsers));
  setText("bot-prefix", data.bot.prefix);
  setText("eco-users", String(data.economy.totalUsers));
  setText("eco-wallet", currency.format(data.economy.totalWallet));
  setText("eco-bank", currency.format(data.economy.totalBank));
  setText("cmd-total", String(data.monitoring.totalCommands));
  setText("cmd-last", data.monitoring.lastCommand?.name || "-");
  setText("cmd-user", data.monitoring.lastCommand?.userTag || "-");
  setText("refresh-time", `Refreshed ${new Date().toLocaleTimeString()}`);

  renderTopUsers(data.economy.topUsers);
  drawLineChart(
    "money-chart",
    data.monitoring.chartHistory.map((point) => ({ value: point.totalMoney })),
    "#7c3aed",
    (value) => currency.format(value)
  );
  drawBarChart(
    "commands-chart",
    data.monitoring.topCommands.map((item) => ({ label: item.name, value: item.count })),
    "#22c55e",
    (value) => `${value}`
  );
  drawBarChart(
    "earnings-chart",
    data.monitoring.topEarningUsers.map((item) => ({ label: item.userId, value: item.totalEarnings })),
    "#7c3aed",
    (value) => currency.format(value)
  );

  await refreshCommands(data.bot.prefix);
}

async function refreshAll() {
  const results = await Promise.allSettled([
    refreshStats(),
    refreshUsers(),
    refreshActivity()
  ]);

  const failed = results.find((result, index) => result.status === "rejected" && index !== 1);
  if (failed) {
    throw failed.reason;
  }

  const usersResult = results[1];
  if (usersResult.status === "rejected") {
    setText("page-state", "Admin fetch failed");
  }
}

function bindToolbar() {
  document.getElementById("user-search").addEventListener("input", (event) => {
    if (!hasSavedAdminKey()) {
      return;
    }
    state.userSearch = event.target.value.trim();
    state.userPage = 1;
    refreshUsers().catch((error) => setText("refresh-time", error.message));
  });

  document.getElementById("admin-key").addEventListener("input", (event) => {
    if (!event.target.value.trim() && !hasSavedAdminKey()) {
      syncAdminPanel();
    }
  });

  document.getElementById("prev-page").addEventListener("click", () => {
    if (!hasSavedAdminKey()) {
      return;
    }
    state.userPage = Math.max(1, state.userPage - 1);
    refreshUsers().catch((error) => setText("refresh-time", error.message));
  });

  document.getElementById("next-page").addEventListener("click", () => {
    if (!hasSavedAdminKey()) {
      return;
    }
    state.userPage += 1;
    refreshUsers().catch((error) => setText("refresh-time", error.message));
  });

  document.getElementById("save-admin-key").addEventListener("click", () => {
    saveAdminKey().catch((error) => window.alert(error.message));
  });

  document.getElementById("clear-admin-key").addEventListener("click", () => {
    clearAdminKey();
  });

  document.getElementById("commands-toggle").addEventListener("click", () => {
    state.commandsExpanded = !state.commandsExpanded;
    syncCommandsPanel();
  });
}

async function start() {
  bindToolbar();
  loadSavedAdminKey();
  syncCommandsPanel();

  try {
    await refreshAll();
  } catch (error) {
    setText("refresh-time", error.message);
  }

  setInterval(async () => {
    try {
      await refreshAll();
    } catch (error) {
      setText("refresh-time", error.message);
    }
  }, 3000);
}

start();
