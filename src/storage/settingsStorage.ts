export interface UserSettings {
  defaultSpeed: 1 | 2 | 4;
  rngAssistanceByDefault: boolean;
  reducedMotion: boolean;
}

const STORAGE_KEY = 'vica_dispatch_settings_v1';

export const DEFAULT_USER_SETTINGS: UserSettings = {
  defaultSpeed: 1,
  rngAssistanceByDefault: true,
  reducedMotion: false,
};

export function loadUserSettings(): UserSettings {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_USER_SETTINGS };
    const parsed = JSON.parse(raw) as Partial<UserSettings>;
    const speed =
      parsed.defaultSpeed === 1 || parsed.defaultSpeed === 2 || parsed.defaultSpeed === 4
        ? parsed.defaultSpeed
        : DEFAULT_USER_SETTINGS.defaultSpeed;
    return {
      defaultSpeed: speed,
      rngAssistanceByDefault:
        typeof parsed.rngAssistanceByDefault === 'boolean'
          ? parsed.rngAssistanceByDefault
          : DEFAULT_USER_SETTINGS.rngAssistanceByDefault,
      reducedMotion:
        typeof parsed.reducedMotion === 'boolean'
          ? parsed.reducedMotion
          : DEFAULT_USER_SETTINGS.reducedMotion,
    };
  } catch {
    return { ...DEFAULT_USER_SETTINGS };
  }
}

export function saveUserSettings(settings: UserSettings): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // Ignorar falha silenciosamente se localStorage estiver bloqueado
  }
}
