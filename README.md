# Discord Casino Economy Bot

Production-ready Discord economy and casino bot built with `discord.js` v14, `mongoose`, and a JSON fallback store.

## Features

- Modular command and event architecture
- Wallet, bank, total earnings, and cooldown tracking
- MongoDB persistence with automatic JSON fallback
- Concurrency-safe economy updates for transfers and robbery actions
- Gambling commands with strict validation and embed-based responses
- Optional `leaderboard` command included

## Commands

- Prefix and slash commands are both supported.
- Examples: `!balance` and `/balance`, `!daily` and `/daily`
- Prefix aliases like `!bal`, `!lb`, and `!top` still work.

## Setup

1. Install dependencies:

```bash
npm install
```

2. Fill in `.env`:

```env
DISCORD_TOKEN=your_bot_token
PREFIX=!
MONGO_URI=mongodb://127.0.0.1:27017/casino-bot
DASHBOARD_HOST=127.0.0.1
DASHBOARD_PORT=3001
DEFAULT_STARTING_WALLET=500
DEFAULT_STARTING_BANK=0
```

3. Start the bot:

```bash
npm start
```

4. Open the local dashboard after startup:

```text
http://127.0.0.1:3001
```

5. Wait a few seconds after startup for slash commands to register globally. Prefix commands work immediately.

## Notes

- In development, if `MONGO_URI` is missing or MongoDB is unavailable, the bot stores data in `data/economy.json`.
- In production, MongoDB is required and startup will fail if `MONGO_URI` is missing or unreachable.
- The built-in dashboard polls the bot locally and updates every 3 seconds while the process is running.
- The bot requires the `Message Content Intent` to be enabled in the Discord developer portal.
- Use Node.js 20+ for the tested runtime target.
- Gambling bets are capped at `$500,000` per command.
