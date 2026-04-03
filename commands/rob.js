const { ApplicationCommandOptionType } = require("discord.js");
const { attemptRobbery } = require("../utils/economyService");
const { cooldowns, limits, rewards } = require("../utils/constants");
const { errorEmbed, successEmbed, warningEmbed } = require("../utils/embeds");
const { formatCurrency, formatDuration } = require("../utils/formatters");
const { formatUserMention, getActor, getTargetUser, safeReply } = require("../utils/commandContext");

module.exports = {
  name: "rob",
  description: "Attempt to steal from another user.",
  usage: "rob @user",
  slashOptions: [
    {
      name: "user",
      description: "User to rob",
      type: ApplicationCommandOptionType.User,
      required: true
    }
  ],
  slashArgOrder: ["user"],
  async execute(context) {
    const actor = getActor(context);
    const target = getTargetUser(context);
    if (!target) {
      return safeReply(context, { embeds: [errorEmbed("Missing Target", "Mention a user to rob.")], ephemeral: true });
    }

    if (target.bot) {
      return safeReply(context, { embeds: [errorEmbed("Invalid Target", "You cannot rob bots.")], ephemeral: true });
    }

    if (target.id === actor.id) {
      return safeReply(context, { embeds: [errorEmbed("Invalid Target", "You cannot rob yourself.")], ephemeral: true });
    }

    try {
      const result = await attemptRobbery(actor.id, target.id, {
        cooldownMs: cooldowns.rob,
        minimumSelfWallet: limits.robMinimumSelfWallet,
        minimumVictimWallet: limits.robMinimumVictimWallet,
        successRate: 38,
        rewardRange: rewards.rob,
        penaltyRange: { min: 100, max: 350 }
      });

      if (result.cooldownRemaining > 0) {
        return safeReply(context, {
          embeds: [warningEmbed("🚔 Rob Cooldown", `You can attempt another robbery in **${formatDuration(result.cooldownRemaining)}**.`)]
        });
      }

      if (result.blocked === "self-wallet") {
        return safeReply(context, {
          embeds: [
            warningEmbed(
              "Need More Cash",
              `You need at least ${formatCurrency(limits.robMinimumSelfWallet)} in your wallet to risk a robbery.`
            )
          ]
        });
      }

      if (result.blocked === "victim-wallet") {
        return safeReply(context, {
          embeds: [
            warningEmbed(
              "Target Too Poor",
              `${formatUserMention(target)} needs at least ${formatCurrency(limits.robMinimumVictimWallet)} in their wallet before they are worth robbing.`
            )
          ]
        });
      }

      if (result.outcome === "success") {
        return safeReply(context, {
          embeds: [
            successEmbed(
              "🕶️ Robbery Success",
              `You stole ${formatCurrency(result.amount)} from ${formatUserMention(target)}.\n**Your wallet:** ${formatCurrency(result.robber.wallet)}`
            )
          ]
        });
      }

      return safeReply(context, {
        embeds: [
          errorEmbed(
            "🚨 Robbery Failed",
            `${formatUserMention(target)} caught you. You paid ${formatCurrency(result.amount)} in compensation.\n**Your wallet:** ${formatCurrency(result.robber.wallet)}`
          )
        ]
      });
    } catch (error) {
      return safeReply(context, { embeds: [errorEmbed("Rob Error", error.message)], ephemeral: true });
    }
  }
};
