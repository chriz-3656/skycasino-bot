const { MessageFlags } = require("discord.js");
const { errorEmbed, warningEmbed } = require("../utils/embeds");
const { formatDuration } = require("../utils/formatters");
const { checkCommandRateLimit } = require("../utils/rateLimiter");
const { logCommandUsage, logError } = require("../utils/logger");

function getInteractionArgs(command, interaction) {
  if (!Array.isArray(command.slashArgOrder)) {
    return [];
  }

  const optionsByName = new Map(interaction.options.data.map((option) => [option.name, option]));

  return command.slashArgOrder.map((argName) => {
    const option = optionsByName.get(argName);
    if (!option) {
      return "";
    }

    if (option.user) {
      return `<@${option.user.id}>`;
    }

    if (typeof option.value === "number") {
      return String(option.value);
    }

    if (typeof option.value === "string") {
      return option.value;
    }

    return "";
  });
}

module.exports = {
  name: "interactionCreate",
  async execute(interaction, client) {
    if ((interaction.isButton() || interaction.isStringSelectMenu()) && client.ui) {
      await client.ui.handleComponent(interaction);
      return;
    }

    if (!interaction.isChatInputCommand() || !interaction.inGuild()) {
      return;
    }

    const command = client.commands.get(interaction.commandName);
    if (!command) {
      return;
    }

    const rateLimitRemaining = checkCommandRateLimit(interaction.user.id, command.name);
    if (rateLimitRemaining > 0) {
      await interaction.reply({
        embeds: [
          warningEmbed(
            "Slow Down",
            `Wait **${formatDuration(rateLimitRemaining)}** before using \`/${command.name}\` again.`
          )
        ],
        flags: MessageFlags.Ephemeral
      });
      return;
    }

    try {
      const args = getInteractionArgs(command, interaction);
      await command.execute(interaction, args, client);
      logCommandUsage(command.name, {
        userId: interaction.user.id,
        source: "slash",
        guildId: interaction.guildId
      });
      client.monitoring.totalCommands += 1;
      client.monitoring.commandsByName[command.name] = (client.monitoring.commandsByName[command.name] || 0) + 1;
      client.monitoring.lastCommand = {
        name: command.name,
        userTag: interaction.user.tag,
        userId: interaction.user.id,
        source: "slash",
        at: new Date().toISOString()
      };
      client.monitoring.activityFeed.unshift({
        id: `${Date.now()}-${interaction.user.id}-${command.name}`,
        type: "command",
        command: command.name,
        status: "success",
        source: "slash",
        userTag: interaction.user.tag,
        userId: interaction.user.id,
        summary: `${interaction.user.tag} ran /${command.name}`,
        at: new Date().toISOString()
      });
      if (client.monitoring.activityFeed.length > 40) {
        client.monitoring.activityFeed.length = 40;
      }
    } catch (error) {
      console.error(`Slash command failed: ${interaction.commandName}`, error);
      logError("slash_command_failed", error, {
        commandName: interaction.commandName,
        userId: interaction.user.id,
        source: "slash",
        guildId: interaction.guildId
      });
      client.monitoring.activityFeed.unshift({
        id: `${Date.now()}-${interaction.user.id}-${interaction.commandName}`,
        type: "command",
        command: interaction.commandName,
        status: "error",
        source: "slash",
        userTag: interaction.user.tag,
        userId: interaction.user.id,
        summary: `${interaction.user.tag} failed /${interaction.commandName}`,
        at: new Date().toISOString()
      });
      if (client.monitoring.activityFeed.length > 40) {
        client.monitoring.activityFeed.length = 40;
      }
      await (interaction.replied || interaction.deferred
        ? interaction.followUp({ embeds: [errorEmbed("Command Error", `Something went wrong while running \`${interaction.commandName}\`.`)], flags: MessageFlags.Ephemeral })
        : interaction.reply({ embeds: [errorEmbed("Command Error", `Something went wrong while running \`${interaction.commandName}\`.`)], flags: MessageFlags.Ephemeral }));
    }
  }
};
