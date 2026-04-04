const config = require("../config");

function log(level, message, metadata = {}) {
  const payload = {
    level,
    message,
    ...metadata,
    at: new Date().toISOString()
  };

  const line = JSON.stringify(payload);
  if (level === "error") {
    console.error(line);
    return;
  }

  if (level === "warn") {
    console.warn(line);
    return;
  }

  console.log(line);
}

function logCommandUsage(commandName, context = {}) {
  log("info", "command_usage", { commandName, ...context });
}

function logTransaction(type, context = {}) {
  const level = context.amount >= config.economy.suspiciousTransactionThreshold ? "warn" : "info";
  log(level, "economy_transaction", { type, ...context });
}

function logSuspiciousActivity(reason, context = {}) {
  log("warn", "suspicious_activity", { reason, ...context });
}

function logError(message, error, metadata = {}) {
  log("error", message, {
    ...metadata,
    errorMessage: error?.message || String(error),
    stack: error?.stack || null
  });
}

module.exports = {
  log,
  logCommandUsage,
  logTransaction,
  logSuspiciousActivity,
  logError
};
