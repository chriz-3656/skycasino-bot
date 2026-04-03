const { infoEmbed } = require("../utils/embeds");
const { isUsingMongo } = require("../utils/database");
const { safeReply } = require("../utils/commandContext");
const { getUniqueCommands } = require("../utils/slashCommands");

module.exports = {
  name: "info",
  description: "Show bot information.",
  usage: "info",
  slashOptions: [],
  slashArgOrder: [],
  async execute(context, args, client) {
    const uniqueCommands = getUniqueCommands(client);
    const embed = infoEmbed(
      "ℹ️ Bot Info",
      `**Prefix:** \`${client.config.prefix}\`\n**Slash Commands:** Enabled\n**Library:** discord.js v14\n**Runtime:** Node.js\n**Storage:** ${isUsingMongo() ? "MongoDB" : "JSON fallback"}\n**Commands:** ${uniqueCommands.length}`
    );

    await safeReply(context, { embeds: [embed] });
  }
};
