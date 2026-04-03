const { MessageFlags } = require("discord.js");

function isInteractionContext(context) {
  return Boolean(context && context.isChatInputCommand);
}

async function safeReply(context, payload) {
  if (isInteractionContext(context)) {
    const normalizedPayload = { ...payload };
    if (normalizedPayload.ephemeral) {
      normalizedPayload.flags = MessageFlags.Ephemeral;
      delete normalizedPayload.ephemeral;
    }

    if (context.replied || context.deferred) {
      return context.followUp(normalizedPayload);
    }

    return context.reply(normalizedPayload);
  }

  return context.reply(payload);
}

function getActor(context) {
  return isInteractionContext(context) ? context.user : context.author;
}

function getTargetUser(context, optionName = "user") {
  if (isInteractionContext(context)) {
    return context.options.getUser(optionName);
  }

  return context.mentions.users.first() || null;
}

function formatUserMention(user) {
  return user ? `<@${user.id}>` : "Unknown User";
}

module.exports = {
  safeReply,
  getActor,
  getTargetUser,
  formatUserMention
};
