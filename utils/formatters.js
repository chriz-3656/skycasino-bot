function clampCurrency(value) {
  if (!Number.isFinite(value)) {
    return 0;
  }

  return Math.max(0, Math.floor(value));
}

function formatCurrency(value) {
  return `$${clampCurrency(value).toLocaleString("en-US")}`;
}

function formatDuration(ms) {
  const totalSeconds = Math.max(0, Math.ceil(ms / 1000));
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  const parts = [];
  if (hours > 0) {
    parts.push(`${hours}h`);
  }
  if (minutes > 0) {
    parts.push(`${minutes}m`);
  }
  if (seconds > 0 || parts.length === 0) {
    parts.push(`${seconds}s`);
  }

  return parts.join(" ");
}

function parseAmount(input, maxAmount, options = {}) {
  const maxAllowed = Number.isFinite(options.maxAllowed) ? Math.floor(options.maxAllowed) : null;

  if (!input) {
    return { error: "Provide an amount." };
  }

  if (input.toLowerCase() === "all" || input.toLowerCase() === "max") {
    if (!Number.isFinite(maxAmount) || maxAmount <= 0) {
      return { error: "You do not have any usable funds for that action." };
    }

    const allAmount = Math.floor(maxAmount);
    if (maxAllowed && allAmount > maxAllowed) {
      return { error: `Amount cannot exceed ${formatCurrency(maxAllowed)}.` };
    }

    return { amount: allAmount };
  }

  if (!/^\d+$/.test(input)) {
    return { error: "Amount must be a positive whole number." };
  }

  const amount = Number.parseInt(input, 10);
  if (!Number.isSafeInteger(amount) || amount <= 0) {
    return { error: "Amount must be greater than zero." };
  }

  if (maxAllowed && amount > maxAllowed) {
    return { error: `Amount cannot exceed ${formatCurrency(maxAllowed)}.` };
  }

  return { amount };
}

function getRemainingCooldown(lastUsedAt, cooldownMs, now = Date.now()) {
  if (!lastUsedAt || !Number.isFinite(cooldownMs) || cooldownMs <= 0) {
    return 0;
  }

  const lastUsedTime = new Date(lastUsedAt).getTime();
  if (!Number.isFinite(lastUsedTime)) {
    return 0;
  }

  if (lastUsedTime > now) {
    return cooldownMs;
  }

  return Math.max(0, cooldownMs - (now - lastUsedTime));
}

function randomInt(min, max) {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

function pickWeighted(items) {
  const totalWeight = items.reduce((sum, item) => sum + item.weight, 0);
  let roll = Math.random() * totalWeight;

  for (const item of items) {
    roll -= item.weight;
    if (roll <= 0) {
      return item.value;
    }
  }

  return items[items.length - 1].value;
}

module.exports = {
  clampCurrency,
  formatCurrency,
  formatDuration,
  parseAmount,
  getRemainingCooldown,
  randomInt,
  pickWeighted
};
