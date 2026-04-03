const { EmbedBuilder } = require("discord.js");
const config = require("../config");

function createEmbed(type, title, description) {
  const color = config.colors[type] || config.colors.info;
  return new EmbedBuilder().setColor(color).setTitle(title).setDescription(description).setTimestamp();
}

function successEmbed(title, description) {
  return createEmbed("success", title, description);
}

function errorEmbed(title, description) {
  return createEmbed("error", title, description);
}

function warningEmbed(title, description) {
  return createEmbed("warning", title, description);
}

function infoEmbed(title, description) {
  return createEmbed("info", title, description);
}

module.exports = {
  successEmbed,
  errorEmbed,
  warningEmbed,
  infoEmbed
};
