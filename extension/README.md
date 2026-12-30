# My Learning Hub — YouTube.com Monitor Companion (MV3)

Lightweight zero-build Chrome/Brave extension that streams **100% of direct `youtube.com` watch activity** (lectures, research, songs/entertainment, and YouTube Shorts) to your private **My Learning Hub** Study Monitor (`/u/:handle`).

## Quick Setup (4 Steps)

1. Open **`/monitor`** inside [My Learning Hub](https://my-learning-hub-steel.vercel.app/monitor), scroll to **YouTube.com Companion Extension**, and click **Generate Sync Token** (copy it immediately — shown only once).
2. In Chrome or Brave, open `chrome://extensions` (or `brave://extensions`) and toggle **Developer mode** ON (top right).
3. Click **Load unpacked** and select this `extension/` folder.
4. Click the extension icon in your toolbar, paste the `mlh_ext_...` Sync Token, and click **Connect & Verify**.

## Privacy & Accountability Design

- **Zero Filtering / Honest Tracking:** Tracks videos, music, vlogs, gaming, and YouTube Shorts with no hiding toggles.
- **Smart Source Separation:** Server classifies each video using YouTube Data API v3 categories + caching (`video_classification_cache`). Only educational/research videos count toward official Study Hours and the Study Consistency Heatmap; songs, entertainment, and Shorts stay separated in the **YouTube.com** tab.
- **Instant Revoke:** Revoke or regenerate your token anytime from `/monitor`.
