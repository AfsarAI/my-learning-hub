# My Learning Hub — Study & Browser Monitor Extension (MV3 v2.0)

Lightweight, zero-build Chrome/Brave extension that automatically tracks study and accountability activity across **YouTube.com, IITM BS Portal (including embedded lecture iframes!), LeetCode, GitHub, ChatGPT, Gemini, Docs/Research, and distraction sites** — even when My Learning Hub is closed.

## Upgrading from v1.0 → v2.0

1. Open `brave://extensions` or `chrome://extensions`.
2. Click the **Reload (↻)** button on **My Learning Hub — Study & Browser Monitor**.
3. Your existing `mlh_ext_...` Sync Token stays connected — zero re-pairing required!

## First-Time Setup

1. Open `https://my-learning-hub-steel.vercel.app/monitor`, scroll to **Browser & YouTube Companion Extension (v2.0)**, and click **Generate Sync Token**.
2. Open `chrome://extensions` or `brave://extensions` and enable **Developer mode**.
3. Click **Load unpacked** and select this `extension/` folder.
4. Click the extension icon, paste your `mlh_ext_...` token, and click **Connect & Verify**.

## Privacy & Idle Protection

- **Skips automatically:** Incognito tabs, `chrome://`/`brave://` pages, `my-learning-hub-steel.vercel.app` (tracked natively), `accounts.google.com`, `mail.google.com`, password managers, and banking/UPI domains.
- **No chat/code scraping:** On ChatGPT/Gemini/LeetCode, only tab/problem metadata (title + difficulty pill) is read — never prompt text, messages, or source code.
- **Idle protection:** Automatically pauses study-time accumulation after 2 minutes of inactivity unless a lecture/video is actively playing.
