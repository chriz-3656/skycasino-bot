const { ApplicationCommandOptionType } = require("discord.js");
const { leaderboard } = require("../utils/economyService");
const { infoEmbed } = require("../utils/embeds");
const { formatCurrency } = require("../utils/formatters");
const { limits } = require("../utils/constants");
const { safeReply } = require("../utils/commandContext");

module.exports = {
  name: "leaderboard",
  aliases: ["lb", "top"],
  description: "Show the richest users.",
  usage: "leaderboard [page]",
  slashOptions: [
    {
      name: "page",
      description: "Leaderboard page number",
      type: ApplicationCommandOptionType.Integer,
      required: false
    }
  ],
  slashArgOrder: ["page"],
  async execute(context, args, client) {
    const requestedPage = Number.parseInt(args[0] || "1", 10);
    const page = Number.isSafeInteger(requestedPage) && requestedPage > 0
      ? Math.min(requestedPage, limits.leaderboardMaxPage)
      : 1;
    const offset = (page - 1) * limits.leaderboardPageSize;
    const topUsers = await leaderboard(limits.leaderboardPageSize, offset);
    const lines = topUsers.length
      ? topUsers.map((user, index) => `${offset + index + 1}. <@${user.userId}> - ${formatCurrency(user.wallet + user.bank)}`)
      : ["No economy data yet."];
    const footer = topUsers.length === limits.leaderboardPageSize
      ? `\n\nUse \`${client.config.prefix}top ${page + 1}\` for the next page.`
      : "";

    await safeReply(context, {
      embeds: [
        infoEmbed(
          "🏆 Leaderboard",
          `${lines.join("\n")}${footer}`
        )
      ]
    });
  }
};
