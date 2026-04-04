const { ApplicationCommandOptionType } = require("discord.js");
const { tipUsers, fetchUser } = require("../utils/economyService");
const { errorEmbed, successEmbed } = require("../utils/embeds");
const { formatCurrency, parseAmount } = require("../utils/formatters");
const { formatUserMention, getActor, getTargetUser, safeReply } = require("../utils/commandContext");

module.exports = {
  name: "tip",
  description: "Send money to another user.",
  usage: "tip @user <amount|all>",
  slashOptions: [
    {
      name: "user",
      description: "User to receive the tip",
      type: ApplicationCommandOptionType.User,
      required: true
    },
    {
      name: "amount",
      description: "Amount to tip or 'all'",
      type: ApplicationCommandOptionType.String,
      required: true
    }
  ],
  slashArgOrder: ["user", "amount"],
  async execute(context, args) {
    try {
      const actor = getActor(context);
      const target = getTargetUser(context);
      if (!target) {
        return safeReply(context, { embeds: [errorEmbed("Missing Target", "Mention a user to tip.")], ephemeral: true });
      }

      if (target.bot) {
        return safeReply(context, { embeds: [errorEmbed("Invalid Target", "You cannot tip bots.")], ephemeral: true });
      }

      if (target.id === actor.id) {
        return safeReply(context, { embeds: [errorEmbed("Invalid Target", "You cannot tip yourself.")], ephemeral: true });
      }

      const sender = await fetchUser(actor.id);
      const amountArg = args.find((arg) => arg && !arg.startsWith("<@"));
      const parsed = parseAmount(amountArg, sender.wallet);
      if (parsed.error) {
        return safeReply(context, { embeds: [errorEmbed("Invalid Amount", parsed.error)], ephemeral: true });
      }

      if (parsed.amount > sender.wallet) {
        return safeReply(context, { embeds: [errorEmbed("Insufficient Funds", "You do not have that much money in your wallet.")], ephemeral: true });
      }

      const result = await tipUsers(actor.id, target.id, parsed.amount);
      const taxLine = result.taxAmount > 0 ? `\n**Tax:** ${formatCurrency(result.taxAmount)}` : "";
      return safeReply(context, {
        embeds: [
          successEmbed(
            "🎁 Tip Sent",
            `You sent ${formatCurrency(result.netAmount)} to ${formatUserMention(target)}.${taxLine}\n**Your wallet:** ${formatCurrency(result.sender.wallet)}`
          )
        ]
      });
    } catch (error) {
      return safeReply(context, { embeds: [errorEmbed("Tip Error", error.message)], ephemeral: true });
    }
  }
};
