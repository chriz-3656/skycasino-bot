const fs = require("node:fs");
const path = require("node:path");
const { Client, Collection, GatewayIntentBits, Partials } = require("discord.js");
const config = require("./config");
const { initializeDatabase, isUsingMongo } = require("./utils/database");
const { registerSlashCommands } = require("./utils/slashCommands");
const { startDashboardServer } = require("./utils/dashboardServer");
const { createInteractionHandler } = require("./utils/ui/interactionHandler");

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent
  ],
  partials: [Partials.Channel]
});

client.commands = new Collection();
client.config = config;
client.registerSlashCommands = () => registerSlashCommands(client);
client.monitoring = {
  startedAt: Date.now(),
  totalCommands: 0,
  commandsByName: {},
  lastCommand: null,
  activityFeed: [],
  chartHistory: []
};
client.ui = createInteractionHandler(client);

function loadCommands() {
  const commandsPath = path.join(__dirname, "commands");
  const files = fs.readdirSync(commandsPath).filter((file) => file.endsWith(".js"));

  for (const file of files) {
    const filePath = path.join(commandsPath, file);
    const command = require(filePath);

    if (!command || !command.name || typeof command.execute !== "function") {
      console.warn(`Skipping invalid command module: ${file}`);
      continue;
    }

    client.commands.set(command.name, command);

    if (Array.isArray(command.aliases)) {
      for (const alias of command.aliases) {
        client.commands.set(alias, command);
      }
    }
  }
}

function loadEvents() {
  const eventsPath = path.join(__dirname, "events");
  const files = fs.readdirSync(eventsPath).filter((file) => file.endsWith(".js"));

  for (const file of files) {
    const filePath = path.join(eventsPath, file);
    const event = require(filePath);

    if (!event || !event.name || typeof event.execute !== "function") {
      console.warn(`Skipping invalid event module: ${file}`);
      continue;
    }

    if (event.once) {
      client.once(event.name, (...args) => event.execute(...args, client));
    } else {
      client.on(event.name, (...args) => event.execute(...args, client));
    }
  }
}

async function bootstrap() {
  if (!config.token) {
    throw new Error("Missing DISCORD_TOKEN in environment.");
  }

  await initializeDatabase(config.mongoUri);
  console.log(`Storage backend: ${isUsingMongo() ? "MongoDB" : "JSON fallback"}`);

  loadCommands();
  loadEvents();

  const dashboardUrl = await startDashboardServer(client);
  console.log(`Dashboard available at ${dashboardUrl}`);

  await client.login(config.token);
}

bootstrap().catch((error) => {
  console.error("Failed to start bot:", error);
  process.exit(1);
});
