export type Lang = 'en' | 'ro';
export type LangSetting = 'auto' | Lang;

export function resolveLang(setting: LangSetting): Lang {
  if (setting !== 'auto') return setting;
  const langs = navigator.languages?.length ? navigator.languages : [navigator.language];
  return langs.some((l) => l?.toLowerCase().startsWith('ro')) ? 'ro' : 'en';
}
