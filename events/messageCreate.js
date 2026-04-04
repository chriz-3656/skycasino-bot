const { errorEmbed, warningEmbed } = require("../utils/embeds");
const { formatDuration } = require("../utils/formatters");
const { checkCommandRateLimit } = require("../utils/rateLimiter");
const { logCommandUsage, logError } = require("../utils/logger");

module.exports = {
  name: "messageCreate",
  async execute(message, client) {
    if (message.author.bot || !message.guild) {
      return;
    }

    const { prefix } = client.config;
    if (!message.content.startsWith(prefix)) {
      return;
    }

    const args = message.content.slice(prefix.length).trim().split(/\s+/);
    const commandName = (args.shift() || "").toLowerCase();
    if (!commandName) {
      return;
    }

    const command = client.commands.get(commandName);
    if (!command) {
      return;
    }

    const rateLimitRemaining = checkCommandRateLimit(message.author.id, command.name);
    if (rateLimitRemaining > 0) {
      await message.reply({
        embeds: [
          warningEmbed(
            "Slow Down",
            `Wait **${formatDuration(rateLimitRemaining)}** before using \`${prefix}${command.name}\` again.`
          )
        ]
      });
      return;
    }

    try {
      await command.execute(message, args, client);
      logCommandUsage(command.name, {
        userId: message.author.id,
        source: "prefix",
        guildId: message.guild.id
      });
      client.monitoring.totalCommands += 1;
      client.monitoring.commandsByName[command.name] = (client.monitoring.commandsByName[command.name] || 0) + 1;
      client.monitoring.lastCommand = {
        name: command.name,
        userTag: message.author.tag,
        userId: message.author.id,
        source: "prefix",
        at: new Date().toISOString()
      };
      client.monitoring.activityFeed.unshift({
        id: `${Date.now()}-${message.author.id}-${command.name}`,
        type: "command",
        command: command.name,
        status: "success",
        source: "prefix",
        userTag: message.author.tag,
        userId: message.author.id,
        summary: `${message.author.tag} ran ${client.config.prefix}${command.name}`,
        at: new Date().toISOString()
      });
      if (client.monitoring.activityFeed.length > 40) {
        client.monitoring.activityFeed.length = 40;
      }
    } catch (error) {
      console.error(`Command failed: ${commandName}`, error);
      logError("prefix_command_failed", error, {
        commandName,
        userId: message.author.id,
        source: "prefix",
        guildId: message.guild.id
      });
      client.monitoring.activityFeed.unshift({
        id: `${Date.now()}-${message.author.id}-${commandName}`,
        type: "command",
        command: commandName,
        status: "error",
        source: "prefix",
        userTag: message.author.tag,
        userId: message.author.id,
        summary: `${message.author.tag} failed ${client.config.prefix}${commandName}`,
        at: new Date().toISOString()
      });
      if (client.monitoring.activityFeed.length > 40) {
        client.monitoring.activityFeed.length = 40;
      }
      await message.reply({
        embeds: [errorEmbed("Command Error", `Something went wrong while running \`${commandName}\`.`)]
      });
    }
  }
};
