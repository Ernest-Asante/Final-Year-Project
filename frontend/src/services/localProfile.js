import AsyncStorage from '@react-native-async-storage/async-storage';

export const STORAGE_KEYS = {
  onboardingSeen: 'trustlens:onboarding-seen',
  savedProfile: 'trustlens:saved-profile',
  activeSession: 'trustlens:active-session',
};

export async function loadLocalProfileState() {
  const storedValues = await AsyncStorage.multiGet([
    STORAGE_KEYS.onboardingSeen,
    STORAGE_KEYS.savedProfile,
    STORAGE_KEYS.activeSession,
  ]);

  const onboardingValue = getStoredValue(storedValues, STORAGE_KEYS.onboardingSeen);
  const savedProfileValue = getStoredValue(storedValues, STORAGE_KEYS.savedProfile);
  const activeSessionValue = getStoredValue(storedValues, STORAGE_KEYS.activeSession);
  const savedProfile = savedProfileValue ? JSON.parse(savedProfileValue) : null;
  const isSessionActive = activeSessionValue === 'true';

  return {
    onboardingSeen: onboardingValue === 'true' || Boolean(savedProfile),
    savedProfile,
    activeProfile: savedProfile && isSessionActive ? savedProfile : null,
  };
}

export async function markOnboardingSeen() {
  await AsyncStorage.setItem(STORAGE_KEYS.onboardingSeen, 'true');
}

export async function saveDeviceProfile(profile) {
  await AsyncStorage.multiSet([
    [STORAGE_KEYS.onboardingSeen, 'true'],
    [STORAGE_KEYS.savedProfile, JSON.stringify(profile)],
    [STORAGE_KEYS.activeSession, 'true'],
  ]);
}

export async function restoreSavedSession() {
  await AsyncStorage.multiSet([
    [STORAGE_KEYS.onboardingSeen, 'true'],
    [STORAGE_KEYS.activeSession, 'true'],
  ]);
}

export async function logoutFromDeviceSession() {
  await AsyncStorage.setItem(STORAGE_KEYS.activeSession, 'false');
}

function getStoredValue(entries, key) {
  return entries.find(([entryKey]) => entryKey === key)?.[1] ?? null;
}
