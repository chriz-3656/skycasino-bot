const config = require("../config");
const { logSuspiciousActivity } = require("./logger");

const commandUsage = new Map();
const abuseTracker = new Map();
let lastCleanupAt = 0;

function getRateLimitKey(userId, commandName) {
  return `${userId}:${commandName}`;
}

function getCommandWindowMs(commandName, overrideWindowMs) {
  if (Number.isFinite(overrideWindowMs) && overrideWindowMs > 0) {
    return overrideWindowMs;
  }

  const cooldowns = config.security.cooldowns;
  const commandSpecificMs = cooldowns[`${commandName}Ms`];
  return Number.isFinite(commandSpecificMs) && commandSpecificMs > 0
    ? commandSpecificMs
    : cooldowns.defaultMs;
}

function cleanup(now) {
  if (now - lastCleanupAt <= 5 * 60 * 1000) {
    return;
  }

  for (const [key, entry] of commandUsage.entries()) {
    if (now - entry.lastUsedAt > 10 * 60 * 1000) {
      commandUsage.delete(key);
    }
  }

  for (const [userId, tracker] of abuseTracker.entries()) {
    if (now - tracker.lastSeenAt > 10 * 60 * 1000) {
      abuseTracker.delete(userId);
    }
  }

  lastCleanupAt = now;
}

function trackAbuse(userId, now, wasBlocked) {
  const { burstLimit, burstWindowMs, abusePenaltyMs } = config.security.rateLimiter;
  const tracker = abuseTracker.get(userId) || {
    timestamps: [],
    penaltyUntil: 0,
    strikes: 0,
    lastSeenAt: now
  };

  tracker.timestamps = tracker.timestamps.filter((timestamp) => now - timestamp <= burstWindowMs);
  tracker.timestamps.push(now);
  tracker.lastSeenAt = now;

  if (wasBlocked || tracker.timestamps.length > burstLimit) {
    tracker.strikes += 1;
    tracker.penaltyUntil = Math.max(tracker.penaltyUntil, now + abusePenaltyMs * Math.min(tracker.strikes, 4));
    logSuspiciousActivity("rate_limit_escalation", {
      userId,
      strikes: tracker.strikes,
      penaltyUntil: new Date(tracker.penaltyUntil).toISOString()
    });
  } else if (tracker.strikes > 0 && tracker.timestamps.length <= Math.max(1, Math.floor(burstLimit / 2))) {
    tracker.strikes -= 1;
  }

  abuseTracker.set(userId, tracker);
  return Math.max(0, tracker.penaltyUntil - now);
}

function checkCommandRateLimit(userId, commandName, windowMs) {
  const now = Date.now();
  cleanup(now);

  const abusePenalty = trackAbuse(userId, now, false);
  if (abusePenalty > 0) {
    return abusePenalty;
  }

  const effectiveWindowMs = getCommandWindowMs(commandName, windowMs);
  const key = getRateLimitKey(userId, commandName);
  const entry = commandUsage.get(key) || { lastUsedAt: 0, hits: 0 };
  const remaining = Math.max(0, effectiveWindowMs - (now - entry.lastUsedAt));

  if (remaining > 0) {
    trackAbuse(userId, now, true);
    return remaining;
  }

  commandUsage.set(key, {
    lastUsedAt: now,
    hits: entry.hits + 1
  });
  return 0;
}

module.exports = {
  checkCommandRateLimit
};
