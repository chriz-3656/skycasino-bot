const { ApplicationCommandOptionType } = require("discord.js");
const { playWalletGame, fetchUser } = require("../utils/economyService");
const { errorEmbed, successEmbed } = require("../utils/embeds");
const { formatCurrency, parseAmount } = require("../utils/formatters");
const { limits } = require("../utils/constants");
const { getActor, safeReply } = require("../utils/commandContext");

module.exports = {
  name: "coinflip",
  aliases: ["cf"],
  description: "Bet on heads or tails.",
  usage: "coinflip <amount> <heads|tails>",
  slashOptions: [
    {
      name: "amount",
      description: "Bet amount",
      type: ApplicationCommandOptionType.String,
      required: true
    },
    {
      name: "choice",
      description: "Heads or tails",
      type: ApplicationCommandOptionType.String,
      required: true,
      choices: [
        { name: "Heads", value: "heads" },
        { name: "Tails", value: "tails" }
      ]
    }
  ],
  slashArgOrder: ["amount", "choice"],
  async execute(context, args) {
    const actor = getActor(context);
    const user = await fetchUser(actor.id);
    const parsed = parseAmount(args[0], user.wallet, { maxAllowed: limits.maxBet });
    if (parsed.error) {
      return safeReply(context, { embeds: [errorEmbed("Invalid Amount", parsed.error)], ephemeral: true });
    }

    if (parsed.amount > user.wallet) {
      return safeReply(context, { embeds: [errorEmbed("Insufficient Funds", "You do not have that much money in your wallet.")], ephemeral: true });
    }

    const choice = (args[1] || "").toLowerCase();
    if (!["heads", "tails", "h", "t"].includes(choice)) {
      return safeReply(context, { embeds: [errorEmbed("Invalid Choice", "Choose `heads` or `tails`.")], ephemeral: true });
    }

    const normalizedChoice = choice.startsWith("h") ? "heads" : "tails";
    const result = Math.random() < 0.5 ? "heads" : "tails";

    if (normalizedChoice === result) {
      const outcome = await playWalletGame(actor.id, parsed.amount, async () => ({
        profit: parsed.amount
      }));
      return safeReply(context, {
        embeds: [
          successEmbed(
            "🪙 Coinflip Win",
            `The coin landed on **${result}**. You won ${formatCurrency(parsed.amount)}.\n**Wallet:** ${formatCurrency(outcome.user.wallet)}`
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
          "🪙 Coinflip Loss",
          `The coin landed on **${result}**. You lost ${formatCurrency(parsed.amount)}.\n**Wallet:** ${formatCurrency(outcome.user.wallet)}`
        )
      ]
    });
  }
};
