const { ApplicationCommandOptionType } = require("discord.js");
const { transferToBank, fetchUser } = require("../utils/economyService");
const { errorEmbed, successEmbed } = require("../utils/embeds");
const { formatCurrency, parseAmount } = require("../utils/formatters");
const { getActor, safeReply } = require("../utils/commandContext");

module.exports = {
  name: "deposit",
  aliases: ["dep"],
  description: "Move money from wallet to bank.",
  usage: "deposit <amount|all>",
  slashOptions: [
    {
      name: "amount",
      description: "Amount to deposit or 'all'",
      type: ApplicationCommandOptionType.String,
      required: true
    }
  ],
  slashArgOrder: ["amount"],
  async execute(context, args) {
    try {
      const actor = getActor(context);
      const profile = await fetchUser(actor.id);
      const parsed = parseAmount(args[0], profile.wallet);
      if (parsed.error) {
        return safeReply(context, { embeds: [errorEmbed("Invalid Amount", parsed.error)], ephemeral: true });
      }

      if (parsed.amount > profile.wallet) {
        return safeReply(context, { embeds: [errorEmbed("Insufficient Funds", "You do not have that much money in your wallet.")], ephemeral: true });
      }

      const updated = await transferToBank(actor.id, parsed.amount);
      return safeReply(context, {
        embeds: [
          successEmbed(
            "🏦 Deposit Successful",
            `Deposited ${formatCurrency(parsed.amount)} into your bank.\n**Wallet:** ${formatCurrency(updated.wallet)}\n**Bank:** ${formatCurrency(updated.bank)}`
          )
        ]
      });
    } catch (error) {
      return safeReply(context, { embeds: [errorEmbed("Deposit Error", error.message)], ephemeral: true });
    }
  }
};
