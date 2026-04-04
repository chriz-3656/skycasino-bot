const fs = require("node:fs/promises");
const http = require("node:http");
const path = require("node:path");
const {
  adminAddMoney,
  adminResetUser,
  getEconomyOverview,
  listUsers
} = require("./economyService");
const { isUsingMongo } = require("./database");
const { logError } = require("./logger");

const DASHBOARD_DIR = path.join(__dirname, "..", "dashboard");
const CONTENT_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".svg": "image/svg+xml"
};

function sendJson(response, statusCode, payload) {
  response.writeHead(statusCode, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store"
  });
  response.end(JSON.stringify(payload));
}

function sendNoContent(response, statusCode = 204) {
  response.writeHead(statusCode);
  response.end();
}

async function readJsonBody(request) {
  const chunks = [];
  let totalLength = 0;

  for await (const chunk of request) {
    chunks.push(chunk);
    totalLength += chunk.length;
    if (totalLength > 100_000) {
      throw new Error("Request body too large.");
    }
  }

  if (!chunks.length) {
    return {};
  }

  return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}

function topCommands(commandsByName) {
  return Object.entries(commandsByName)
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, 10)
    .map(([name, count]) => ({ name, count }));
}

function uniqueCommands(client) {
  return [...new Map([...client.commands.values()].map((command) => [command.name, command])).values()];
}

function pushMonitoringSnapshot(client, economy) {
  const monitoring = client.monitoring;
  const now = Date.now();
  const last = monitoring.chartHistory[monitoring.chartHistory.length - 1];

  if (last && now - last.timestamp < 3000) {
    return;
  }

  monitoring.chartHistory.push({
    timestamp: now,
    totalWallet: economy.totalWallet,
    totalBank: economy.totalBank,
    totalMoney: economy.totalWallet + economy.totalBank,
    totalCommands: monitoring.totalCommands
  });

  if (monitoring.chartHistory.length > 60) {
    monitoring.chartHistory.shift();
  }
}

async function buildStatsPayload(client) {
  const economy = await getEconomyOverview(5);
  const monitoring = client.monitoring;
  pushMonitoringSnapshot(client, economy);

  return {
    bot: {
      ready: client.isReady(),
      tag: client.user?.tag || "Starting...",
      userId: client.user?.id || null,
      prefix: client.config.prefix,
      storage: isUsingMongo() ? "MongoDB" : "JSON fallback",
      uptimeMs: monitoring.startedAt ? Date.now() - monitoring.startedAt : 0,
      guilds: client.guilds.cache.size,
      cachedUsers: client.users.cache.size,
      pingMs: client.ws.ping
    },
    monitoring: {
      totalCommands: monitoring.totalCommands,
      lastCommand: monitoring.lastCommand,
      topCommands: topCommands(monitoring.commandsByName),
      chartHistory: monitoring.chartHistory,
      topEarningUsers: economy.topUsers.map((user) => ({
        userId: user.userId,
        totalEarnings: user.totalEarnings
      }))
    },
    economy: {
      totalUsers: economy.totalUsers,
      totalWallet: economy.totalWallet,
      totalBank: economy.totalBank,
      totalEarnings: economy.totalEarnings,
      topUsers: economy.topUsers.map((user) => ({
        userId: user.userId,
        wallet: user.wallet,
        bank: user.bank,
        netWorth: user.wallet + user.bank,
        totalEarnings: user.totalEarnings
      }))
    }
  };
}

async function buildUsersPayload(requestUrl) {
  const page = Math.max(1, Number.parseInt(requestUrl.searchParams.get("page") || "1", 10) || 1);
  const limit = Math.min(50, Math.max(1, Number.parseInt(requestUrl.searchParams.get("limit") || "15", 10) || 15));
  const search = requestUrl.searchParams.get("search") || "";
  const offset = (page - 1) * limit;
  const users = await listUsers({ limit, offset, search });

  return {
    page,
    limit,
    total: users.total,
    items: users.items.map((user) => ({
      userId: user.userId,
      wallet: user.wallet,
      bank: user.bank,
      netWorth: user.wallet + user.bank,
      totalEarnings: user.totalEarnings,
      lastDaily: user.lastDaily,
      lastWork: user.lastWork,
      lastSlut: user.lastSlut,
      lastRob: user.lastRob
    }))
  };
}

function buildActivityPayload(client) {
  return {
    items: client.monitoring.activityFeed
  };
}

function buildCommandsPayload(client) {
  return {
    items: uniqueCommands(client)
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((command) => ({
        name: command.name,
        description: command.description,
        usage: command.usage || command.name
      }))
  };
}

function requireAdminKey(client, request, response) {
  if (!client.config.adminKey) {
    sendJson(response, 403, { error: "ADMIN_KEY is not configured." });
    return false;
  }

  const providedKey = request.headers["x-admin-key"];
  if (providedKey !== client.config.adminKey) {
    sendJson(response, 401, { error: "Unauthorized." });
    return false;
  }

  return true;
}

function requireDashboardAuth(client, request, response) {
  if (!client.config.dashboardAuthToken) {
    return true;
  }

  const providedToken = request.headers["x-dashboard-auth"];
  if (providedToken !== client.config.dashboardAuthToken) {
    sendJson(response, 401, { error: "Dashboard authentication required." });
    return false;
  }

  return true;
}

async function handleAdminAddMoney(client, request, response) {
  if (!requireDashboardAuth(client, request, response) || !requireAdminKey(client, request, response)) {
    return;
  }

  const body = await readJsonBody(request);
  const userId = String(body.userId || "").trim();
  const wallet = Number.parseInt(String(body.wallet || "0"), 10);
  const bank = Number.parseInt(String(body.bank || "0"), 10);

  if (!userId) {
    sendJson(response, 400, { error: "userId is required." });
    return;
  }

  const updated = await adminAddMoney(userId, Number.isNaN(wallet) ? 0 : wallet, Number.isNaN(bank) ? 0 : bank);
  sendJson(response, 200, {
    ok: true,
    user: {
      userId: updated.userId,
      wallet: updated.wallet,
      bank: updated.bank,
      netWorth: updated.wallet + updated.bank,
      totalEarnings: updated.totalEarnings
    }
  });
}

async function handleAdminResetUser(client, request, response) {
  if (!requireDashboardAuth(client, request, response) || !requireAdminKey(client, request, response)) {
    return;
  }

  const body = await readJsonBody(request);
  const userId = String(body.userId || "").trim();

  if (!userId) {
    sendJson(response, 400, { error: "userId is required." });
    return;
  }

  const updated = await adminResetUser(userId);
  sendJson(response, 200, {
    ok: true,
    user: {
      userId: updated.userId,
      wallet: updated.wallet,
      bank: updated.bank,
      netWorth: updated.wallet + updated.bank,
      totalEarnings: updated.totalEarnings
    }
  });
}

async function handleUsersRequest(client, request, response, requestUrl) {
  if (!requireDashboardAuth(client, request, response) || !requireAdminKey(client, request, response)) {
    return;
  }

  sendJson(response, 200, await buildUsersPayload(requestUrl));
}

async function serveStaticFile(response, requestPath) {
  const filePath = requestPath === "/" ? "/index.html" : requestPath;
  const absolutePath = path.join(DASHBOARD_DIR, filePath);

  if (!absolutePath.startsWith(DASHBOARD_DIR)) {
    sendJson(response, 403, { error: "Forbidden" });
    return;
  }

  try {
    const file = await fs.readFile(absolutePath);
    response.writeHead(200, {
      "Content-Type": CONTENT_TYPES[path.extname(absolutePath)] || "application/octet-stream",
      "Cache-Control": path.extname(absolutePath) === ".html" ? "no-cache" : "public, max-age=60"
    });
    response.end(file);
  } catch (error) {
    if (error.code === "ENOENT") {
      sendJson(response, 404, { error: "Not found" });
      return;
    }

    sendJson(response, 500, { error: "Failed to load dashboard asset." });
  }
}

function createDashboardServer(client) {
  return http.createServer(async (request, response) => {
    const requestUrl = new URL(request.url, `http://${request.headers.host || "localhost"}`);

    try {
      if (request.method === "GET" && requestUrl.pathname === "/api/stats") {
        sendJson(response, 200, await buildStatsPayload(client));
        return;
      }

      if (request.method === "GET" && requestUrl.pathname === "/api/users") {
        await handleUsersRequest(client, request, response, requestUrl);
        return;
      }

      if (request.method === "GET" && requestUrl.pathname === "/api/activity") {
        sendJson(response, 200, buildActivityPayload(client));
        return;
      }

      if (request.method === "GET" && requestUrl.pathname === "/api/commands") {
        sendJson(response, 200, buildCommandsPayload(client));
        return;
      }

      if (request.method === "POST" && requestUrl.pathname === "/api/admin/add-money") {
        await handleAdminAddMoney(client, request, response);
        return;
      }

      if (request.method === "POST" && requestUrl.pathname === "/api/admin/reset-user") {
        await handleAdminResetUser(client, request, response);
        return;
      }

      if (request.method === "OPTIONS") {
        sendNoContent(response);
        return;
      }

      await serveStaticFile(response, requestUrl.pathname);
    } catch (error) {
      logError("dashboard_request_failed", error, {
        method: request.method,
        url: request.url
      });
      sendJson(response, 500, { error: error.message || "Dashboard request failed." });
    }
  });
}

async function startDashboardServer(client) {
  const PORT = process.env.PORT || 3001;
  const server = createDashboardServer(client);

  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(PORT, () => {
      server.off("error", reject);
      resolve();
    });
  });

  client.dashboardServer = server;
  console.log(`Dashboard running on port ${PORT}`);

  if (process.env.RAILWAY_PUBLIC_DOMAIN) {
    return `https://${process.env.RAILWAY_PUBLIC_DOMAIN}`;
  }

  return `http://localhost:${PORT}`;
}

module.exports = {
  startDashboardServer
};
