const User = require("../models/User");
const config = require("../config");
const {
  defaultUser,
  findOneAndUpdateUser,
  getEconomyOverview,
  getTopUsers,
  getUser,
  invalidateUserCache,
  isUsingMongo,
  listUsers,
  saveUser,
  setCachedUser,
  updateUserById,
  withUserLocks
} = require("./database");
const { emitEconomyEvent } = require("./eventBus");
const { clampCurrency, getRemainingCooldown, pickWeighted, randomInt } = require("./formatters");
const { logSuspiciousActivity, logTransaction } = require("./logger");
const { limits } = require("./constants");

function assertSafeUserId(userId) {
  if (typeof userId !== "string" || !userId.trim()) {
    throw new Error("A valid user ID is required.");
  }

  return userId.trim();
}

function assertSafeAmount(amount, options = {}) {
  const maxAllowed = Number.isSafeInteger(options.maxAllowed) && options.maxAllowed > 0
    ? options.maxAllowed
    : config.security.maxTransactionAmount;

  if (!Number.isSafeInteger(amount) || amount <= 0 || amount > maxAllowed) {
    throw new Error(`Amount must be between 1 and ${maxAllowed.toLocaleString("en-US")}.`);
  }
}

function addCurrency(currentValue, delta) {
  const nextValue = clampCurrency(currentValue) + Math.trunc(delta);
  if (!Number.isSafeInteger(nextValue) || nextValue < 0 || nextValue > limits.maxBalance) {
    throw new Error("Balance limit reached.");
  }

  return nextValue;
}

function sanitizeUserState(user) {
  return {
    ...user,
    wallet: Math.min(limits.maxBalance, clampCurrency(user.wallet)),
    bank: Math.min(limits.maxBalance, clampCurrency(user.bank)),
    totalEarnings: Math.min(limits.maxBalance, clampCurrency(user.totalEarnings)),
    lastWorkDurationMs: Math.max(0, Math.trunc(user.lastWorkDurationMs || 0))
  };
}

function getTaxAmount(amount) {
  if (!Number.isFinite(amount) || amount <= 0) {
    return 0;
  }

  return Math.floor((amount * config.economy.transactionTaxPercent) / 100);
}

function shouldLogLargeTransaction(amount) {
  return amount >= config.economy.suspiciousTransactionThreshold;
}

function annotateTransaction(type, userId, amount, extra = {}) {
  logTransaction(type, { userId, amount, ...extra });
  if (shouldLogLargeTransaction(amount)) {
    logSuspiciousActivity("large_transaction", { type, userId, amount, ...extra });
  }
}

async function fetchUser(userId) {
  return getUser(assertSafeUserId(userId));
}

async function ensureMongoUser(userId) {
  const normalizedUserId = assertSafeUserId(userId);
  const user = await findOneAndUpdateUser(
    { userId: normalizedUserId },
    { $setOnInsert: defaultUser(normalizedUserId) },
    {
      upsert: true,
      setDefaultsOnInsert: true
    }
  );

  return sanitizeUserState(user.toObject());
}

async function updateSingleUserJson(userId, mutator) {
  return withUserLocks([userId], async () => {
    const user = await getUser(userId);
    const updated = await mutator({ ...user });
    const saved = await saveUser(sanitizeUserState(updated));
    emitEconomyEvent("user:update", { userId, source: "json-fallback" });
    return saved;
  });
}

async function transferToBank(userId, amount) {
  const normalizedUserId = assertSafeUserId(userId);
  assertSafeAmount(amount);

  if (isUsingMongo()) {
    await ensureMongoUser(normalizedUserId);
    const updated = await findOneAndUpdateUser(
      {
        userId: normalizedUserId,
        wallet: { $gte: amount }
      },
      {
        $inc: {
          wallet: -amount,
          bank: amount
        }
      }
    );

    if (!updated) {
      throw new Error("You do not have enough money in your wallet.");
    }

    const normalized = sanitizeUserState(updated.toObject());
    annotateTransaction("deposit", normalizedUserId, amount, { wallet: normalized.wallet, bank: normalized.bank });
    emitEconomyEvent("economy:deposit", { userId: normalizedUserId, amount, user: normalized });
    return normalized;
  }

  return updateSingleUserJson(normalizedUserId, async (user) => {
    if (user.wallet < amount) {
      throw new Error("You do not have enough money in your wallet.");
    }

    user.wallet -= amount;
    user.bank = addCurrency(user.bank, amount);
    annotateTransaction("deposit", normalizedUserId, amount, { wallet: user.wallet, bank: user.bank });
    emitEconomyEvent("economy:deposit", { userId: normalizedUserId, amount, user: sanitizeUserState(user) });
    return user;
  });
}

async function transferToWallet(userId, amount) {
  const normalizedUserId = assertSafeUserId(userId);
  assertSafeAmount(amount);

  if (isUsingMongo()) {
    await ensureMongoUser(normalizedUserId);
    const updated = await findOneAndUpdateUser(
      {
        userId: normalizedUserId,
        bank: { $gte: amount }
      },
      {
        $inc: {
          bank: -amount,
          wallet: amount
        }
      }
    );

    if (!updated) {
      throw new Error("You do not have enough money in your bank.");
    }

    const normalized = sanitizeUserState(updated.toObject());
    annotateTransaction("withdraw", normalizedUserId, amount, { wallet: normalized.wallet, bank: normalized.bank });
    emitEconomyEvent("economy:withdraw", { userId: normalizedUserId, amount, user: normalized });
    return normalized;
  }

  return updateSingleUserJson(normalizedUserId, async (user) => {
    if (user.bank < amount) {
      throw new Error("You do not have enough money in your bank.");
    }

    user.bank -= amount;
    user.wallet = addCurrency(user.wallet, amount);
    annotateTransaction("withdraw", normalizedUserId, amount, { wallet: user.wallet, bank: user.bank });
    emitEconomyEvent("economy:withdraw", { userId: normalizedUserId, amount, user: sanitizeUserState(user) });
    return user;
  });
}

async function tipUsers(fromUserId, toUserId, amount) {
  const senderId = assertSafeUserId(fromUserId);
  const receiverId = assertSafeUserId(toUserId);
  assertSafeAmount(amount);

  if (senderId === receiverId) {
    throw new Error("You cannot tip yourself.");
  }

  const taxAmount = getTaxAmount(amount);
  const netAmount = amount - taxAmount;
  if (netAmount <= 0) {
    throw new Error("Transfer amount is too low after tax.");
  }

  if (isUsingMongo()) {
    await Promise.all([ensureMongoUser(senderId), ensureMongoUser(receiverId)]);

    const sender = await findOneAndUpdateUser(
      {
        userId: senderId,
        wallet: { $gte: amount }
      },
      {
        $inc: {
          wallet: -amount
        }
      }
    );

    if (!sender) {
      throw new Error("You do not have enough money in your wallet.");
    }

    const receiver = await findOneAndUpdateUser(
      { userId: receiverId },
      {
        $inc: {
          wallet: netAmount,
          totalEarnings: netAmount
        }
      }
    );

    const normalizedSender = sanitizeUserState(sender.toObject());
    const normalizedReceiver = sanitizeUserState(receiver.toObject());
    annotateTransaction("tip", senderId, amount, { toUserId: receiverId, taxAmount, netAmount });
    emitEconomyEvent("economy:transfer", {
      fromUserId: senderId,
      toUserId: receiverId,
      amount,
      taxAmount,
      sender: normalizedSender,
      receiver: normalizedReceiver
    });
    return {
      sender: normalizedSender,
      receiver: normalizedReceiver,
      taxAmount,
      netAmount
    };
  }

  return withUserLocks([senderId, receiverId], async () => {
    const sender = await getUser(senderId);
    const receiver = await getUser(receiverId);

    if (sender.wallet < amount) {
      throw new Error("You do not have enough money in your wallet.");
    }

    sender.wallet -= amount;
    receiver.wallet = addCurrency(receiver.wallet, netAmount);
    receiver.totalEarnings = addCurrency(receiver.totalEarnings, netAmount);

    const savedSender = await saveUser(sanitizeUserState(sender));
    const savedReceiver = await saveUser(sanitizeUserState(receiver));
    annotateTransaction("tip", senderId, amount, { toUserId: receiverId, taxAmount, netAmount });
    emitEconomyEvent("economy:transfer", {
      fromUserId: senderId,
      toUserId: receiverId,
      amount,
      taxAmount,
      sender: savedSender,
      receiver: savedReceiver
    });
    return { sender: savedSender, receiver: savedReceiver, taxAmount, netAmount };
  });
}

async function attemptRobbery(fromUserId, toUserId, options) {
  const robberId = assertSafeUserId(fromUserId);
  const victimId = assertSafeUserId(toUserId);
  const {
    cooldownMs,
    minimumSelfWallet,
    minimumVictimWallet,
    successRate,
    rewardRange,
    penaltyRange
  } = options;

  if (robberId === victimId) {
    throw new Error("You cannot rob yourself.");
  }

  return withUserLocks([robberId, victimId], async () => {
    const robber = await getUser(robberId);
    const victim = await getUser(victimId);
    const cooldownRemaining = getRemainingCooldown(robber.lastRob, cooldownMs);

    if (cooldownRemaining > 0) {
      return { cooldownRemaining };
    }

    if (robber.wallet < minimumSelfWallet) {
      return { blocked: "self-wallet" };
    }

    if (victim.wallet < minimumVictimWallet) {
      return { blocked: "victim-wallet" };
    }

    robber.lastRob = new Date();
    const outcome = pickWeighted([
      { value: "success", weight: successRate },
      { value: "failure", weight: 100 - successRate }
    ]);

    if (outcome === "success") {
      const amount = Math.min(victim.wallet, randomInt(rewardRange.min, rewardRange.max));
      victim.wallet -= amount;
      robber.wallet = addCurrency(robber.wallet, amount);
      robber.totalEarnings = addCurrency(robber.totalEarnings, amount);

      const savedRobber = await saveUser(sanitizeUserState(robber));
      const savedVictim = await saveUser(sanitizeUserState(victim));
      annotateTransaction("rob_success", robberId, amount, { victimId });
      emitEconomyEvent("economy:robbery", { outcome, robber: savedRobber, victim: savedVictim, amount });
      return {
        outcome,
        amount,
        robber: savedRobber,
        victim: savedVictim,
        cooldownRemaining: 0
      };
    }

    const amount = Math.min(robber.wallet, randomInt(penaltyRange.min, penaltyRange.max));
    robber.wallet -= amount;
    victim.wallet = addCurrency(victim.wallet, amount);

    const savedRobber = await saveUser(sanitizeUserState(robber));
    const savedVictim = await saveUser(sanitizeUserState(victim));
    annotateTransaction("rob_failure", robberId, amount, { victimId });
    emitEconomyEvent("economy:robbery", { outcome, robber: savedRobber, victim: savedVictim, amount });
    return {
      outcome,
      amount,
      robber: savedRobber,
      victim: savedVictim,
      cooldownRemaining: 0
    };
  });
}

async function playWalletGame(userId, betAmount, resolver) {
  const normalizedUserId = assertSafeUserId(userId);
  assertSafeAmount(betAmount, { maxAllowed: config.security.maxBet });

  const user = await fetchUser(normalizedUserId);
  if (user.wallet < betAmount) {
    throw new Error("You do not have enough money in your wallet.");
  }

  const outcome = await resolver({ ...user });
  const requestedProfit = Math.trunc(outcome?.profit || 0);

  if (!Number.isSafeInteger(requestedProfit)) {
    throw new Error("Invalid game payout.");
  }

  const grossProfit = requestedProfit > 0
    ? Math.max(0, requestedProfit - getTaxAmount(requestedProfit))
    : requestedProfit;
  const lossAmount = grossProfit < 0 ? Math.abs(grossProfit) : 0;

  if (lossAmount > betAmount) {
    throw new Error("Invalid game loss amount.");
  }

  if (isUsingMongo()) {
    await ensureMongoUser(normalizedUserId);
    const updated = await findOneAndUpdateUser(
      {
        userId: normalizedUserId,
        wallet: { $gte: betAmount }
      },
      {
        $inc: {
          wallet: grossProfit,
          totalEarnings: grossProfit > 0 ? grossProfit : 0
        }
      }
    );

    if (!updated) {
      invalidateUserCache(normalizedUserId);
      throw new Error("You do not have enough money in your wallet.");
    }

    const normalized = sanitizeUserState(updated.toObject());
    annotateTransaction(grossProfit >= 0 ? "game_win" : "game_loss", normalizedUserId, Math.abs(grossProfit), {
      betAmount,
      profit: grossProfit
    });
    emitEconomyEvent("economy:game", { userId: normalizedUserId, betAmount, profit: grossProfit, user: normalized });
    return {
      ...outcome,
      profit: grossProfit,
      user: normalized
    };
  }

  return withUserLocks([normalizedUserId], async () => {
    const current = await getUser(normalizedUserId);
    if (current.wallet < betAmount) {
      throw new Error("You do not have enough money in your wallet.");
    }

    current.wallet = addCurrency(current.wallet, grossProfit);
    if (grossProfit > 0) {
      current.totalEarnings = addCurrency(current.totalEarnings, grossProfit);
    }

    const saved = await saveUser(sanitizeUserState(current));
    annotateTransaction(grossProfit >= 0 ? "game_win" : "game_loss", normalizedUserId, Math.abs(grossProfit), {
      betAmount,
      profit: grossProfit
    });
    emitEconomyEvent("economy:game", { userId: normalizedUserId, betAmount, profit: grossProfit, user: saved });
    return {
      ...outcome,
      profit: grossProfit,
      user: saved
    };
  });
}

async function runCooldownAction(userId, options) {
  const normalizedUserId = assertSafeUserId(userId);
  const { timestampField, cooldownMs, task } = options;

  if (isUsingMongo()) {
    await ensureMongoUser(normalizedUserId);
  }

  return withUserLocks([normalizedUserId], async () => {
    const user = await getUser(normalizedUserId);
    const remaining = getRemainingCooldown(user[timestampField], cooldownMs);

    if (remaining > 0) {
      return { cooldownRemaining: remaining };
    }

    const result = await task({ ...user });
    if (!result || !result.user) {
      throw new Error("Cooldown task must return a user object.");
    }

    if (result.applyCooldown !== false) {
      result.user[timestampField] = new Date();
    }

    const savedUser = await saveUser(sanitizeUserState(result.user));
    emitEconomyEvent("economy:cooldown_action", {
      userId: normalizedUserId,
      timestampField,
      user: savedUser
    });
    return {
      ...result,
      cooldownRemaining: 0,
      user: savedUser
    };
  });
}

async function leaderboard(limit, offset = 0) {
  return getTopUsers(limit, offset);
}

async function adminAddMoney(userId, walletDelta = 0, bankDelta = 0) {
  const normalizedUserId = assertSafeUserId(userId);
  const safeWalletDelta = Math.trunc(walletDelta);
  const safeBankDelta = Math.trunc(bankDelta);

  if (!Number.isSafeInteger(safeWalletDelta) || !Number.isSafeInteger(safeBankDelta)) {
    throw new Error("Wallet and bank amounts must be whole numbers.");
  }

  if (safeWalletDelta < 0 || safeBankDelta < 0) {
    throw new Error("Admin adjustments cannot be negative.");
  }

  if (isUsingMongo()) {
    await ensureMongoUser(normalizedUserId);
    const updated = await findOneAndUpdateUser(
      { userId: normalizedUserId },
      {
        $inc: {
          wallet: safeWalletDelta,
          bank: safeBankDelta,
          totalEarnings: safeWalletDelta + safeBankDelta
        }
      }
    );

    const normalized = sanitizeUserState(updated.toObject());
    annotateTransaction("admin_add_money", normalizedUserId, safeWalletDelta + safeBankDelta);
    emitEconomyEvent("economy:admin_add_money", { userId: normalizedUserId, user: normalized });
    return normalized;
  }

  return updateUserById(normalizedUserId, async (user) => {
    user.wallet = addCurrency(user.wallet, safeWalletDelta);
    user.bank = addCurrency(user.bank, safeBankDelta);
    user.totalEarnings = addCurrency(user.totalEarnings, safeWalletDelta + safeBankDelta);
    annotateTransaction("admin_add_money", normalizedUserId, safeWalletDelta + safeBankDelta);
    emitEconomyEvent("economy:admin_add_money", { userId: normalizedUserId, user: sanitizeUserState(user) });
    return user;
  });
}

async function adminResetUser(userId) {
  const normalizedUserId = assertSafeUserId(userId);

  if (isUsingMongo()) {
    const resetUser = sanitizeUserState({
      ...defaultUser(normalizedUserId),
      wallet: 0,
      bank: 0,
      totalEarnings: 0,
      lastDaily: null,
      lastWork: null,
      lastWorkDurationMs: 0,
      lastSlut: null,
      lastRob: null
    });

    await findOneAndUpdateUser(
      { userId: normalizedUserId },
      {
        $set: resetUser,
        $setOnInsert: defaultUser(normalizedUserId)
      },
      {
        upsert: true,
        setDefaultsOnInsert: true
      }
    );

    setCachedUser(resetUser);
    emitEconomyEvent("economy:admin_reset_user", { userId: normalizedUserId, user: resetUser });
    return resetUser;
  }

  return updateUserById(normalizedUserId, async () => {
    const resetUser = {
      ...defaultUser(normalizedUserId),
      wallet: 0,
      bank: 0,
      totalEarnings: 0,
      lastDaily: null,
      lastWork: null,
      lastWorkDurationMs: 0,
      lastSlut: null,
      lastRob: null
    };

    emitEconomyEvent("economy:admin_reset_user", { userId: normalizedUserId, user: resetUser });
    return resetUser;
  });
}

module.exports = {
  addCurrency,
  adminAddMoney,
  adminResetUser,
  assertSafeAmount,
  fetchUser,
  getEconomyOverview,
  listUsers,
  transferToBank,
  transferToWallet,
  tipUsers,
  attemptRobbery,
  playWalletGame,
  runCooldownAction,
  leaderboard
};
