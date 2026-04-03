const { addCurrency, runCooldownAction } = require("../utils/economyService");
const { cooldowns, rewards } = require("../utils/constants");
const { errorEmbed, successEmbed, warningEmbed } = require("../utils/embeds");
const { formatCurrency, formatDuration, pickWeighted, randomInt } = require("../utils/formatters");
const { getActor, safeReply } = require("../utils/commandContext");

const winMessages = [
  "A rich gambler tipped you for good company.",
  "Your wild night ended with a lucky payout.",
  "You charmed a whale into dropping extra chips."
];

const lossMessages = [
  "Security fined you after a messy stunt.",
  "You paid for damages after things went sideways.",
  "A scammer cleaned out your pockets before sunrise."
];

module.exports = {
  name: "slut",
  description: "Take a risky gamble for money.",
  usage: "slut",
  slashOptions: [],
  slashArgOrder: [],
  async execute(context) {
    try {
      const actor = getActor(context);
      const result = await runCooldownAction(actor.id, {
        timestampField: "lastSlut",
        cooldownMs: cooldowns.slut,
        task: async (user) => {
          const outcome = pickWeighted([
            { value: "win", weight: 55 },
            { value: "lose", weight: 45 }
          ]);

          if (outcome === "win") {
            const amount = randomInt(rewards.slutWin.min, rewards.slutWin.max);
            user.wallet = addCurrency(user.wallet, amount);
            user.totalEarnings = addCurrency(user.totalEarnings, amount);
            return {
              user,
              outcome,
              amount,
              message: winMessages[randomInt(0, winMessages.length - 1)]
            };
          }

          if (user.wallet <= 0) {
            user.wallet = addCurrency(user.wallet, 1);
            user.totalEarnings = addCurrency(user.totalEarnings, 1);
            return {
              user,
              outcome: "mercy",
              amount: 1
            };
          }

          const amount = Math.min(user.wallet, randomInt(rewards.slutLoss.min, rewards.slutLoss.max));
          user.wallet -= amount;
          return {
            user,
            outcome,
            amount,
            message: lossMessages[randomInt(0, lossMessages.length - 1)]
          };
        }
      });

      if (result.cooldownRemaining > 0) {
        return safeReply(context, {
          embeds: [warningEmbed("🚨 Cooldown", `You need to wait **${formatDuration(result.cooldownRemaining)}** before using \`slut\` again.`)]
        });
      }

      if (result.outcome === "win") {
        return safeReply(context, {
          embeds: [
            successEmbed(
              "🔥 Risk Paid Off",
              `${result.message}\nYou gained ${formatCurrency(result.amount)}.\n**Wallet:** ${formatCurrency(result.user.wallet)}`
            )
          ]
        });
      }

      if (result.outcome === "mercy") {
        return safeReply(context, {
          embeds: [
            warningEmbed(
              "🪙 Barely Survived",
              `You had nothing to lose, so you crawled away with ${formatCurrency(result.amount)} instead.\n**Wallet:** ${formatCurrency(result.user.wallet)}`
            )
          ]
        });
      }

      return safeReply(context, {
        embeds: [
          errorEmbed(
            "💥 Bad Outcome",
            `${result.message}\nYou lost ${formatCurrency(result.amount)}.\n**Wallet:** ${formatCurrency(result.user.wallet)}`
          )
        ]
      });
    } catch (error) {
      return safeReply(context, { embeds: [errorEmbed("Slut Error", error.message)], ephemeral: true });
    }
  }
};
