import { createContext, useCallback, useContext, useEffect, useMemo, type ReactNode } from 'react';
import {
  formatTranslation,
  TRANSLATIONS,
  type TranslationDict,
} from '../i18n/translations';
import type { AppLanguage } from '../types';
import { useLearning } from './LearningContext';

interface LanguageContextValue {
  language: AppLanguage;
  setLanguage: (lang: AppLanguage) => void;
  t: TranslationDict;
  tf: (template: string, params: Record<string, string | number>) => string;
}

const LanguageContext = createContext<LanguageContextValue | null>(null);

export function LanguageProvider({ children }: { children: ReactNode }) {
  const { data, updateSettings } = useLearning();
  const language: AppLanguage =
    data.settings.language === 'hi' || data.settings.language === 'hinglish'
      ? data.settings.language
      : 'en';

  useEffect(() => {
    document.documentElement.lang = language === 'hi' ? 'hi' : 'en';
  }, [language]);

  const setLanguage = useCallback(
    (nextLang: AppLanguage) => {
      updateSettings({ language: nextLang });
    },
    [updateSettings]
  );

  const value = useMemo<LanguageContextValue>(
    () => ({
      language,
      setLanguage,
      t: TRANSLATIONS[language],
      tf: formatTranslation,
    }),
    [language, setLanguage]
  );

  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
}

export function useLanguage(): LanguageContextValue {
  const ctx = useContext(LanguageContext);
  if (!ctx) {
    throw new Error('useLanguage must be used within a LanguageProvider');
  }
  return ctx;
}
