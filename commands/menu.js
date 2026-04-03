const { sendMainMenu } = require("../utils/ui/mainMenu");

module.exports = {
  name: "menu",
  description: "Open the interactive casino app menu.",
  usage: "menu",
  slashOptions: [],
  slashArgOrder: [],
  async execute(context, args, client) {
    await sendMainMenu(context, client);
  }
};
