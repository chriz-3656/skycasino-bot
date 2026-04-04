const config = require("../config");

module.exports = {
  limits: {
    maxAmount: config.security.maxTransactionAmount,
    maxBalance: 10_000_000_000,
    maxBet: config.security.maxBet,
    robMinimumVictimWallet: 500,
    robMinimumSelfWallet: 250,
    leaderboardPageSize: 10,
    leaderboardMaxPage: 50
  },
  cooldowns: {
    daily: 24 * 60 * 60 * 1000,
    slut: 20 * 60 * 1000,
    rob: 60 * 60 * 1000
  },
  rewards: {
    daily: { min: 350, max: 900 },
    work: { min: 120, max: 420 },
    slutWin: { min: 150, max: 700 },
    slutLoss: { min: 80, max: 300 },
    rob: { min: 150, max: 700 }
  }
};
