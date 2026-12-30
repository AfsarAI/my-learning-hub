# My Learning Hub — Study & Browser Monitor Extension (MV3 v2.3)

Lightweight, zero-build Chrome/Brave extension that automatically tracks study and accountability activity across **YouTube.com, WhatsApp Web, IITM BS Portal (including embedded lecture iframes!), LeetCode, GitHub, ChatGPT, Gemini, Docs/Research, background audio tabs, and all other non-excluded websites** — even when My Learning Hub is closed.

## Upgrading from v2.0–v2.2 → v2.3

1. Open `brave://extensions` or `chrome://extensions`.
2. Click the **Reload (↻)** button on **My Learning Hub — Study & Browser Monitor**.
3. Your existing `mlh_ext_...` Sync Token stays connected — zero re-pairing required!

## What's New in v2.3

- **Sub-second tab switching:** Coalesces tab switches to ~25ms and pushes the new tab atomically without sending a clearing `'offline'` flicker.
- **Same-browser background audio/video tabs:** Keeps playing YouTube songs/videos from inactive tabs in the same browser (`Playing in Background` strip) without overwriting your active tab.
- **Unfiltered domain visibility:** Tracks `web.whatsapp.com` (strictly `"WhatsApp Web"`, zero message previews), Telegram, Discord, and all other non-excluded `http(s)` sites cleanly.

## First-Time Setup

1. Open `https://my-learning-hub-steel.vercel.app/monitor`, scroll to **Laptop & Browser Monitor**, and click **Generate Sync Token**.
2. Open `chrome://extensions` or `brave://extensions` and enable **Developer mode**.
3. Click **Load unpacked** and select this `extension/` folder.
4. Click the extension icon, paste your `mlh_ext_...` token, and click **Connect & Verify**.

## Privacy & Idle Protection

- **Skips automatically:** Incognito tabs, `chrome://`/`brave://` pages, `my-learning-hub-steel.vercel.app` (tracked natively), `accounts.google.com`, `mail.google.com`, password managers, and banking/UPI domains.
- **No chat/code scraping:** On WhatsApp Web/ChatGPT/Gemini/LeetCode, only tab/problem metadata is read — never message previews, contacts, prompt text, or source code.
- **Idle protection:** Automatically pauses study-time accumulation after 2 minutes of inactivity unless a lecture/video/audio tab is actively playing.
