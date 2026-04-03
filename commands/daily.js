const { addCurrency, runCooldownAction } = require("../utils/economyService");
const { cooldowns, rewards } = require("../utils/constants");
const { errorEmbed, successEmbed, warningEmbed } = require("../utils/embeds");
const { formatCurrency, formatDuration, randomInt } = require("../utils/formatters");
const { getActor, safeReply } = require("../utils/commandContext");

module.exports = {
  name: "daily",
  description: "Claim your daily reward.",
  usage: "daily",
  slashOptions: [],
  slashArgOrder: [],
  async execute(context) {
    try {
      const actor = getActor(context);
      const reward = randomInt(rewards.daily.min, rewards.daily.max);
      const result = await runCooldownAction(actor.id, {
        timestampField: "lastDaily",
        cooldownMs: cooldowns.daily,
        task: async (user) => {
          user.wallet = addCurrency(user.wallet, reward);
          user.totalEarnings = addCurrency(user.totalEarnings, reward);
          return { user, reward };
        }
      });

      if (result.cooldownRemaining > 0) {
        return safeReply(context, {
          embeds: [warningEmbed("⏳ Daily Cooldown", `You can claim your next daily reward in **${formatDuration(result.cooldownRemaining)}**.`)]
        });
      }

      return safeReply(context, {
        embeds: [
          successEmbed(
            "🎁 Daily Claimed",
            `You received ${formatCurrency(result.reward)}.\n**Wallet:** ${formatCurrency(result.user.wallet)}\nCome back in 24 hours for the next claim.`
          )
        ]
      });
    } catch (error) {
      return safeReply(context, { embeds: [errorEmbed("Daily Error", error.message)], ephemeral: true });
    }
  }
};
