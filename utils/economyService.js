const mongoose = require("mongoose");
const User = require("../models/User");
const { defaultUser, getUser, saveUser, withUserLocks, getTopUsers, getEconomyOverview, listUsers, updateUserById, isUsingMongo } = require("./database");
const { clampCurrency, getRemainingCooldown, pickWeighted, randomInt } = require("./formatters");
const { limits } = require("./constants");

function assertSafeAmount(amount) {
  if (!Number.isSafeInteger(amount) || amount <= 0 || amount > limits.maxAmount) {
    throw new Error(`Amount must be between 1 and ${limits.maxAmount.toLocaleString("en-US")}.`);
  }
}

function addCurrency(currentValue, delta) {
  const nextValue = clampCurrency(currentValue) + clampCurrency(delta);
  if (!Number.isSafeInteger(nextValue) || nextValue > limits.maxBalance) {
    throw new Error("Balance limit reached.");
  }

  return nextValue;
}

function sanitizeUserState(user) {
  return {
    ...user,
    wallet: Math.min(limits.maxBalance, clampCurrency(user.wallet)),
    bank: Math.min(limits.maxBalance, clampCurrency(user.bank)),
    totalEarnings: Math.min(limits.maxBalance, clampCurrency(user.totalEarnings))
  };
}

async function fetchUser(userId) {
  return getUser(userId);
}

async function getMongoUserDoc(userId, session) {
  return User.findOneAndUpdate(
    { userId },
    { $setOnInsert: defaultUser(userId) },
    {
      upsert: true,
      new: true,
      setDefaultsOnInsert: true,
      session
    }
  );
}

async function withMongoTransaction(task) {
  const session = await mongoose.startSession();

  try {
    let result;
    await session.withTransaction(async () => {
      result = await task(session);
    });
    return result;
  } finally {
    await session.endSession();
  }
}

async function updateSingleUserJson(userId, mutator) {
  return withUserLocks([userId], async () => {
    const user = await getUser(userId);
    const updated = await mutator({ ...user });
    return saveUser(sanitizeUserState(updated));
  });
}

async function transferToBank(userId, amount) {
  assertSafeAmount(amount);

  if (isUsingMongo()) {
    return withMongoTransaction(async (session) => {
      const user = await getMongoUserDoc(userId, session);

      if (user.wallet < amount) {
        throw new Error("You do not have enough money in your wallet.");
      }

      user.wallet -= amount;
      user.bank = addCurrency(user.bank, amount);
      await user.save({ session });

      return sanitizeUserState(user.toObject());
    });
  }

  return updateSingleUserJson(userId, async (user) => {
    if (user.wallet < amount) {
      throw new Error("You do not have enough money in your wallet.");
    }

    user.wallet -= amount;
    user.bank = addCurrency(user.bank, amount);
    return user;
  });
}

async function transferToWallet(userId, amount) {
  assertSafeAmount(amount);

  if (isUsingMongo()) {
    return withMongoTransaction(async (session) => {
      const user = await getMongoUserDoc(userId, session);

      if (user.bank < amount) {
        throw new Error("You do not have enough money in your bank.");
      }

      user.bank -= amount;
      user.wallet = addCurrency(user.wallet, amount);
      await user.save({ session });

      return sanitizeUserState(user.toObject());
    });
  }

  return updateSingleUserJson(userId, async (user) => {
    if (user.bank < amount) {
      throw new Error("You do not have enough money in your bank.");
    }

    user.bank -= amount;
    user.wallet = addCurrency(user.wallet, amount);
    return user;
  });
}

async function tipUsers(fromUserId, toUserId, amount) {
  assertSafeAmount(amount);
  if (fromUserId === toUserId) {
    throw new Error("You cannot tip yourself.");
  }

  if (isUsingMongo()) {
    return withMongoTransaction(async (session) => {
      const sender = await getMongoUserDoc(fromUserId, session);
      const receiver = await getMongoUserDoc(toUserId, session);

      if (sender.wallet < amount) {
        throw new Error("You do not have enough money in your wallet.");
      }

      sender.wallet -= amount;
      receiver.wallet = addCurrency(receiver.wallet, amount);
      receiver.totalEarnings = addCurrency(receiver.totalEarnings, amount);

      await sender.save({ session });
      await receiver.save({ session });

      return {
        sender: sanitizeUserState(sender.toObject()),
        receiver: sanitizeUserState(receiver.toObject())
      };
    });
  }

  return withUserLocks([fromUserId, toUserId], async () => {
    const sender = await getUser(fromUserId);
    const receiver = await getUser(toUserId);

    if (sender.wallet < amount) {
      throw new Error("You do not have enough money in your wallet.");
    }

    sender.wallet -= amount;
    receiver.wallet = addCurrency(receiver.wallet, amount);
    receiver.totalEarnings = addCurrency(receiver.totalEarnings, amount);

    await saveUser(sanitizeUserState(sender));
    await saveUser(sanitizeUserState(receiver));

    return { sender: sanitizeUserState(sender), receiver: sanitizeUserState(receiver) };
  });
}

async function attemptRobbery(fromUserId, toUserId, options) {
  const {
    cooldownMs,
    minimumSelfWallet,
    minimumVictimWallet,
    successRate,
    rewardRange,
    penaltyRange
  } = options;

  if (fromUserId === toUserId) {
    throw new Error("You cannot rob yourself.");
  }

  if (isUsingMongo()) {
    return withMongoTransaction(async (session) => {
      const robber = await getMongoUserDoc(fromUserId, session);
      const victim = await getMongoUserDoc(toUserId, session);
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

        await robber.save({ session });
        await victim.save({ session });

        return {
          outcome,
          amount,
          robber: sanitizeUserState(robber.toObject()),
          victim: sanitizeUserState(victim.toObject()),
          cooldownRemaining: 0
        };
      }

      const amount = Math.min(robber.wallet, randomInt(penaltyRange.min, penaltyRange.max));
      robber.wallet -= amount;
      victim.wallet = addCurrency(victim.wallet, amount);

      await robber.save({ session });
      await victim.save({ session });

      return {
        outcome,
        amount,
        robber: sanitizeUserState(robber.toObject()),
        victim: sanitizeUserState(victim.toObject()),
        cooldownRemaining: 0
      };
    });
  }

  return withUserLocks([fromUserId, toUserId], async () => {
    const robber = await getUser(fromUserId);
    const victim = await getUser(toUserId);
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

      await saveUser(sanitizeUserState(robber));
      await saveUser(sanitizeUserState(victim));

      return {
        outcome,
        amount,
        robber: sanitizeUserState(robber),
        victim: sanitizeUserState(victim),
        cooldownRemaining: 0
      };
    }

    const amount = Math.min(robber.wallet, randomInt(penaltyRange.min, penaltyRange.max));
    robber.wallet -= amount;
    victim.wallet = addCurrency(victim.wallet, amount);

    await saveUser(sanitizeUserState(robber));
    await saveUser(sanitizeUserState(victim));

    return {
      outcome,
      amount,
      robber: sanitizeUserState(robber),
      victim: sanitizeUserState(victim),
      cooldownRemaining: 0
    };
  });
}

async function playWalletGame(userId, betAmount, resolver) {
  assertSafeAmount(betAmount);

  if (isUsingMongo()) {
    return withMongoTransaction(async (session) => {
      const user = await getMongoUserDoc(userId, session);

      if (user.wallet < betAmount) {
        throw new Error("You do not have enough money in your wallet.");
      }

      const outcome = await resolver(sanitizeUserState(user.toObject()));
      const profit = Math.trunc(outcome.profit || 0);

      if (!Number.isSafeInteger(profit)) {
        throw new Error("Invalid game payout.");
      }

      if (profit >= 0) {
        user.wallet = addCurrency(user.wallet, profit);
        if (profit > 0) {
          user.totalEarnings = addCurrency(user.totalEarnings, profit);
        }
      } else {
        const lossAmount = Math.abs(profit);
        if (lossAmount > user.wallet) {
          throw new Error("You do not have enough money in your wallet.");
        }

        user.wallet -= lossAmount;
      }

      await user.save({ session });

      return {
        ...outcome,
        profit,
        user: sanitizeUserState(user.toObject())
      };
    });
  }

  return withUserLocks([userId], async () => {
    const user = await getUser(userId);

    if (user.wallet < betAmount) {
      throw new Error("You do not have enough money in your wallet.");
    }

    const outcome = await resolver({ ...user });
    const profit = Math.trunc(outcome.profit || 0);

    if (!Number.isSafeInteger(profit)) {
      throw new Error("Invalid game payout.");
    }

    if (profit >= 0) {
      user.wallet = addCurrency(user.wallet, profit);
      if (profit > 0) {
        user.totalEarnings = addCurrency(user.totalEarnings, profit);
      }
    } else {
      const lossAmount = Math.abs(profit);
      if (lossAmount > user.wallet) {
        throw new Error("You do not have enough money in your wallet.");
      }

      user.wallet -= lossAmount;
    }

    await saveUser(sanitizeUserState(user));

    return {
      ...outcome,
      profit,
      user: sanitizeUserState(user)
    };
  });
}

async function runCooldownAction(userId, options) {
  const { timestampField, cooldownMs, task } = options;

  if (isUsingMongo()) {
    return withMongoTransaction(async (session) => {
      const user = await getMongoUserDoc(userId, session);
      const remaining = getRemainingCooldown(user[timestampField], cooldownMs);

      if (remaining > 0) {
        return { cooldownRemaining: remaining };
      }

      const result = await task(user);
      if (!result || !result.user) {
        throw new Error("Cooldown task must return a user object.");
      }

      if (result.applyCooldown !== false) {
        result.user[timestampField] = new Date();
      }

      result.user.wallet = Math.min(limits.maxBalance, clampCurrency(result.user.wallet));
      result.user.bank = Math.min(limits.maxBalance, clampCurrency(result.user.bank));
      result.user.totalEarnings = Math.min(limits.maxBalance, clampCurrency(result.user.totalEarnings));

      await result.user.save({ session });

      return {
        ...result,
        cooldownRemaining: 0,
        user: sanitizeUserState(result.user.toObject())
      };
    });
  }

  return withUserLocks([userId], async () => {
    const user = await getUser(userId);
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
  const safeWalletDelta = Math.trunc(walletDelta);
  const safeBankDelta = Math.trunc(bankDelta);

  if (!Number.isSafeInteger(safeWalletDelta) || !Number.isSafeInteger(safeBankDelta)) {
    throw new Error("Wallet and bank amounts must be whole numbers.");
  }

  return updateUserById(userId, async (user) => {
    user.wallet = addCurrency(user.wallet, Math.max(0, safeWalletDelta));
    user.bank = addCurrency(user.bank, Math.max(0, safeBankDelta));
    user.totalEarnings = addCurrency(user.totalEarnings, Math.max(0, safeWalletDelta) + Math.max(0, safeBankDelta));
    return user;
  });
}

async function adminResetUser(userId) {
  return updateUserById(userId, async () => ({
    ...defaultUser(userId),
    wallet: 0,
    bank: 0,
    totalEarnings: 0,
    lastDaily: null,
    lastWork: null,
    lastWorkDurationMs: 0,
    lastSlut: null,
    lastRob: null
  }));
}

module.exports = {
  addCurrency,
  adminAddMoney,
  adminResetUser,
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
