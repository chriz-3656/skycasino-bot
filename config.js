require("dotenv").config();

module.exports = {
  token: process.env.DISCORD_TOKEN,
  prefix: process.env.PREFIX || "!",
  mongoUri: process.env.MONGO_URI || "",
  dashboardHost: process.env.DASHBOARD_HOST || "127.0.0.1",
  dashboardPort: Number.parseInt(process.env.DASHBOARD_PORT || "3001", 10),
  adminKey: process.env.ADMIN_KEY || "",
  startingWallet: Number.parseInt(process.env.DEFAULT_STARTING_WALLET || "500", 10),
  startingBank: Number.parseInt(process.env.DEFAULT_STARTING_BANK || "0", 10),
  colors: {
    success: 0x57f287,
    error: 0xed4245,
    warning: 0xfee75c,
    info: 0x5865f2
  }
};
