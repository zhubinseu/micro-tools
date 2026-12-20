export const preference = 'bayaba.language';
export type Preference = 'auto' | 'zh-CN' | 'en';

// Also serialized into the static head. Keep these functions self-contained.
export function browserLanguage() {
  const languages = navigator.languages?.length ? navigator.languages : [navigator.language];
  for (const language of languages) {
    if (/^zh(?:-|$)/i.test(language)) return 'zh-CN';
    if (/^en(?:-|$)/i.test(language)) return 'en';
  }
  return 'en';
}

export function readPreference(key: string): Preference {
  try {
    const saved = localStorage.getItem(key);
    if (saved === 'zh-CN' || saved === 'en') return saved;
  } catch {
    // Private browsing may block storage.
  }
  return 'auto';
}

// Run before the body and analytics load. Never redirect a deep link or
// a visitor returning to the Chinese home page from inside this site.
export const entryScript = `(() => {
  if (location.pathname !== '/' || document.referrer.startsWith(location.origin + '/')) return;
  const choice = (${readPreference.toString()})(${JSON.stringify(preference)});
  const language = choice === 'auto' ? (${browserLanguage.toString()})() : choice;
  if (language === 'en') location.replace('/en/' + location.search + location.hash);
})();`;
