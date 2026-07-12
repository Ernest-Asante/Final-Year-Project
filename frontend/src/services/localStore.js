import AsyncStorage from '@react-native-async-storage/async-storage';

export const STORAGE_KEYS = {
  legacyProfile: 'trustlens:v3:profile',
  session: 'trustlens:v3:session',
};

export async function loadDeviceState() {
  const [[, sessionValue], [, legacyProfileValue]] = await AsyncStorage.multiGet([
    STORAGE_KEYS.session,
    STORAGE_KEYS.legacyProfile,
  ]);

  const session = parseJson(sessionValue);
  const legacyProfile = parseJson(legacyProfileValue);

  return {
    legacyProfile,
    session: session?.active ? session : null,
  };
}

export async function saveSession(session) {
  if (!session) {
    await AsyncStorage.multiRemove([STORAGE_KEYS.legacyProfile, STORAGE_KEYS.session]);
    return;
  }

  await AsyncStorage.setItem(STORAGE_KEYS.session, JSON.stringify(session));
  await AsyncStorage.removeItem(STORAGE_KEYS.legacyProfile);
}

export async function clearSession() {
  await AsyncStorage.multiRemove([STORAGE_KEYS.legacyProfile, STORAGE_KEYS.session]);
}

function parseJson(value) {
  if (!value) {
    return null;
  }

  try {
    return JSON.parse(value);
  } catch {
    return null;
  }
}
