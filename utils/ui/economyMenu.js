const { ActionRowBuilder, ButtonBuilder, ButtonStyle, StringSelectMenuBuilder } = require("discord.js");
const { fetchUser } = require("../economyService");
const { infoEmbed } = require("../embeds");
const { formatCurrency } = require("../formatters");

function getEconomyRows(userId, options = {}) {
  const {
    disabled = false,
    amountAction = null,
    transferTargets = [],
    transferTargetId = null
  } = options;

  const rows = [
    new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId(`economy_deposit:${userId}`).setLabel("Deposit").setEmoji("🏦").setStyle(ButtonStyle.Success).setDisabled(disabled),
      new ButtonBuilder().setCustomId(`economy_withdraw:${userId}`).setLabel("Withdraw").setEmoji("💸").setStyle(ButtonStyle.Primary).setDisabled(disabled),
      new ButtonBuilder().setCustomId(`economy_transfer:${userId}`).setLabel("Transfer").setEmoji("🎁").setStyle(ButtonStyle.Secondary).setDisabled(disabled),
      new ButtonBuilder().setCustomId(`menu_back:${userId}`).setLabel("Back").setEmoji("🔙").setStyle(ButtonStyle.Danger).setDisabled(disabled)
    )
  ];

  if (amountAction) {
    rows.push(
      new ActionRowBuilder().addComponents(
        new StringSelectMenuBuilder()
          .setCustomId(`economy_amount:${amountAction}:${userId}`)
          .setPlaceholder(`Select amount to ${amountAction}`)
          .setDisabled(disabled)
          .addOptions(
            { label: "100", value: "100", description: `Move ${formatCurrency(100)}` },
            { label: "500", value: "500", description: `Move ${formatCurrency(500)}` },
            { label: "1000", value: "1000", description: `Move ${formatCurrency(1000)}` },
            { label: "ALL", value: "all", description: "Use all available funds" }
          )
      )
    );
  }

  if (transferTargets.length > 0) {
    rows.push(
      new ActionRowBuilder().addComponents(
        new StringSelectMenuBuilder()
          .setCustomId(`economy_transfer_target:${userId}`)
          .setPlaceholder("Choose a player")
          .setDisabled(disabled)
          .addOptions(
            transferTargets.map((target) => ({
              label: target.label,
              value: target.value,
              description: target.description
            }))
          )
      )
    );
  }

  if (transferTargetId) {
    rows.push(
      new ActionRowBuilder().addComponents(
        new StringSelectMenuBuilder()
          .setCustomId(`economy_transfer_amount:${transferTargetId}:${userId}`)
          .setPlaceholder("Choose transfer amount")
          .setDisabled(disabled)
          .addOptions(
            { label: "100", value: "100", description: `Send ${formatCurrency(100)}` },
            { label: "500", value: "500", description: `Send ${formatCurrency(500)}` },
            { label: "1000", value: "1000", description: `Send ${formatCurrency(1000)}` },
            { label: "ALL", value: "all", description: "Send all wallet funds" }
          )
      )
    );
  }

  return rows;
}

async function buildEconomyMenuPayload(interaction, options = {}) {
  const {
    statusEmbed = null,
    disabled = false,
    amountAction = null,
    transferTargets = [],
    transferTargetId = null
  } = options;
  const profile = await fetchUser(interaction.user.id);
  const embeds = [];

  if (statusEmbed) {
    embeds.push(statusEmbed);
  }

  embeds.push(
    infoEmbed(
      "💳 Economy Panel",
      `**Wallet:** ${formatCurrency(profile.wallet)}\n**Bank:** ${formatCurrency(profile.bank)}\n**Net Worth:** ${formatCurrency(profile.wallet + profile.bank)}\n\nDeposit and withdraw use the presets below. Transfer lets you select a member, then an amount.`
    )
  );

  return {
    embeds,
    components: getEconomyRows(interaction.user.id, { disabled, amountAction, transferTargets, transferTargetId })
  };
}

module.exports = {
  buildEconomyMenuPayload,
  getEconomyRows
};
