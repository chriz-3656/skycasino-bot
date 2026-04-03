const { ActionRowBuilder, ButtonBuilder, ButtonStyle } = require("discord.js");
const { fetchUser } = require("../economyService");
const { infoEmbed } = require("../embeds");
const { formatCurrency } = require("../formatters");

function getMainMenuRows(userId, options = {}) {
  const { disabled = false } = options;

  return [
    new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId(`menu_work:${userId}`).setLabel("Work").setEmoji("🛠️").setStyle(ButtonStyle.Success).setDisabled(disabled),
      new ButtonBuilder().setCustomId(`menu_balance:${userId}`).setLabel("Balance").setEmoji("💰").setStyle(ButtonStyle.Primary).setDisabled(disabled),
      new ButtonBuilder().setCustomId(`menu_casino:${userId}`).setLabel("Casino").setEmoji("🎰").setStyle(ButtonStyle.Danger).setDisabled(disabled),
      new ButtonBuilder().setCustomId(`menu_economy:${userId}`).setLabel("Economy").setEmoji("💳").setStyle(ButtonStyle.Secondary).setDisabled(disabled)
    )
  ];
}

async function buildMainMenuPayload(client, user, options = {}) {
  const { statusEmbed = null, disabled = false } = options;
  const profile = await fetchUser(user.id);
  const embeds = [];

  if (statusEmbed) {
    embeds.push(statusEmbed);
  }

  embeds.push(
    infoEmbed(
      "🎮 Casino Mini App",
      `**Player:** <@${user.id}>\n**Wallet:** ${formatCurrency(profile.wallet)}\n**Bank:** ${formatCurrency(profile.bank)}\n**Net Worth:** ${formatCurrency(profile.wallet + profile.bank)}\n\nChoose a panel below to keep everything in one message.`
    )
  );

  return {
    embeds,
    components: getMainMenuRows(user.id, { disabled })
  };
}

async function sendMainMenu(context, client, options = {}) {
  const user = context.user || context.author;
  const payload = await buildMainMenuPayload(client, user, options);

  if (typeof context.isMessageComponent === "function" && context.isMessageComponent()) {
    return context.update(payload);
  }

  if (typeof context.reply === "function") {
    return context.reply(payload);
  }

  throw new Error("Unsupported context for main menu.");
}

module.exports = {
  buildMainMenuPayload,
  getMainMenuRows,
  sendMainMenu
};
