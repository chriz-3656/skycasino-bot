const fs = require("node:fs/promises");
const path = require("node:path");
const mongoose = require("mongoose");
const config = require("../config");
const User = require("../models/User");
const { limits } = require("./constants");
const { logError } = require("./logger");

const DATA_DIR = path.join(__dirname, "..", "data");
const DATA_FILE = path.join(DATA_DIR, "economy.json");

let useMongo = false;
let jsonState = { users: {} };
let jsonLoaded = false;
const userLocks = new Map();
const userCache = new Map();

function clampStoredCurrency(value) {
  const safeValue = Number.isFinite(value) ? Math.floor(value) : 0;
  return Math.max(0, Math.min(limits.maxBalance, safeValue));
}

function defaultUser(userId) {
  return {
    userId,
    wallet: config.startingWallet,
    bank: config.startingBank,
    totalEarnings: 0,
    lastDaily: null,
    lastWork: null,
    lastWorkDurationMs: 0,
    lastSlut: null,
    lastRob: null
  };
}

function normalizeUser(user) {
  const base = defaultUser(user.userId);
  return {
    ...base,
    ...user,
    wallet: Number.isFinite(user.wallet) ? clampStoredCurrency(user.wallet) : base.wallet,
    bank: Number.isFinite(user.bank) ? clampStoredCurrency(user.bank) : base.bank,
    totalEarnings: Number.isFinite(user.totalEarnings) ? clampStoredCurrency(user.totalEarnings) : base.totalEarnings
  };
}

function getCachedUser(userId) {
  const entry = userCache.get(userId);
  if (!entry) {
    return null;
  }

  if (Date.now() > entry.expiresAt) {
    userCache.delete(userId);
    return null;
  }

  return { ...entry.user };
}

function setCachedUser(user) {
  if (!user?.userId) {
    return;
  }

  userCache.set(user.userId, {
    user: normalizeUser(user),
    expiresAt: Date.now() + config.economy.cacheTtlMs
  });
}

function invalidateUserCache(userId) {
  if (userId) {
    userCache.delete(userId);
  }
}

async function ensureJsonLoaded() {
  if (jsonLoaded) {
    return;
  }

  await fs.mkdir(DATA_DIR, { recursive: true });

  try {
    const raw = await fs.readFile(DATA_FILE, "utf8");
    jsonState = JSON.parse(raw);
  } catch (error) {
    if (error.code !== "ENOENT") {
      console.warn("Failed to read JSON database, recreating:", error.message);
    }

    jsonState = { users: {} };
    await fs.writeFile(DATA_FILE, JSON.stringify(jsonState, null, 2));
  }

  if (!jsonState.users || typeof jsonState.users !== "object") {
    jsonState.users = {};
  }

  jsonLoaded = true;
}

async function saveJson() {
  await fs.writeFile(DATA_FILE, JSON.stringify(jsonState, null, 2));
}

async function initializeDatabase(mongoUri) {
  const isProduction = process.env.NODE_ENV === "production";

  if (!mongoUri) {
    if (isProduction) {
      throw new Error("MongoDB is required in production. Set MONGO_URI to a reachable database.");
    }

    await ensureJsonLoaded();
    return;
  }

  try {
    await mongoose.connect(mongoUri, {
      serverSelectionTimeoutMS: 5000
    });
    await User.syncIndexes();
    useMongo = true;
  } catch (error) {
    if (isProduction) {
      throw new Error(`MongoDB connection failed in production: ${error.message}`);
    }

    console.warn(`MongoDB unavailable, using JSON fallback: ${error.message}`);
    await ensureJsonLoaded();
  }
}

async function getUser(userId) {
  const cached = getCachedUser(userId);
  if (cached) {
    return cached;
  }

  if (useMongo) {
    const user = await User.findOneAndUpdate(
      { userId },
      { $setOnInsert: defaultUser(userId) },
      {
        upsert: true,
        new: true,
        setDefaultsOnInsert: true,
        lean: true
      }
    );
    const normalized = normalizeUser(user);
    setCachedUser(normalized);
    return normalized;
  }

  await ensureJsonLoaded();
  if (!jsonState.users[userId]) {
    jsonState.users[userId] = defaultUser(userId);
    await saveJson();
  }

  const normalized = normalizeUser(jsonState.users[userId]);
  setCachedUser(normalized);
  return normalized;
}

async function saveUser(user) {
  const normalized = normalizeUser(user);

  if (useMongo) {
    await User.updateOne({ userId: normalized.userId }, normalized, {
      upsert: true,
      setDefaultsOnInsert: true
    });
    setCachedUser(normalized);
    return normalized;
  }

  await ensureJsonLoaded();
  jsonState.users[normalized.userId] = normalized;
  await saveJson();
  setCachedUser(normalized);
  return normalized;
}

async function getTopUsers(limit = 10, offset = 0) {
  if (useMongo) {
    const users = await User.aggregate([
      {
        $addFields: {
          netWorth: { $add: ["$wallet", "$bank"] }
        }
      },
      {
        $sort: {
          netWorth: -1,
          totalEarnings: -1,
          userId: 1
        }
      },
      { $skip: offset },
      { $limit: limit }
    ]);
    return users.map(normalizeUser);
  }

  await ensureJsonLoaded();
  return Object.values(jsonState.users)
    .map(normalizeUser)
    .sort((a, b) => {
      const aTotal = a.wallet + a.bank;
      const bTotal = b.wallet + b.bank;
      return bTotal - aTotal || b.totalEarnings - a.totalEarnings;
    })
    .slice(offset, offset + limit);
}

async function getEconomyOverview(topLimit = 5) {
  if (useMongo) {
    const [summary] = await User.aggregate([
      {
        $group: {
          _id: null,
          totalUsers: { $sum: 1 },
          totalWallet: { $sum: "$wallet" },
          totalBank: { $sum: "$bank" },
          totalEarnings: { $sum: "$totalEarnings" }
        }
      }
    ]);

    return {
      totalUsers: summary?.totalUsers || 0,
      totalWallet: summary?.totalWallet || 0,
      totalBank: summary?.totalBank || 0,
      totalEarnings: summary?.totalEarnings || 0,
      topUsers: await getTopUsers(topLimit, 0)
    };
  }

  await ensureJsonLoaded();
  const users = Object.values(jsonState.users).map(normalizeUser);
  return {
    totalUsers: users.length,
    totalWallet: users.reduce((sum, user) => sum + user.wallet, 0),
    totalBank: users.reduce((sum, user) => sum + user.bank, 0),
    totalEarnings: users.reduce((sum, user) => sum + user.totalEarnings, 0),
    topUsers: users
      .sort((a, b) => {
        const aTotal = a.wallet + a.bank;
        const bTotal = b.wallet + b.bank;
        return bTotal - aTotal || b.totalEarnings - a.totalEarnings;
      })
      .slice(0, topLimit)
  };
}

async function listUsers(options = {}) {
  const {
    limit = 25,
    offset = 0,
    search = ""
  } = options;
  const normalizedSearch = search.trim().toLowerCase();

  if (useMongo) {
    const pipeline = [];

    if (normalizedSearch) {
      pipeline.push({
        $match: {
          userId: { $regex: normalizedSearch.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), $options: "i" }
        }
      });
    }

    pipeline.push(
      {
        $addFields: {
          netWorth: { $add: ["$wallet", "$bank"] }
        }
      },
      {
        $sort: {
          netWorth: -1,
          totalEarnings: -1,
          userId: 1
        }
      },
      {
        $facet: {
          items: [
            { $skip: offset },
            { $limit: limit }
          ],
          total: [
            { $count: "count" }
          ]
        }
      }
    );

    const [result] = await User.aggregate(pipeline);
    return {
      items: (result?.items || []).map(normalizeUser),
      total: result?.total?.[0]?.count || 0
    };
  }

  await ensureJsonLoaded();
  const users = Object.values(jsonState.users)
    .map(normalizeUser)
    .filter((user) => !normalizedSearch || user.userId.toLowerCase().includes(normalizedSearch))
    .sort((a, b) => {
      const aTotal = a.wallet + a.bank;
      const bTotal = b.wallet + b.bank;
      return bTotal - aTotal || b.totalEarnings - a.totalEarnings;
    });

  return {
    items: users.slice(offset, offset + limit),
    total: users.length
  };
}

async function updateUserById(userId, updater) {
  if (useMongo) {
    const current = await User.findOneAndUpdate(
      { userId },
      { $setOnInsert: defaultUser(userId) },
      {
        upsert: true,
        new: true,
        setDefaultsOnInsert: true
      }
    );

    const updated = await updater(normalizeUser(current.toObject()));
    await User.updateOne({ userId }, normalizeUser(updated), { upsert: true });
    const normalized = normalizeUser(updated);
    setCachedUser(normalized);
    return normalized;
  }

  await ensureJsonLoaded();
  const current = jsonState.users[userId] ? normalizeUser(jsonState.users[userId]) : defaultUser(userId);
  const updated = normalizeUser(await updater(current));
  jsonState.users[userId] = updated;
  await saveJson();
  setCachedUser(updated);
  return updated;
}

async function findOneAndUpdateUser(filter, update, options = {}) {
  if (!useMongo) {
    throw new Error("Atomic Mongo updates require MongoDB.");
  }

  try {
    const user = await User.findOneAndUpdate(
      filter,
      update,
      {
        new: true,
        ...options
      }
    );

    if (user?.userId) {
      setCachedUser(user.toObject ? user.toObject() : user);
    }

    return user;
  } catch (error) {
    logError("database_find_one_and_update_failed", error, { filter });
    throw error;
  }
}

async function withUserLocks(userIds, task) {
  const uniqueIds = [...new Set(userIds)].sort();
  const releases = [];

  for (const userId of uniqueIds) {
    const previous = userLocks.get(userId) || Promise.resolve();
    let release;
    const current = new Promise((resolve) => {
      release = resolve;
    });

    userLocks.set(userId, previous.then(() => current));
    await previous;
    releases.push(() => {
      release();
      if (userLocks.get(userId) === current) {
        userLocks.delete(userId);
      }
    });
  }

  try {
    return await task();
  } finally {
    for (const release of releases.reverse()) {
      release();
    }
  }
}

function isUsingMongo() {
  return useMongo;
}

module.exports = {
  DATA_DIR,
  defaultUser,
  getUser,
  saveUser,
  getTopUsers,
  getEconomyOverview,
  listUsers,
  updateUserById,
  findOneAndUpdateUser,
  initializeDatabase,
  withUserLocks,
  invalidateUserCache,
  setCachedUser,
  isUsingMongo
};
