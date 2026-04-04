const { ApplicationCommandOptionType } = require("discord.js");
const { transferToWallet, fetchUser } = require("../utils/economyService");
const { errorEmbed, successEmbed } = require("../utils/embeds");
const { formatCurrency, parseAmount } = require("../utils/formatters");
const { getActor, safeReply } = require("../utils/commandContext");

module.exports = {
  name: "withdraw",
  aliases: ["with"],
  description: "Move money from bank to wallet.",
  usage: "withdraw <amount|all>",
  slashOptions: [
    {
      name: "amount",
      description: "Amount to withdraw or 'all'",
      type: ApplicationCommandOptionType.String,
      required: true
    }
  ],
  slashArgOrder: ["amount"],
  async execute(context, args) {
    try {
      const actor = getActor(context);
      const profile = await fetchUser(actor.id);
      const parsed = parseAmount(args[0], profile.bank);
      if (parsed.error) {
        return safeReply(context, { embeds: [errorEmbed("Invalid Amount", parsed.error)], ephemeral: true });
      }

      if (parsed.amount > profile.bank) {
        return safeReply(context, { embeds: [errorEmbed("Insufficient Funds", "You do not have that much money in your bank.")], ephemeral: true });
      }

      const updated = await transferToWallet(actor.id, parsed.amount);
      return safeReply(context, {
        embeds: [
          successEmbed(
            "💸 Withdrawal Successful",
            `Withdrew ${formatCurrency(parsed.amount)} into your wallet.\n**Wallet:** ${formatCurrency(updated.wallet)}\n**Bank:** ${formatCurrency(updated.bank)}`
          )
        ]
      });
    } catch (error) {
      return safeReply(context, { embeds: [errorEmbed("Withdraw Error", error.message)], ephemeral: true });
    }
  }
};
