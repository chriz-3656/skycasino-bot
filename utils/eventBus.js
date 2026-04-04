const { EventEmitter } = require("node:events");

const economyEvents = new EventEmitter();

function emitEconomyEvent(eventName, payload) {
  economyEvents.emit(eventName, {
    ...payload,
    at: new Date().toISOString()
  });
}

module.exports = {
  economyEvents,
  emitEconomyEvent
};
