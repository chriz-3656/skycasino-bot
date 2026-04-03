const { addCurrency, runCooldownAction } = require("../utils/economyService");
const { rewards } = require("../utils/constants");
const { errorEmbed, successEmbed, warningEmbed } = require("../utils/embeds");
const { formatCurrency, formatDuration, getRemainingCooldown, randomInt } = require("../utils/formatters");
const { getActor, safeReply } = require("../utils/commandContext");

const jobs = [
  "fixed a high-roller's lucky slot machine",
  "dealt cards at the VIP table",
  "cleaned up chips after a wild poker night",
  "worked security at the roulette room",
  "served mocktails to casino regulars"
];

module.exports = {
  name: "work",
  description: "Earn money with a random cooldown.",
  usage: "work",
  slashOptions: [],
  slashArgOrder: [],
  async execute(context) {
    try {
      const actor = getActor(context);
      const result = await runCooldownAction(actor.id, {
        timestampField: "lastWork",
        cooldownMs: 0,
        task: async (user) => {
          const remaining = getRemainingCooldown(user.lastWork, user.lastWorkDurationMs || 0);
          if (remaining > 0) {
            return { user, cooldownRemaining: remaining, applyCooldown: false };
          }

          const reward = randomInt(rewards.work.min, rewards.work.max);
          const nextCooldown = randomInt(30, 60) * 60 * 1000;
          const job = jobs[randomInt(0, jobs.length - 1)];

          user.wallet = addCurrency(user.wallet, reward);
          user.totalEarnings = addCurrency(user.totalEarnings, reward);
          user.lastWorkDurationMs = nextCooldown;

          return {
            user,
            reward,
            nextCooldown,
            job
          };
        }
      });

      if (result.cooldownRemaining > 0) {
        return safeReply(context, {
          embeds: [warningEmbed("🛠️ Work Cooldown", `You can work again in **${formatDuration(result.cooldownRemaining)}**.`)]
        });
      }

      return safeReply(context, {
        embeds: [
          successEmbed(
            "🛠️ Shift Complete",
            `You ${result.job} and earned ${formatCurrency(result.reward)}.\n**Wallet:** ${formatCurrency(result.user.wallet)}\n**Next shift:** ${formatDuration(result.nextCooldown)}`
          )
        ]
      });
    } catch (error) {
      await safeReply(context, { embeds: [errorEmbed("Work Error", error.message)], ephemeral: true });
    }
  }
};
