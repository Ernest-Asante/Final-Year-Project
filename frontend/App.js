import React, { useEffect, useRef, useState } from 'react';
import { Alert } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { AuthFlow, MainApp, SplashScreen, ToastHost } from './src/screens/appScreens';
import { clearSession, loadDeviceState, saveSession } from './src/services/localStore';
import { getUserProfileByPhone, saveUserProfile } from './src/services/userRepository';
import { normalizePhoneDigits } from './src/services/reportUtils';
import { sortReports, subscribeToReports } from './src/services/reportRepository';

export default function App() {
  const [booting, setBooting] = useState(true);
  const [profile, setProfile] = useState(null);
  const [session, setSession] = useState(null);
  const [reports, setReports] = useState([]);
  const [toast, setToast] = useState(null);
  const toastTimerRef = useRef(null);
  const localReadyRef = useRef(false);
  const reportsReadyRef = useRef(false);

  useEffect(
    () => () => {
      if (toastTimerRef.current) {
        clearTimeout(toastTimerRef.current);
      }
    },
    []
  );

  const showToast = (message, tone = 'info') => {
    const trimmedMessage = `${message || ''}`.trim();

    if (!trimmedMessage) {
      return;
    }

    if (toastTimerRef.current) {
      clearTimeout(toastTimerRef.current);
    }

    setToast({
      id: `${Date.now()}-${Math.random().toString(16).slice(2, 8)}`,
      message: trimmedMessage,
      tone,
    });

    toastTimerRef.current = setTimeout(() => {
      setToast(null);
      toastTimerRef.current = null;
    }, 2800);
  };

  useEffect(() => {
    let mounted = true;

    const hydrate = async () => {
      const state = await loadDeviceState();

      if (!mounted) {
        return;
      }

      const nextSession = state.session || null;
      let nextProfile = null;

      if (nextSession?.active && nextSession.authPhone) {
        try {
          nextProfile = await getUserProfileByPhone(nextSession.authPhone);
        } catch {
          nextProfile = state.legacyProfile || null;
        }
      } else {
        nextProfile = state.legacyProfile || null;
      }

      if (nextSession?.active && !nextProfile) {
        try {
          await clearSession();
        } catch {
          // Ignore session cleanup failures and fall back to the auth screen.
        }
      }

      setProfile(nextProfile);
      setSession(nextSession?.active && nextProfile ? nextSession : null);
      localReadyRef.current = true;

      if (reportsReadyRef.current) {
        setBooting(false);
      }
    };

    hydrate();

    return () => {
      mounted = false;
    };
  }, []);

  useEffect(() => {
    const unsubscribe = subscribeToReports(
      (nextReports) => {
        setReports(sortReports(nextReports));
        reportsReadyRef.current = true;

        if (localReadyRef.current) {
          setBooting(false);
        }
      },
      () => {
        setReports([]);
        reportsReadyRef.current = true;

        if (localReadyRef.current) {
          setBooting(false);
        }

        showToast('Community data could not be loaded.', 'warning');
      }
    );

    return unsubscribe;
  }, []);

  const handleAuthenticate = async ({ authMode = 'signin', profile: nextProfile, phone }) => {
    const now = new Date().toISOString();
    const savedProfile = {
      ...nextProfile,
      authMode,
      authProvider: 'phone-otp',
      createdAtIso: nextProfile.createdAtIso || now,
      lastSignedInAtIso: now,
      lastVerifiedAtIso: now,
    };
    const nextSession = {
      active: true,
      token: createSessionToken(),
      signedInAtIso: now,
      authUid: nextProfile?.authUid || normalizePhoneDigits(phone || nextProfile?.phoneNumber || ''),
      authPhone: nextProfile?.normalizedPhone || phone || nextProfile?.phoneNumber || '',
    };

    setProfile(savedProfile);
    setSession(nextSession);

    let firestoreSaveFailed = false;
    let sessionSaveFailed = false;

    try {
      await saveUserProfile(savedProfile);
    } catch (firestoreError) {
      firestoreSaveFailed = true;
      console.error('[App.handleAuthenticate] Firestore profile save failed', {
        authMode,
        phone,
        error: firestoreError,
      });
    }

    try {
      await saveSession(nextSession);
    } catch (sessionError) {
      sessionSaveFailed = true;
      console.error('[App.handleAuthenticate] Session save failed', {
        authMode,
        phone,
        error: sessionError,
      });
      Alert.alert(
        'Session save failed',
        'Your Firestore profile was saved, but this device could not remember the session.'
      );
    }

    showToast(
      firestoreSaveFailed
        ? 'Signed in, but Firestore could not be updated.'
        : sessionSaveFailed
          ? 'Signed in, but the device session could not be saved.'
          : authMode === 'signup'
            ? 'Account created successfully.'
            : 'Signed in successfully.',
      firestoreSaveFailed || sessionSaveFailed ? 'warning' : 'success'
    );
  };

  const handleLogout = async () => {
    try {
      await clearSession();
      setSession(null);
      setProfile(null);
      showToast('Signed out from this device.', 'info');
    } catch {
      Alert.alert('Sign out failed', 'Could not clear the saved session. Please try again.');
    }
  };

  const isAuthenticated = Boolean(session?.active && profile);

  if (booting) {
    return (
      <SafeAreaProvider>
        <StatusBar style="light" />
        <SplashScreen />
      </SafeAreaProvider>
    );
  }

  return (
    <SafeAreaProvider>
      <ToastHost toast={toast} />
      {isAuthenticated && profile ? (
        <>
          <StatusBar style="light" />
          <MainApp
            onLogout={handleLogout}
            profile={profile}
            reports={reports}
            session={session}
            showToast={showToast}
          />
        </>
      ) : (
        <>
          <StatusBar style="dark" />
          <AuthFlow onAuthenticate={handleAuthenticate} profile={profile} showToast={showToast} />
        </>
      )}
    </SafeAreaProvider>
  );
}

function createSessionToken() {
  return `session-${Date.now()}-${Math.random().toString(16).slice(2, 10)}`;
}
