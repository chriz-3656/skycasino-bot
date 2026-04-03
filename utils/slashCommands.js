const crypto = require("node:crypto");
const fs = require("node:fs/promises");
const path = require("node:path");
const { DATA_DIR } = require("./database");

const HASH_FILE = path.join(DATA_DIR, "slash-commands.hash");

function getUniqueCommands(client) {
  return [...new Map([...client.commands.values()].map((command) => [command.name, command])).values()];
}

function buildSlashCommandData(command) {
  return {
    name: command.name,
    description: command.description,
    options: command.slashOptions || []
  };
}

async function readStoredHash() {
  try {
    return await fs.readFile(HASH_FILE, "utf8");
  } catch (error) {
    if (error.code === "ENOENT") {
      return "";
    }

    throw error;
  }
}

async function writeStoredHash(hash) {
  await fs.mkdir(DATA_DIR, { recursive: true });
  await fs.writeFile(HASH_FILE, hash, "utf8");
}

async function registerSlashCommands(client) {
  if (!client.application) {
    return false;
  }

  const data = getUniqueCommands(client).map(buildSlashCommandData);
  const hash = crypto.createHash("sha256").update(JSON.stringify(data)).digest("hex");
  const currentHash = await readStoredHash();

  if (hash === currentHash) {
    return false;
  }

  await client.application.commands.set(data);
  await writeStoredHash(hash);
  return true;
}

module.exports = {
  getUniqueCommands,
  registerSlashCommands
};
