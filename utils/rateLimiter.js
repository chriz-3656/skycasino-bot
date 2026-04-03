const commandUsage = new Map();
let lastCleanupAt = 0;

function getRateLimitKey(userId, commandName) {
  return `${userId}:${commandName}`;
}

function checkCommandRateLimit(userId, commandName, windowMs = 1500) {
  const now = Date.now();

  if (now - lastCleanupAt > 5 * 60 * 1000) {
    for (const [key, timestamp] of commandUsage.entries()) {
      if (now - timestamp > 10 * 60 * 1000) {
        commandUsage.delete(key);
      }
    }
    lastCleanupAt = now;
  }

  const key = getRateLimitKey(userId, commandName);
  const lastUsedAt = commandUsage.get(key) || 0;
  const remaining = Math.max(0, windowMs - (now - lastUsedAt));

  if (remaining > 0) {
    return remaining;
  }

  commandUsage.set(key, now);
  return 0;
}

module.exports = {
  checkCommandRateLimit
};
