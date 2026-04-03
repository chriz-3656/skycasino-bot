const { MessageFlags } = require("discord.js");
const { addCurrency, fetchUser, playWalletGame, runCooldownAction, tipUsers, transferToBank, transferToWallet } = require("../economyService");
const { rewards, limits } = require("../constants");
const { errorEmbed, infoEmbed, successEmbed, warningEmbed } = require("../embeds");
const { formatCurrency, formatDuration, getRemainingCooldown, parseAmount, randomInt } = require("../formatters");
const { buildCasinoMenuPayload } = require("./casinoMenu");
const { buildEconomyMenuPayload } = require("./economyMenu");
const { buildMainMenuPayload } = require("./mainMenu");

const UI_COOLDOWN_MS = 1500;
const redNumbers = new Set([1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36]);
const blackNumbers = new Set([2, 4, 6, 8, 10, 11, 13, 15, 17, 20, 22, 24, 26, 28, 29, 31, 33, 35]);
const jobs = [
  "fixed a high-roller's lucky slot machine",
  "dealt cards at the VIP table",
  "cleaned up chips after a wild poker night",
  "worked security at the roulette room",
  "served mocktails to casino regulars"
];

function createInteractionHandler(client) {
  return {
    cooldowns: new Map(),
    async handleComponent(interaction) {
      if (!interaction.inGuild()) {
        return;
      }

      const parts = interaction.customId.split(":");
      const ownerId = parts[parts.length - 1];

      if (ownerId && ownerId !== interaction.user.id) {
        await interaction.reply({
          content: "This is not your session",
          flags: MessageFlags.Ephemeral
        });
        return;
      }

      const cooldownRemaining = getUiCooldownRemaining(this.cooldowns, interaction.user.id);
      if (cooldownRemaining > 0) {
        await interaction.reply({
          content: "⏳ Slow down!",
          flags: MessageFlags.Ephemeral
        });
        return;
      }

      this.cooldowns.set(interaction.user.id, Date.now() + UI_COOLDOWN_MS);

      try {
        if (interaction.isButton()) {
          await handleButtonInteraction(client, interaction, parts);
        } else if (interaction.isStringSelectMenu()) {
          await handleSelectInteraction(client, interaction, parts);
        }
      } catch (error) {
        console.error(`UI interaction failed: ${interaction.customId}`, error);
        logUiActivity(client, interaction, interaction.customId, "error", `UI action failed: ${interaction.customId}`);

        if (interaction.deferred || interaction.replied) {
          await interaction.followUp({
            embeds: [errorEmbed("UI Error", error.message || "Something went wrong while handling that action.")],
            flags: MessageFlags.Ephemeral
          });
          return;
        }

        await interaction.reply({
          embeds: [errorEmbed("UI Error", error.message || "Something went wrong while handling that action.")],
          flags: MessageFlags.Ephemeral
        });
      }
    }
  };
}

function getUiCooldownRemaining(cooldowns, userId) {
  const expiresAt = cooldowns.get(userId);
  if (!expiresAt) {
    return 0;
  }

  return Math.max(0, expiresAt - Date.now());
}

function logUiActivity(client, interaction, action, status, summary) {
  client.monitoring.activityFeed.unshift({
    id: `${Date.now()}-${interaction.user.id}-${action}`,
    type: "ui",
    command: action,
    status,
    source: "component",
    userTag: interaction.user.tag,
    userId: interaction.user.id,
    summary,
    at: new Date().toISOString()
  });
  if (client.monitoring.activityFeed.length > 40) {
    client.monitoring.activityFeed.length = 40;
  }
}

async function handleButtonInteraction(client, interaction, parts) {
  const action = parts[0];

  switch (action) {
    case "menu_work":
      await runWorkFlow(client, interaction);
      return;
    case "menu_balance":
      await showBalance(client, interaction);
      return;
    case "menu_casino":
      await interaction.update(await buildCasinoMenuPayload(interaction));
      logUiActivity(client, interaction, action, "success", `${interaction.user.tag} opened the casino panel`);
      return;
    case "menu_economy":
      await interaction.update(await buildEconomyMenuPayload(interaction));
      logUiActivity(client, interaction, action, "success", `${interaction.user.tag} opened the economy panel`);
      return;
    case "menu_back":
      await interaction.update(await buildMainMenuPayload(client, interaction.user));
      logUiActivity(client, interaction, action, "success", `${interaction.user.tag} returned to the main menu`);
      return;
    case "economy_deposit":
      await interaction.update(await buildEconomyMenuPayload(interaction, { amountAction: "deposit" }));
      logUiActivity(client, interaction, action, "success", `${interaction.user.tag} opened deposit presets`);
      return;
    case "economy_withdraw":
      await interaction.update(await buildEconomyMenuPayload(interaction, { amountAction: "withdraw" }));
      logUiActivity(client, interaction, action, "success", `${interaction.user.tag} opened withdrawal presets`);
      return;
    case "economy_transfer":
      await openTransferMenu(client, interaction);
      return;
    case "casino_coinflip":
      await interaction.update(await buildCasinoMenuPayload(interaction, { game: "coinflip", statusEmbed: infoEmbed("🪙 Coinflip", "Choose a bet amount below to continue.") }));
      logUiActivity(client, interaction, action, "success", `${interaction.user.tag} opened coinflip presets`);
      return;
    case "casino_roulette":
      await interaction.update(await buildCasinoMenuPayload(interaction, { game: "roulette", statusEmbed: infoEmbed("🎡 Roulette", "Choose a bet amount below to continue.") }));
      logUiActivity(client, interaction, action, "success", `${interaction.user.tag} opened roulette presets`);
      return;
    default:
      await interaction.reply({
        content: "Unknown action.",
        flags: MessageFlags.Ephemeral
      });
  }
}

async function handleSelectInteraction(client, interaction, parts) {
  const action = parts[0];

  switch (action) {
    case "economy_amount":
      await handleEconomyAmount(interaction, parts[1], interaction.values[0]);
      logUiActivity(client, interaction, interaction.customId, "success", `${interaction.user.tag} completed an economy ${parts[1]} action`);
      return;
    case "economy_transfer_target":
      await interaction.update(
        await buildEconomyMenuPayload(interaction, {
          statusEmbed: infoEmbed("🎁 Transfer", "Choose how much to send."),
          transferTargetId: interaction.values[0]
        })
      );
      logUiActivity(client, interaction, interaction.customId, "success", `${interaction.user.tag} selected a transfer target`);
      return;
    case "economy_transfer_amount":
      await handleTransferAmount(interaction, parts[1], interaction.values[0]);
      logUiActivity(client, interaction, interaction.customId, "success", `${interaction.user.tag} sent a transfer`);
      return;
    case "casino_coinflip_amount":
      await interaction.update(
        await buildCasinoMenuPayload(interaction, {
          coinflipAmount: interaction.values[0],
          statusEmbed: infoEmbed("🪙 Coinflip", "Choose heads or tails.")
        })
      );
      logUiActivity(client, interaction, interaction.customId, "success", `${interaction.user.tag} selected a coinflip bet amount`);
      return;
    case "casino_roulette_amount":
      await interaction.update(
        await buildCasinoMenuPayload(interaction, {
          rouletteAmount: interaction.values[0],
          statusEmbed: infoEmbed("🎡 Roulette", "Choose a color or number.")
        })
      );
      logUiActivity(client, interaction, interaction.customId, "success", `${interaction.user.tag} selected a casino bet amount`);
      return;
    case "casino_coinflip_choice":
      await handleCoinflip(interaction, parts[1], interaction.values[0]);
      logUiActivity(client, interaction, interaction.customId, "success", `${interaction.user.tag} completed a coinflip`);
      return;
    case "casino_roulette_target_a":
    case "casino_roulette_target_b":
      await handleRoulette(interaction, parts[1], interaction.values[0]);
      logUiActivity(client, interaction, interaction.customId, "success", `${interaction.user.tag} completed a roulette spin`);
      return;
    default:
      await interaction.reply({
        content: "Unknown menu action.",
        flags: MessageFlags.Ephemeral
      });
  }
}

async function runWorkFlow(client, interaction) {
  await interaction.update(await buildMainMenuPayload(client, interaction.user, { disabled: true, statusEmbed: infoEmbed("🛠️ Work", "Processing your shift...") }));

  const result = await runCooldownAction(interaction.user.id, {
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

  const statusEmbed = result.cooldownRemaining > 0
    ? warningEmbed("🛠️ Work Cooldown", `You can work again in **${formatDuration(result.cooldownRemaining)}**.`)
    : successEmbed(
      "🛠️ Shift Complete",
      `You ${result.job} and earned ${formatCurrency(result.reward)}.\n**Wallet:** ${formatCurrency(result.user.wallet)}\n**Next shift:** ${formatDuration(result.nextCooldown)}`
    );

  await interaction.editReply(await buildMainMenuPayload(client, interaction.user, { statusEmbed }));
}

async function showBalance(client, interaction) {
  const user = await fetchUser(interaction.user.id);
  await interaction.update(
    await buildMainMenuPayload(client, interaction.user, {
      statusEmbed: infoEmbed(
        "💰 Balance",
        `**Wallet:** ${formatCurrency(user.wallet)}\n**Bank:** ${formatCurrency(user.bank)}\n**Net Worth:** ${formatCurrency(user.wallet + user.bank)}\n**Lifetime Earnings:** ${formatCurrency(user.totalEarnings)}`
      )
    })
  );
}

async function openTransferMenu(client, interaction) {
  const members = interaction.guild.members.cache
    .filter((member) => !member.user.bot && member.id !== interaction.user.id)
    .first(25)
    .map((member) => ({
      label: member.displayName.slice(0, 100),
      value: member.id,
      description: `Send funds to ${member.user.username}`.slice(0, 100)
    }));

  if (members.length === 0) {
    await interaction.update(
      await buildEconomyMenuPayload(interaction, {
        statusEmbed: warningEmbed("🎁 Transfer Unavailable", "No eligible members were found in this server.")
      })
    );
    return;
  }

  await interaction.update(
    await buildEconomyMenuPayload(interaction, {
      statusEmbed: infoEmbed("🎁 Transfer", "Choose a player to receive your funds."),
      transferTargets: members
    })
  );
  logUiActivity(client, interaction, "economy_transfer", "success", `${interaction.user.tag} opened transfer target selection`);
}

async function handleEconomyAmount(interaction, action, amountValue) {
  const profile = await fetchUser(interaction.user.id);
  const available = action === "deposit" ? profile.wallet : profile.bank;
  const parsed = parseAmount(amountValue, available);

  if (parsed.error) {
    await interaction.reply({
      embeds: [errorEmbed("Invalid Amount", parsed.error)],
      flags: MessageFlags.Ephemeral
    });
    return;
  }

  await interaction.update(
    await buildEconomyMenuPayload(interaction, {
      amountAction: action,
      disabled: true,
      statusEmbed: infoEmbed(action === "deposit" ? "🏦 Deposit" : "💸 Withdraw", "Processing your transaction...")
    })
  );

  const updated = action === "deposit"
    ? await transferToBank(interaction.user.id, parsed.amount)
    : await transferToWallet(interaction.user.id, parsed.amount);

  const statusEmbed = action === "deposit"
    ? successEmbed(
      "🏦 Deposit Successful",
      `Deposited ${formatCurrency(parsed.amount)} into your bank.\n**Wallet:** ${formatCurrency(updated.wallet)}\n**Bank:** ${formatCurrency(updated.bank)}`
    )
    : successEmbed(
      "💸 Withdrawal Successful",
      `Withdrew ${formatCurrency(parsed.amount)} into your wallet.\n**Wallet:** ${formatCurrency(updated.wallet)}\n**Bank:** ${formatCurrency(updated.bank)}`
    );

  await interaction.editReply(await buildEconomyMenuPayload(interaction, { statusEmbed }));
}

async function handleTransferAmount(interaction, targetId, amountValue) {
  const sender = await fetchUser(interaction.user.id);
  const parsed = parseAmount(amountValue, sender.wallet);

  if (parsed.error) {
    await interaction.reply({
      embeds: [errorEmbed("Invalid Amount", parsed.error)],
      flags: MessageFlags.Ephemeral
    });
    return;
  }

  const targetMember = await interaction.guild.members.fetch(targetId).catch(() => null);
  if (!targetMember || targetMember.user.bot) {
    await interaction.reply({
      embeds: [errorEmbed("Invalid Target", "That user is not available for transfers.")],
      flags: MessageFlags.Ephemeral
    });
    return;
  }

  await interaction.update(
    await buildEconomyMenuPayload(interaction, {
      transferTargetId: targetId,
      disabled: true,
      statusEmbed: infoEmbed("🎁 Transfer", "Processing your transfer...")
    })
  );

  const result = await tipUsers(interaction.user.id, targetId, parsed.amount);
  await interaction.editReply(
    await buildEconomyMenuPayload(interaction, {
      statusEmbed: successEmbed(
        "🎁 Transfer Sent",
        `You sent ${formatCurrency(parsed.amount)} to <@${targetId}>.\n**Your wallet:** ${formatCurrency(result.sender.wallet)}`
      )
    })
  );
}

async function handleCoinflip(interaction, amountValue, choice) {
  const user = await fetchUser(interaction.user.id);
  const parsed = resolveCasinoAmount(amountValue, user.wallet);

  if (parsed.error) {
    await interaction.reply({
      embeds: [errorEmbed("Invalid Amount", parsed.error)],
      flags: MessageFlags.Ephemeral
    });
    return;
  }

  await interaction.update(
    await buildCasinoMenuPayload(interaction, {
      coinflipAmount: amountValue,
      disabled: true,
      statusEmbed: infoEmbed("🪙 Coinflip", "Flipping the coin...")
    })
  );

  const result = Math.random() < 0.5 ? "heads" : "tails";
  const normalizedChoice = choice.startsWith("h") ? "heads" : "tails";
  const outcome = await playWalletGame(interaction.user.id, parsed.amount, async () => ({
    profit: normalizedChoice === result ? parsed.amount : -parsed.amount
  }));
  const statusEmbed = normalizedChoice === result
    ? successEmbed(
      "🪙 Coinflip Win",
      `The coin landed on **${result}**. You won ${formatCurrency(parsed.amount)}.\n**Wallet:** ${formatCurrency(outcome.user.wallet)}`
    )
    : errorEmbed(
      "🪙 Coinflip Loss",
      `The coin landed on **${result}**. You lost ${formatCurrency(parsed.amount)}.\n**Wallet:** ${formatCurrency(outcome.user.wallet)}`
    );

  await interaction.editReply(await buildCasinoMenuPayload(interaction, { statusEmbed }));
}

async function handleRoulette(interaction, amountValue, choice) {
  const user = await fetchUser(interaction.user.id);
  const parsed = resolveCasinoAmount(amountValue, user.wallet);

  if (parsed.error) {
    await interaction.reply({
      embeds: [errorEmbed("Invalid Bet", parsed.error)],
      flags: MessageFlags.Ephemeral
    });
    return;
  }

  await interaction.update(
    await buildCasinoMenuPayload(interaction, {
      rouletteAmount: amountValue,
      disabled: true,
      statusEmbed: infoEmbed("🎡 Roulette", "Spinning the wheel...")
    })
  );

  const spin = randomInt(0, 36);
  const color = getRouletteColor(spin);
  const validColors = new Set(["red", "black", "green"]);
  const isNumberBet = /^\d+$/.test(choice);
  const numberChoice = isNumberBet ? Number.parseInt(choice, 10) : null;

  let statusEmbed;
  if (isNumberBet && numberChoice === spin) {
    const winnings = parsed.amount * 35;
    const outcome = await playWalletGame(interaction.user.id, parsed.amount, async () => ({ profit: winnings }));
    statusEmbed = successEmbed(
      "🎡 Roulette Jackpot",
      `The wheel landed on **${spin} ${color}**. Your number hit.\nYou won ${formatCurrency(winnings)}.\n**Wallet:** ${formatCurrency(outcome.user.wallet)}`
    );
  } else if (validColors.has(choice) && choice === color) {
    const multiplier = color === "green" ? 14 : 2;
    const winnings = parsed.amount * (multiplier - 1);
    const outcome = await playWalletGame(interaction.user.id, parsed.amount, async () => ({ profit: winnings }));
    statusEmbed = successEmbed(
      "🎡 Roulette Win",
      `The wheel landed on **${spin} ${color}**.\nYou won ${formatCurrency(winnings)} on your ${choice} bet.\n**Wallet:** ${formatCurrency(outcome.user.wallet)}`
    );
  } else {
    const outcome = await playWalletGame(interaction.user.id, parsed.amount, async () => ({ profit: -parsed.amount }));
    statusEmbed = errorEmbed(
      "🎡 Roulette Loss",
      `The wheel landed on **${spin} ${color}**.\nYou lost ${formatCurrency(parsed.amount)}.\n**Wallet:** ${formatCurrency(outcome.user.wallet)}`
    );
  }

  await interaction.editReply(await buildCasinoMenuPayload(interaction, { statusEmbed }));
}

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

function resolveCasinoAmount(amountValue, wallet) {
  if (typeof amountValue === "string" && amountValue.toLowerCase() === "all") {
    if (!Number.isFinite(wallet) || wallet <= 0) {
      return { error: "You do not have any usable funds for that action." };
    }

    return { amount: Math.min(wallet, limits.maxBet) };
  }

  return parseAmount(amountValue, wallet, { maxAllowed: limits.maxBet });
}

module.exports = {
  createInteractionHandler
};
