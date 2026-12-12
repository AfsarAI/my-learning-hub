# My Learning Hub

A personal, distraction-free YouTube learning dashboard built with React, TypeScript, Vite, Tailwind CSS, and browser LocalStorage. Designed to replace noisy YouTube feeds, Shorts, and algorithmic recommendations with a clean curriculum workspace.

## Features

- **Custom Learning Categories**: Organize playlists, videos, and channels into customizable, color-accented categories (`Java & DSA`, `Python & Backend`, `DBMS & SQL`, `AI & Machine Learning`, `Web Development`, `CS Fundamentals`, or your own).
- **True Playlist Player**: Two-column distraction-free player with sticky Playlist Queue Panel, topic filter, exact video durations, completion checkboxes, progress tracking, and automatic **Continue Learning** resume.
- **Two-Mode Search**: Search your local library instantly (`Ctrl/Cmd + K`) or search YouTube in-app via YouTube Data API v3 (`All`, `Videos`, `Playlists`, `Channels`) with LocalStorage caching and one-click **Play Now** or **Save to Category**.
- **Progress Overview**: Category completion bars and a 7-day study activity chart powered by Recharts.
- **100% Frontend-Only**: No backend, no database, no auth. Data persists in `localStorage` with JSON Export & Import backup.
- **Obsidian Dark & Alabaster Light Themes**: Built for desktop focus and responsive across tablet and mobile.

## Local Development

```bash
npm install
npm run dev
```

### Optional YouTube Data API v3 Key

1. Copy `.env.example` to `.env.local` and set `VITE_YOUTUBE_API_KEY`, **or**
2. Open **Settings → YouTube Data API v3 Configuration** inside the app to store the key in `localStorage`.

> Note: Frontend API keys are visible in browser requests. Restrict your key using HTTP referrer rules in Google Cloud Console.

## Build & Deploy (Vercel)

```bash
npm run build
```

Includes `vercel.json` with SPA routing rewrites so React Router paths resolve cleanly on refresh.
