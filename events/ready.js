const { ActivityType } = require("discord.js");

module.exports = {
  name: "clientReady",
  once: true,
  async execute(client) {
    console.log(`Logged in as ${client.user.tag}`);
    const slashCommandsUpdated = await client.registerSlashCommands();
    console.log(slashCommandsUpdated ? "Slash commands registered." : "Slash commands unchanged.");
    await client.user.setPresence({
      activities: [
        {
          name: `${client.config.prefix}help | Casino Economy`,
          type: ActivityType.Watching
        }
      ],
      status: "online"
    });
  }
};
