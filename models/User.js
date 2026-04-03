const mongoose = require("mongoose");

const userSchema = new mongoose.Schema(
  {
    userId: {
      type: String,
      required: true,
      unique: true,
      index: true
    },
    wallet: {
      type: Number,
      default: 0,
      min: 0
    },
    bank: {
      type: Number,
      default: 0,
      min: 0
    },
    totalEarnings: {
      type: Number,
      default: 0,
      min: 0
    },
    lastDaily: {
      type: Date,
      default: null
    },
    lastWork: {
      type: Date,
      default: null
    },
    lastWorkDurationMs: {
      type: Number,
      default: 0
    },
    lastSlut: {
      type: Date,
      default: null
    },
    lastRob: {
      type: Date,
      default: null
    }
  },
  {
    versionKey: false,
    timestamps: true
  }
);

module.exports = mongoose.models.User || mongoose.model("User", userSchema);
