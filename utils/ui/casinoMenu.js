const { ActionRowBuilder, ButtonBuilder, ButtonStyle, StringSelectMenuBuilder } = require("discord.js");
const { fetchUser } = require("../economyService");
const { infoEmbed } = require("../embeds");
const { formatCurrency } = require("../formatters");

function getCasinoRows(userId, options = {}) {
  const { disabled = false, game = null, coinflipAmount = null, rouletteAmount = null } = options;
  const rows = [
    new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId(`casino_coinflip:${userId}`).setLabel("Coinflip").setEmoji("🪙").setStyle(ButtonStyle.Primary).setDisabled(disabled),
      new ButtonBuilder().setCustomId(`casino_roulette:${userId}`).setLabel("Roulette").setEmoji("🎡").setStyle(ButtonStyle.Danger).setDisabled(disabled),
      new ButtonBuilder().setCustomId(`menu_back:${userId}`).setLabel("Back").setEmoji("🔙").setStyle(ButtonStyle.Secondary).setDisabled(disabled)
    )
  ];

  if (coinflipAmount) {
    rows.push(
      new ActionRowBuilder().addComponents(
        new StringSelectMenuBuilder()
          .setCustomId(`casino_coinflip_choice:${coinflipAmount}:${userId}`)
          .setPlaceholder("Pick heads or tails")
          .setDisabled(disabled)
          .addOptions(
            { label: "Heads", value: "heads", description: "Bet on heads" },
            { label: "Tails", value: "tails", description: "Bet on tails" }
          )
      )
    );
  } else if (rouletteAmount) {
    rows.push(
      new ActionRowBuilder().addComponents(
        new StringSelectMenuBuilder()
          .setCustomId(`casino_roulette_target_a:${rouletteAmount}:${userId}`)
          .setPlaceholder("Colors and numbers 0-21")
          .setDisabled(disabled)
          .addOptions(
            { label: "Red", value: "red", description: "2x payout" },
            { label: "Black", value: "black", description: "2x payout" },
            { label: "Green", value: "green", description: "14x payout" },
            ...Array.from({ length: 22 }, (_, number) => ({
              label: `Number ${number}`,
              value: String(number),
              description: "35x payout"
            }))
          )
      )
    );
    rows.push(
      new ActionRowBuilder().addComponents(
        new StringSelectMenuBuilder()
          .setCustomId(`casino_roulette_target_b:${rouletteAmount}:${userId}`)
          .setPlaceholder("Numbers 22-36")
          .setDisabled(disabled)
          .addOptions(
            Array.from({ length: 15 }, (_, index) => {
              const number = index + 22;
              return {
                label: `Number ${number}`,
                value: String(number),
                description: "35x payout"
              };
            })
          )
      )
    );
  } else if (game === "coinflip") {
    rows.push(
      new ActionRowBuilder().addComponents(
        new StringSelectMenuBuilder()
          .setCustomId(`casino_coinflip_amount:${userId}`)
          .setPlaceholder("Choose a coinflip bet amount")
          .setDisabled(disabled)
          .addOptions(
            { label: "100", value: "100", description: `Bet ${formatCurrency(100)}` },
            { label: "500", value: "500", description: `Bet ${formatCurrency(500)}` },
            { label: "1000", value: "1000", description: `Bet ${formatCurrency(1000)}` },
            { label: "ALL", value: "all", description: "Use up to your max allowed bet" }
          )
      )
    );
  } else if (game === "roulette") {
    rows.push(
      new ActionRowBuilder().addComponents(
        new StringSelectMenuBuilder()
          .setCustomId(`casino_roulette_amount:${userId}`)
          .setPlaceholder("Choose a roulette bet amount")
          .setDisabled(disabled)
          .addOptions(
            { label: "100", value: "100", description: `Bet ${formatCurrency(100)}` },
            { label: "500", value: "500", description: `Bet ${formatCurrency(500)}` },
            { label: "1000", value: "1000", description: `Bet ${formatCurrency(1000)}` },
            { label: "ALL", value: "all", description: "Use up to your max allowed bet" }
          )
      )
    );
  }

  return rows;
}

async function buildCasinoMenuPayload(interaction, options = {}) {
  const { statusEmbed = null, disabled = false, game = null, coinflipAmount = null, rouletteAmount = null } = options;
  const profile = await fetchUser(interaction.user.id);
  const embeds = [];

  if (statusEmbed) {
    embeds.push(statusEmbed);
  }

  embeds.push(
    infoEmbed(
      "🎰 Casino Panel",
      `**Wallet:** ${formatCurrency(profile.wallet)}\n**Max Bet:** ${formatCurrency(Math.min(profile.wallet, 500000))}\n\nPick a game, then use the menu to choose your bet and outcome.`
    )
  );

  return {
    embeds,
    components: getCasinoRows(interaction.user.id, { disabled, game, coinflipAmount, rouletteAmount })
  };
}

module.exports = {
  buildCasinoMenuPayload,
  getCasinoRows
};
