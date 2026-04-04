const { ApplicationCommandOptionType } = require("discord.js");
const { fetchUser } = require("../utils/economyService");
const { infoEmbed } = require("../utils/embeds");
const { formatCurrency } = require("../utils/formatters");
const { formatUserMention, getActor, getTargetUser, safeReply } = require("../utils/commandContext");

module.exports = {
  name: "balance",
  aliases: ["bal"],
  description: "Show wallet and bank balance.",
  usage: "balance [@user]",
  slashOptions: [
    {
      name: "user",
      description: "User to inspect",
      type: ApplicationCommandOptionType.User,
      required: false
    }
  ],
  slashArgOrder: ["user"],
  async execute(context) {
    try {
      const target = getTargetUser(context) || getActor(context);
      const user = await fetchUser(target.id);

      const embed = infoEmbed(
        "💰 Balance",
        `**User:** ${formatUserMention(target)}\n**Wallet:** ${formatCurrency(user.wallet)}\n**Bank:** ${formatCurrency(user.bank)}\n**Net Worth:** ${formatCurrency(user.wallet + user.bank)}\n**Lifetime Earnings:** ${formatCurrency(user.totalEarnings)}`
      );

      await safeReply(context, { embeds: [embed] });
    } catch (error) {
      await safeReply(context, { embeds: [infoEmbed("Balance Error", error.message || "Unable to fetch that balance right now.")], ephemeral: true });
    }
  }
};
