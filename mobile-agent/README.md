# My Learning Hub — Android Mobile Companion APK

Ultra-lightweight native **Kotlin Android** companion app (`minSdk 26`, `targetSdk 35`, zero third-party bloat, ~1–2 MB APK) that syncs live mobile presence, foreground app screen time, call states (Cellular / WhatsApp Voice & Video / Google Meet / Telegram), and Chrome/Brave Incognito alerts to `/api/monitor?action=mobile-heartbeat`.

Uses your **exact same `mlh_ext_...` sync token** as Chrome, Brave, and Ubuntu Desktop Agent — zero re-pairing required.

## Privacy Guarantees

- **Zero** screenshots, **zero** call audio, **zero** keystrokes, **zero** passwords, **zero** SMS/OTP, and **zero** chat message bodies.
- For calls, inspects strictly `CATEGORY_CALL` / ongoing call keywords (`voice call`, `video call`, `incoming`, `ringing`) and immediately discards caller names/numbers.
- For Incognito, inspects strictly the persistent Chrome/Brave `"Incognito"` notification boolean flag.
- Sensitive banking, UPI (`PhonePe`, `Paytm`, `GPay`, `SBI`, `HDFC`, `ICICI`, `Axis`), and password manager packages are automatically scrubbed server-side.

## Download the APK (Zero Local SDK Needed)

1. Push to `main` (or trigger manually via **Actions → Build Mobile Companion APK → Run workflow**).
2. Open the latest successful run under **GitHub Actions**.
3. Download the **`mlh-mobile-monitor-apk`** artifact and transfer `app-debug.apk` (`mlh-mobile-monitor.apk`) to your phone.

## Installing on Android 14 / 15 (Motorola Moto G64 5G)

1. Open the downloaded `.apk` and allow **Install unknown apps** for your browser / Files app when prompted.
2. Open **MLH Monitor**, leave Server URL as `https://my-learning-hub-steel.vercel.app`, paste your **`mlh_ext_...`** token from `/monitor`, and tap **Save & Verify Token**.
3. Grant the permissions from the checklist cards:
   - **1. Usage Access (Required):** Enable **MLH Monitor** so foreground app & daily screen time work accurately.
   - **2. Notification Access (Recommended):** Enable **MLH Call & Incognito Status** to detect Phone / WhatsApp Voice & Video calls, Chrome/Brave Incognito alert, and active media titles. *(If Android 14/15 says "Restricted setting", open **Settings → Apps → MLH Monitor → ⋮ (top right) → Allow restricted settings**, then come back and toggle it ON!)*
   - **3. Battery Optimization Exemption (Recommended):** Prevents Android / Motorola battery saver from killing background sync.
   - **4. Phone State (Optional):** Improves cellular `RINGING` / `OFFHOOK` call detection without accessing contacts or phone numbers.
   - **5. Domain & Shorts Reader (Optional, OFF by default):** Enable only if you want bare domain readout inside Chrome/Brave and YouTube Shorts feed detection. *(Requires "Allow restricted settings" once on Android 14/15.)*
4. Tap **Start Monitoring**. Your phone will now appear simultaneously alongside your laptop on `/u/:handle` via Supabase Realtime Broadcast (~150–400ms)!
