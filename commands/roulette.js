const { ApplicationCommandOptionType } = require("discord.js");
const config = require("../config");
const { playWalletGame, fetchUser } = require("../utils/economyService");
const { errorEmbed, successEmbed } = require("../utils/embeds");
const { formatCurrency, parseAmount, randomInt } = require("../utils/formatters");
const { limits } = require("../utils/constants");
const { getActor, safeReply } = require("../utils/commandContext");

const redNumbers = new Set([1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36]);
const blackNumbers = new Set([2, 4, 6, 8, 10, 11, 13, 15, 17, 20, 22, 24, 26, 28, 29, 31, 33, 35]);

function getRouletteColor(number) {
  if (number === 0) {
    return "green";
  }
  if (redNumbers.has(number)) {
    return "red";
  }
  if (blackNumbers.has(number)) {
    return "black";
  }
  return "unknown";
}

module.exports = {
  name: "roulette",
  description: "Bet on a roulette color or number.",
  usage: "roulette <bet> <red|black|green|0-36>",
  slashOptions: [
    {
      name: "amount",
      description: "Bet amount",
      type: ApplicationCommandOptionType.String,
      required: true
    },
    {
      name: "target",
      description: "Color or number to bet on",
      type: ApplicationCommandOptionType.String,
      required: true
    }
  ],
  slashArgOrder: ["amount", "target"],
  async execute(context, args) {
    try {
      const actor = getActor(context);
      const user = await fetchUser(actor.id);
      const parsed = parseAmount(args[0], user.wallet, { maxAllowed: limits.maxBet });
      if (parsed.error) {
        return safeReply(context, { embeds: [errorEmbed("Invalid Bet", parsed.error)], ephemeral: true });
      }

      if (parsed.amount > user.wallet) {
        return safeReply(context, { embeds: [errorEmbed("Insufficient Funds", "You do not have that much money in your wallet.")], ephemeral: true });
      }

      const choice = (args[1] || "").toLowerCase();
      const validColors = new Set(["red", "black", "green"]);
      const isNumberBet = /^\d+$/.test(choice);
      const numberChoice = isNumberBet ? Number.parseInt(choice, 10) : null;

      if (!validColors.has(choice) && (!isNumberBet || numberChoice < 0 || numberChoice > 36)) {
        return safeReply(context, {
          embeds: [errorEmbed("Invalid Bet", "Bet on `red`, `black`, `green`, or a number from `0` to `36`.")],
          ephemeral: true
        });
      }

      const spin = randomInt(0, 36);
      const color = getRouletteColor(spin);

      if (isNumberBet && numberChoice === spin) {
        const numberProfit = parsed.amount * Math.max(20, 35 - Math.ceil(config.economy.houseEdgePercent));
        const outcome = await playWalletGame(actor.id, parsed.amount, async () => ({
          profit: numberProfit
        }));
        return safeReply(context, {
          embeds: [
            successEmbed(
              "🎡 Roulette Jackpot",
              `The wheel landed on **${spin} ${color}**. Your number hit.\nYou won ${formatCurrency(outcome.profit)} after house tax.\n**Wallet:** ${formatCurrency(outcome.user.wallet)}`
            )
          ]
        });
      }

      if (validColors.has(choice) && choice === color) {
        const multiplier = color === "green" ? 12 : 2;
        const winnings = parsed.amount * (multiplier - 1);
        const outcome = await playWalletGame(actor.id, parsed.amount, async () => ({
          profit: winnings
        }));
        return safeReply(context, {
          embeds: [
            successEmbed(
              "🎡 Roulette Win",
              `The wheel landed on **${spin} ${color}**.\nYou won ${formatCurrency(outcome.profit)} after house tax on your ${choice} bet.\n**Wallet:** ${formatCurrency(outcome.user.wallet)}`
            )
          ]
        });
      }

      const outcome = await playWalletGame(actor.id, parsed.amount, async () => ({
        profit: -parsed.amount
      }));
      return safeReply(context, {
        embeds: [
          errorEmbed(
            "🎡 Roulette Loss",
            `The wheel landed on **${spin} ${color}**.\nYou lost ${formatCurrency(parsed.amount)}.\n**Wallet:** ${formatCurrency(outcome.user.wallet)}`
          )
        ]
      });
    } catch (error) {
      return safeReply(context, { embeds: [errorEmbed("Roulette Error", error.message)], ephemeral: true });
    }
  }
};
