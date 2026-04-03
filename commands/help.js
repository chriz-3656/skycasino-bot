const { infoEmbed } = require("../utils/embeds");
const { safeReply } = require("../utils/commandContext");
const { getUniqueCommands } = require("../utils/slashCommands");

module.exports = {
  name: "help",
  description: "List all commands.",
  usage: "help",
  slashOptions: [],
  slashArgOrder: [],
  async execute(context, args, client) {
    const uniqueCommands = getUniqueCommands(client);
    const lines = uniqueCommands
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((command) => `\`${client.config.prefix}${command.usage || command.name}\` | \`/${command.name}\` - ${command.description}`);

    const embed = infoEmbed("📘 Help", lines.join("\n"));
    await safeReply(context, { embeds: [embed] });
  }
};
