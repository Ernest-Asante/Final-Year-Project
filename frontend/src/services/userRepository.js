import { doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore';
import { db, isFirebaseConfigured } from '../config/firebaseConfig';
import { normalizePhoneDigits } from './reportUtils';

const USERS_COLLECTION = 'users';

function getUserDocId(phone) {
  return normalizePhoneDigits(phone) || `${phone || ''}`.trim().toLowerCase();
}

function normalizeStoredProfile(profile, docId) {
  if (!profile) {
    return null;
  }

  return {
    ...profile,
    firestoreDocId: docId || profile.firestoreDocId || '',
  };
}

export async function getUserProfileByPhone(phone) {
  if (!isFirebaseConfigured()) {
    return null;
  }

  const docId = getUserDocId(phone);

  if (!docId) {
    return null;
  }

  const snapshot = await getDoc(doc(db, USERS_COLLECTION, docId));

  if (!snapshot.exists()) {
    return null;
  }

  return normalizeStoredProfile(
    {
      id: snapshot.id,
      ...snapshot.data(),
    },
    snapshot.id
  );
}

export async function saveUserProfile(profile) {
  if (!isFirebaseConfigured()) {
    return normalizeStoredProfile(profile);
  }

  const docId = getUserDocId(profile?.normalizedPhone || profile?.phoneNumber || profile?.phone);

  if (!docId) {
    return normalizeStoredProfile(profile);
  }

  const payload = {
    ...profile,
    firestoreDocId: docId,
    updatedAt: serverTimestamp(),
    updatedAtIso: new Date().toISOString(),
  };

  if (!profile?.createdAtIso) {
    payload.createdAt = serverTimestamp();
    payload.createdAtIso = payload.updatedAtIso;
  }

  await setDoc(doc(db, USERS_COLLECTION, docId), payload, { merge: true });

  return normalizeStoredProfile(payload, docId);
}
