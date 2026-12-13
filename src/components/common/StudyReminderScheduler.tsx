import { useEffect, useRef } from 'react';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';
import { useLearning } from '../../context/LearningContext';
import { getLocalDateKey } from '../../utils/format';

const REMINDER_SENT_PREFIX = 'mlh_last_reminder_notified_';

function parseMinutesSinceMidnight(hhmm: string): number {
  const [hStr, mStr] = hhmm.split(':');
  const h = Number(hStr);
  const m = Number(mStr);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return 20 * 60;
  return h * 60 + m;
}

export function StudyReminderScheduler() {
  const { authMode, user } = useAuth();
  const { data } = useLearning();
  const { language, t } = useLanguage();

  const reminderConfig = data.settings.studyReminder;
  const activityLogRef = useRef(data.activityLog);
  activityLogRef.current = data.activityLog;

  useEffect(() => {
    if (authMode === 'unauthenticated') return;
    if (!reminderConfig?.enabled) return;
    if (typeof window === 'undefined' || !('Notification' in window)) return;

    const scopeKey = user?.sub ?? 'guest';
    const targetMinutes = parseMinutesSinceMidnight(reminderConfig.time || '20:00');

    const checkAndNotify = () => {
      if (Notification.permission !== 'granted') return;

      const now = new Date();
      const nowMinutes = now.getHours() * 60 + now.getMinutes();
      if (nowMinutes < targetMinutes) return;

      const todayKey = getLocalDateKey(now);
      try {
        if (window.localStorage.getItem(`${REMINDER_SENT_PREFIX}${scopeKey}`) === todayKey) {
          return;
        }
      } catch {
        // Ignore localStorage read errors
      }

      const todayEntry = activityLogRef.current[todayKey];
      const hasActivityToday =
        Boolean(todayEntry) &&
        ((todayEntry.opened ?? 0) > 0 ||
          (todayEntry.completed ?? 0) > 0 ||
          (todayEntry.studyMinutes ?? 0) > 0);

      if (hasActivityToday) return;

      const body =
        language === 'hi'
          ? 'अपनी पढ़ाई की स्ट्रीक न टूटने दें! आज कम से कम 1 पाठ पूरा करें।'
          : language === 'hinglish'
            ? 'Apni study streak na tootne dein! Aaj kam se kam 1 lesson complete karein.'
            : "Don't break your study streak! Complete at least 1 lesson today.";

      try {
        new Notification(t.common.appName, {
          body,
          icon: '/favicon.svg',
        });
        window.localStorage.setItem(`${REMINDER_SENT_PREFIX}${scopeKey}`, todayKey);
      } catch {
        // Ignore browser notification errors
      }
    };

    checkAndNotify();
    const timer = window.setInterval(checkAndNotify, 30_000);
    document.addEventListener('visibilitychange', checkAndNotify);

    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', checkAndNotify);
    };
  }, [authMode, user?.sub, reminderConfig?.enabled, reminderConfig?.time, language, t.common.appName]);

  return null;
}
