require("dotenv").config();

function parseIntegerEnv(name, fallback) {
  const raw = process.env[name];
  if (raw === undefined || raw === null || raw === "") {
    return fallback;
  }

  const value = Number.parseInt(raw, 10);
  return Number.isSafeInteger(value) ? value : fallback;
}

function parseNumberEnv(name, fallback) {
  const raw = process.env[name];
  if (raw === undefined || raw === null || raw === "") {
    return fallback;
  }

  const value = Number.parseFloat(raw);
  return Number.isFinite(value) ? value : fallback;
}

module.exports = {
  token: process.env.DISCORD_TOKEN,
  prefix: process.env.PREFIX || "!",
  mongoUri: process.env.MONGO_URI || "",
  dashboardPort: Number.parseInt(process.env.PORT || "3001", 10),
  adminKey: process.env.ADMIN_KEY || "",
  dashboardAuthToken: process.env.DASHBOARD_AUTH_TOKEN || "",
  startingWallet: parseIntegerEnv("DEFAULT_STARTING_WALLET", 500),
  startingBank: parseIntegerEnv("DEFAULT_STARTING_BANK", 0),
  security: {
    maxTransactionAmount: parseIntegerEnv("MAX_TRANSACTION_AMOUNT", 1_000_000_000),
    maxBet: parseIntegerEnv("MAX_BET", 500_000),
    cooldowns: {
      defaultMs: parseIntegerEnv("COMMAND_RATE_LIMIT_MS", 1500),
      workMs: parseIntegerEnv("WORK_COOLDOWN_MS", 3500),
      depositMs: parseIntegerEnv("DEPOSIT_COOLDOWN_MS", 2000),
      withdrawMs: parseIntegerEnv("WITHDRAW_COOLDOWN_MS", 2000),
      rouletteMs: parseIntegerEnv("ROULETTE_COOLDOWN_MS", 2500),
      coinflipMs: parseIntegerEnv("COINFLIP_COOLDOWN_MS", 2500)
    },
    rateLimiter: {
      burstLimit: parseIntegerEnv("COMMAND_BURST_LIMIT", 6),
      burstWindowMs: parseIntegerEnv("COMMAND_BURST_WINDOW_MS", 12000),
      abusePenaltyMs: parseIntegerEnv("COMMAND_ABUSE_PENALTY_MS", 15000)
    }
  },
  economy: {
    houseEdgePercent: Math.max(0, Math.min(15, parseNumberEnv("HOUSE_EDGE_PERCENT", 3))),
    transactionTaxPercent: Math.max(0, Math.min(10, parseNumberEnv("TRANSACTION_TAX_PERCENT", 2))),
    suspiciousTransactionThreshold: parseIntegerEnv("SUSPICIOUS_TRANSACTION_THRESHOLD", 250_000),
    cacheTtlMs: parseIntegerEnv("USER_CACHE_TTL_MS", 15_000)
  },
  colors: {
    success: 0x57f287,
    error: 0xed4245,
    warning: 0xfee75c,
    info: 0x5865f2
  }
};
