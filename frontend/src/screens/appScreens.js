import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  Linking,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  useWindowDimensions,
} from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import CountryPicker from 'react-native-country-picker-modal';
import { NavigationContainer, DefaultTheme } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { StatusBar } from 'expo-status-bar';
import { Feather, Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { onboardingSlides, quickActions } from '../data/appSeed';
import {
  AI_NOT_READY_MESSAGE,
  getPhoneAuthErrorMessage,
  sendPhoneOtp,
  verifyPhoneOtp,
} from '../services/phoneAuthApi';
import { getUserProfileByPhone, saveUserProfile } from '../services/userRepository';
import {
  analyzeReportDraft,
  findMatchingReports,
  getReportTypeLabel,
  riskPalette,
  searchReports,
  sortReports,
} from '../services/localAi';
import {
  buildHotspotCards,
  createReport,
  getSubjectSummary,
} from '../services/reportRepository';
import {
  getCountryName,
  getFlagEmoji,
  getRelativeTimeLabel,
  normalizePhoneDigits,
  normalizeStarRating,
  formatAverageRating,
} from '../services/reportUtils';

const Stack = createNativeStackNavigator();

const colors = {
  navy: '#0F172A',
  navySoft: '#1E293B',
  page: '#F3F4F6',
  surface: '#FFFFFF',
  surfaceSoft: '#F8FAFC',
  border: '#D1D5DB',
  text: '#0F172A',
  muted: '#64748B',
  primary: '#16A34A',
  primarySoft: '#DCFCE7',
  warning: '#F59E0B',
  warningSoft: '#FEF3C7',
  danger: '#EF4444',
  dangerSoft: '#FEE2E2',
  white: '#FFFFFF',
};

const navigationTheme = {
  ...DefaultTheme,
  colors: {
    ...DefaultTheme.colors,
    background: colors.page,
    card: colors.surface,
    text: colors.text,
    primary: colors.primary,
    border: colors.border,
    notification: colors.danger,
  },
};

const defaultCountry = {
  cca2: 'US',
  name: 'United States',
  callingCode: '1',
};

const toastVariants = {
  success: {
    backgroundColor: '#DCFCE7',
    borderColor: '#86EFAC',
    icon: 'checkmark-circle',
    iconColor: '#166534',
  },
  info: {
    backgroundColor: '#E0F2FE',
    borderColor: '#7DD3FC',
    icon: 'information-circle',
    iconColor: '#075985',
  },
  warning: {
    backgroundColor: '#FEF3C7',
    borderColor: '#FCD34D',
    icon: 'alert-circle',
    iconColor: '#92400E',
  },
  error: {
    backgroundColor: '#FEE2E2',
    borderColor: '#FCA5A5',
    icon: 'close-circle',
    iconColor: '#991B1B',
  },
};



function SplashScreen() {
  return (
    <View style={styles.splashRoot}>
      <LinearGradient colors={[colors.navy, colors.navySoft]} style={styles.splashGradient}>
        <View style={styles.splashBadge}>
          <Ionicons name="shield-checkmark" size={32} color={colors.white} />
        </View>
        <Text style={styles.splashTitle}>TrustLens</Text>
        <Text style={styles.splashSubtitle}>
          Firestore-backed checks, saved sessions, and community reports in one place.
        </Text>
        <ActivityIndicator color={colors.white} />
      </LinearGradient>
    </View>
  );
}

function ToastHost({ toast }) {
  const insets = useSafeAreaInsets();

  if (!toast) {
    return null;
  }

  const variant = toastVariants[toast.tone] || toastVariants.info;

  return (
    <View pointerEvents="none" style={[styles.toastHost, { top: insets.top + 12 }]}>
      <View
        style={[
          styles.toastCard,
          {
            backgroundColor: variant.backgroundColor,
            borderColor: variant.borderColor,
          },
        ]}
      >
        <View style={styles.toastIcon}>
          <Ionicons name={variant.icon} size={16} color={variant.iconColor} />
        </View>
        <Text style={styles.toastText}>{toast.message}</Text>
      </View>
    </View>
  );
}

function AuthFlow({ onAuthenticate, profile, showToast }) {
  const [mode, setMode] = useState('onboarding');
  const [registerDraft, setRegisterDraft] = useState(() => createRegistrationDraft(profile));
  const [signInDraft, setSignInDraft] = useState(() => createSignInDraft(profile));
  const [pendingAuth, setPendingAuth] = useState(null);
  const [otpInput, setOtpInput] = useState('');
  const [error, setError] = useState('');
  const [authBusy, setAuthBusy] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [resendBusy, setResendBusy] = useState(false);
  const [otpModalVisible, setOtpModalVisible] = useState(false);

  useEffect(() => {
    setRegisterDraft(createRegistrationDraft(profile));
    setSignInDraft(createSignInDraft(profile));
    setError('');
  }, [profile]);

  const changeMode = (nextMode) => {
    setMode(nextMode);
    setError('');
    setOtpInput('');
    setPendingAuth(null);
    setOtpModalVisible(false);

    if (nextMode === 'signin') {
      setSignInDraft((current) => ({
        ...current,
        phoneNumber: current.phoneNumber || profile?.phoneNumber || '',
        country: current.country || profile?.country || defaultCountry,
      }));
      return;
    }

    if (nextMode === 'signup') {
      setRegisterDraft((current) => ({
        ...current,
        fullName: current.fullName || profile?.fullName || '',
        phoneNumber: current.phoneNumber || profile?.phoneNumber || '',
        country: current.country || profile?.country || defaultCountry,
      }));
    }
  };

  const beginPhoneAuth = async ({ authMode, draft }) => {
    const country = normalizeCountrySelection(draft.country);
    const phoneDigits = normalizePhoneDigits(draft.phoneNumber);
    const fullName = `${draft.fullName || ''}`.trim();
    const phone = composeDialedPhoneNumber(country, phoneDigits);

    if (authMode === 'signup' && !fullName) {
      setError('Enter your full name.');
      return;
    }

    if (!phoneDigits) {
      setError('Enter your phone number.');
      return;
    }

    if (!country?.cca2) {
      setError('Choose your country.');
      return;
    }

    if (authMode === 'signup') {
      try {
        const existingProfile = await getUserProfileByPhone(phone);

        if (existingProfile) {
          console.warn('[AuthFlow] Signup blocked for existing phone number', {
            phone,
            existingProfileId: existingProfile.id || existingProfile.firestoreDocId || '',
          });
          setError('This phone number is already registered. Please sign in instead.');
          showToast?.('This phone number is already registered. Please sign in instead.', 'warning');
          return;
        }
      } catch (lookupError) {
        console.error('[AuthFlow] Could not verify whether the phone already exists', lookupError);
        setError('Could not verify whether this phone number is already registered.');
        return;
      }
    }

    setAuthBusy(true);
    setError('');

    try {
      await sendPhoneOtp({ phone });

      setPendingAuth({
        authMode,
        phone,
        retrievalHint: '*928*01#',
        draft: {
          fullName: fullName || profile?.fullName || '',
          phoneNumber: phoneDigits,
          country,
        },
      });
      setOtpInput('');
      setOtpModalVisible(true);
      showToast?.('Verification code sent to your phone.', 'success');
    } catch (authError) {
      console.error('[AuthFlow] OTP send failed', {
        authMode,
        phone,
        error: authError,
      });
      setError(getPhoneAuthErrorMessage(authError, 'Could not send the verification code.'));
    } finally {
      setAuthBusy(false);
    }
  };

  const handleRegister = async () => {
    await beginPhoneAuth({
      authMode: 'signup',
      draft: registerDraft,
    });
  };

  const handleSignIn = async () => {
    await beginPhoneAuth({
      authMode: 'signin',
      draft: signInDraft,
    });
  };

  const handleCloseOtp = () => {
    setOtpModalVisible(false);
    setPendingAuth(null);
    setOtpInput('');
    setError('');
  };

  const handleVerify = async () => {
    if (!pendingAuth) {
      setError('Request a verification code first.');
      return;
    }

    const code = otpInput.trim();

    if (!code) {
      setError('Enter the verification code.');
      return;
    }

    setVerifying(true);
    setError('');

    try {
      await verifyPhoneOtp({
        phone: pendingAuth.phone,
        otp: code,
      });

      const storedProfile = await getUserProfileByPhone(pendingAuth.phone);

      if (pendingAuth.authMode === 'signup' && storedProfile) {
        console.warn('[AuthFlow] Signup blocked at verification because the phone already exists', {
          phone: pendingAuth.phone,
          existingProfileId: storedProfile.id || storedProfile.firestoreDocId || '',
        });
        setError('This phone number is already registered. Please sign in instead.');
        showToast?.('This phone number is already registered. Please sign in instead.', 'warning');
        return;
      }

      const nextProfile = buildPhoneAuthProfile({
        draft: pendingAuth.draft,
        existingProfile: storedProfile || profile,
        authMode: pendingAuth.authMode,
        phone: pendingAuth.phone,
      });

      await onAuthenticate({
        authMode: pendingAuth.authMode,
        profile: nextProfile,
        phone: pendingAuth.phone,
      });

      setPendingAuth(null);
      setOtpInput('');
      setOtpModalVisible(false);
    } catch (authError) {
      console.error('[AuthFlow] OTP verification failed', {
        authMode: pendingAuth?.authMode,
        phone: pendingAuth?.phone,
        error: authError,
      });
      setError(getPhoneAuthErrorMessage(authError, 'Could not verify the code.'));
    } finally {
      setVerifying(false);
    }
  };

  const handleResend = async () => {
    if (!pendingAuth) {
      return;
    }

    setResendBusy(true);
    setError('');

    try {
      await sendPhoneOtp({
        phone: pendingAuth.phone,
      });

      setOtpInput('');
      setOtpModalVisible(true);
      showToast?.('A new verification code was sent.', 'info');
    } catch (authError) {
      console.error('[AuthFlow] OTP resend failed', {
        phone: pendingAuth?.phone,
        error: authError,
      });
      setError(getPhoneAuthErrorMessage(authError, 'Could not resend the verification code.'));
    } finally {
      setResendBusy(false);
    }
  };

  const handleDialHint = async () => {
    const code = pendingAuth?.retrievalHint || '*928*01#';
    const dialCode = `tel:${code.replace('#', '%23')}`;

    try {
      await Linking.openURL(dialCode);
    } catch {
      showToast?.(`Dial ${code} to retrieve the code.`, 'info');
    }
  };

  if (mode === 'onboarding') {
    return <OnboardingScreen onContinue={() => setMode('signin')} />;
  }

  return (
    <>
      <PhoneAuthEntryScreen
        authBusy={authBusy}
        error={error}
        mode={mode}
        onChangeRegisterDraft={setRegisterDraft}
        onChangeSignInDraft={setSignInDraft}
        onRegister={handleRegister}
        onSignIn={handleSignIn}
        onSwitchMode={changeMode}
        profile={profile}
        registerDraft={registerDraft}
        signInDraft={signInDraft}
      />

      <PhoneOtpScreen
        code={pendingAuth?.retrievalHint || '*928*01#'}
        draft={pendingAuth?.draft}
        error={error}
        onClose={handleCloseOtp}
        onChangeOtp={setOtpInput}
        onDialHint={handleDialHint}
        onResend={handleResend}
        onVerify={handleVerify}
        otpInput={otpInput}
        resending={resendBusy}
        verifying={verifying}
        visible={otpModalVisible && Boolean(pendingAuth)}
      />
    </>
  );
}

function OnboardingScreen({ onContinue }) {
  const [slideIndex, setSlideIndex] = useState(0);
  const isLastSlide = slideIndex === onboardingSlides.length - 1;
  const currentSlide = onboardingSlides[slideIndex];

  return (
    <View style={styles.authRoot}>
      <LinearGradient colors={[colors.navy, colors.navySoft, colors.page]} style={styles.authHero}>
        <SafeAreaView style={styles.safeFlex}>
          <View style={styles.authTopRow}>
            <View style={styles.brandPill}>
              <Ionicons name="shield-checkmark" size={16} color={colors.white} />
              <Text style={styles.brandPillText}>TRUSTLENS</Text>
            </View>
          </View>

          <View style={styles.onboardingCard}>
            <View style={styles.onboardingBadge}>
              <Text style={styles.onboardingBadgeText}>{String(slideIndex + 1).padStart(2, '0')}</Text>
            </View>
            <Text style={styles.onboardingEyebrow}>{currentSlide.eyebrow}</Text>
            <Text style={styles.onboardingTitle}>{currentSlide.title}</Text>
            <Text style={styles.onboardingDescription}>{currentSlide.description}</Text>

            <View style={styles.dotRow}>
              {onboardingSlides.map((slide, index) => (
                <View
                  key={slide.id}
                  style={[styles.dot, index === slideIndex ? styles.dotActive : null]}
                />
              ))}
            </View>

            <View style={styles.buttonRow}>
              <PrimaryButton
                label={isLastSlide ? 'Start now' : 'Next'}
                onPress={() => {
                  if (isLastSlide) {
                    onContinue();
                    return;
                  }

                  setSlideIndex((value) => value + 1);
                }}
                iconRight="arrow-forward"
              />
              <SecondaryButton
                label="Skip"
                onPress={onContinue}
              />
            </View>
          </View>
        </SafeAreaView>
      </LinearGradient>
    </View>
  );
}

function MainApp({ onLogout, profile, reports, session, showToast }) {
  return (
    <NavigationContainer theme={navigationTheme}>
      <StatusBar style="light" backgroundColor={colors.navy} translucent={false} />
      <Stack.Navigator screenOptions={{ headerShown: false, animation: 'fade' }}>
        <Stack.Screen name="Dashboard">
          {(props) => (
            <DashboardScreen
              {...props}
              onLogout={onLogout}
              onOpenProfile={() => props.navigation.navigate('Profile')}
              profile={profile}
              reports={reports}
              session={session}
            />
          )}
        </Stack.Screen>
        <Stack.Screen name="Lookup">
          {(props) => <LookupScreen {...props} profile={profile} reports={reports} showToast={showToast} />}
        </Stack.Screen>
        <Stack.Screen name="CreateReport">
          {(props) => (
            <CreateReportScreen
              {...props}
              profile={profile}
              reports={reports}
              showToast={showToast}
            />
          )}
        </Stack.Screen>
        <Stack.Screen name="Detail">
          {(props) => <DetailScreen {...props} reports={reports} />}
        </Stack.Screen>
        <Stack.Screen name="Profile">
          {(props) => (
            <ProfileScreen
              {...props}
              onLogout={onLogout}
              profile={profile}
              reports={reports}
              session={session}
            />
          )}
        </Stack.Screen>
      </Stack.Navigator>
    </NavigationContainer>
  );
}

function DashboardScreen({ navigation, onLogout, onOpenProfile, profile, reports, session }) {
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const isWide = width >= 900;
  const [searchTerm, setSearchTerm] = useState('');
  const [signingOut, setSigningOut] = useState(false);
  const isMountedRef = useRef(true);

  useEffect(
    () => () => {
      isMountedRef.current = false;
    },
    []
  );

  const sortedReports = useMemo(() => sortReports(reports), [reports]);
  const visibleReports = useMemo(
    () => searchReports(sortedReports, searchTerm).slice(0, 8),
    [searchTerm, sortedReports]
  );
  const recentReports = useMemo(() => sortedReports.slice(0, 4), [sortedReports]);
  const featuredSubjects = useMemo(() => buildHotspotCards(sortedReports).slice(0, 6), [sortedReports]);

  const openQuickAction = (action) => {
    if (action.route === 'Lookup') {
      const payload = action.payload || {};

      navigation.navigate('Lookup', {
        initialType: payload.reportType,
        initialValue: payload.reportType === 'sms' ? '' : payload.value,
        initialSenderId: payload.senderId,
        initialMessage: payload.message,
      });
      return;
    }

    navigation.navigate(action.route);
  };

  return (
    <SafeAreaView style={styles.screenShell}>
      <View style={[styles.dashboardAppBar, { paddingTop: insets.top + 12 }]}>
        <View style={styles.brandRow}>
          <Ionicons name="shield-checkmark" size={18} color={colors.white} />
          <Text style={styles.brandText}>TrustLens</Text>
        </View>
        <View style={styles.heroActions}>
          <SecondaryButton label="Profile" compact onPress={onOpenProfile} light />
          <SecondaryButton
            label="Sign out"
            compact
            light
            loading={signingOut}
            disabled={signingOut}
            onPress={() => {
              Alert.alert('Sign out', 'Do you want to sign out from this device?', [
                { text: 'Cancel', style: 'cancel' },
                {
                  text: 'Sign out',
                  style: 'destructive',
                  onPress: async () => {
                    setSigningOut(true);

                    try {
                      await onLogout();
                    } finally {
                      if (isMountedRef.current) {
                        setSigningOut(false);
                      }
                    }
                  },
                },
              ]);
            }}
          />
        </View>
      </View>
      <ScrollView
        contentContainerStyle={[
          styles.screenContent,
          styles.dashboardScrollContent,
          isWide ? styles.screenContentWide : null,
        ]}
        showsVerticalScrollIndicator={false}
      >
        <View style={[styles.maxWidth, isWide ? styles.twoColumnShell : null]}>
          <LinearGradient colors={[colors.navy, colors.navySoft]} style={styles.heroCard}>
            <View style={styles.heroTopRow}>
              <View style={styles.brandRow}>
                <Ionicons name="shield-checkmark" size={18} color={colors.white} />
                <Text style={styles.brandText}>TrustLens</Text>
              </View>
              <View style={styles.heroActions}>
                <SecondaryButton label="Profile" compact onPress={onOpenProfile} light />
                <SecondaryButton
                  label="Sign out"
                  compact
                  light
                  loading={signingOut}
                  disabled={signingOut}
                  onPress={() => {
                    Alert.alert('Sign out', 'Do you want to sign out from this device?', [
                      { text: 'Cancel', style: 'cancel' },
                      {
                      text: 'Sign out',
                      style: 'destructive',
                      onPress: async () => {
                        setSigningOut(true);

                        try {
                          await onLogout();
                        } finally {
                          if (isMountedRef.current) {
                            setSigningOut(false);
                          }
                        }
                      },
                    },
                  ]);
                  }}
                />
              </View>
            </View>

            <View style={[styles.heroBody, isWide ? styles.heroBodyWide : null]}>
              <View style={styles.heroCopy}>
                <Text style={styles.heroEyebrow}>Live trust dashboard</Text>
                <Text style={styles.heroTitle}>Welcome back, {profile.fullName}.</Text>
                <Text style={styles.heroSubtitle}>
                  Your Firestore reports, quick checks, and session details are ready when you sign in.
                </Text>

                <View style={styles.heroFooterRow}>
                  <View style={styles.heroMetaCard}>
                    <Text style={styles.heroMetaLabel}>Phone</Text>
                    <Text style={styles.heroMetaValue}>
                      +{profile.country?.callingCode || ''} {profile.phoneNumber}
                    </Text>
                  </View>
                  <View style={styles.heroMetaCard}>
                    <Text style={styles.heroMetaLabel}>Session</Text>
                    <Text style={styles.heroMetaValue}>Active</Text>
                  </View>
                </View>
              </View>

              <View style={styles.heroProfileCard}>
                <View style={styles.heroProfileAvatar}>
                  <Text style={styles.heroProfileAvatarText}>
                    {getFlagEmoji(profile.country?.cca2 || 'US')}
                  </Text>
                </View>
                <Text style={styles.heroProfileName}>{profile.fullName}</Text>
                <Text style={styles.heroProfileCountry}>{profile.country?.name || 'Unknown country'}</Text>
                <Text style={styles.heroProfileSession}>
                  Logged in since {formatAbsoluteDate(session?.signedInAtIso)}
                </Text>
              </View>
            </View>
          </LinearGradient>

          <View style={[styles.actionGrid, isWide ? styles.actionGridWide : null]}>
            {quickActions.map((action) => (
              <ActionCard
                key={action.id}
                action={action}
                onPress={() => openQuickAction(action)}
              />
            ))}
          </View>

          <View style={[styles.sectionCard, isWide ? styles.columnSplitCard : null]}>
            <View style={styles.sectionHeader}>
              <View>
                <Text style={styles.sectionEyebrow}>Search</Text>
                <Text style={styles.sectionTitle}>Find a saved record</Text>
              </View>
            </View>

            <View style={styles.searchBox}>
              <Feather name="search" size={18} color={colors.muted} />
              <TextInput
                placeholder="Search by sender ID, number, handle, name, or note"
                placeholderTextColor={colors.muted}
                style={styles.searchInput}
                value={searchTerm}
                onChangeText={setSearchTerm}
              />
            </View>

            {searchTerm.trim() ? (
              <Text style={styles.helperText}>
                Showing {visibleReports.length} result{visibleReports.length === 1 ? '' : 's'} for "
                {searchTerm.trim()}"
              </Text>
            ) : (
              <View style={styles.shortcutRow}>
                {featuredSubjects.map((subject) => (
                  <Pressable
                    key={subject.subjectKey}
                    onPress={() =>
                      navigation.navigate('Lookup', {
                        initialType: subject.reportType,
                        initialValue:
                          subject.reportType === 'sms'
                            ? subject.linkedSmsSenderId || subject.subjectLabel
                            : subject.subjectLabel,
                        initialSenderId: subject.linkedSmsSenderId || subject.subjectLabel,
                        initialMessage: subject.latestReport?.message || '',
                      })
                    }
                    style={styles.shortcutChip}
                  >
                    <Text style={styles.shortcutChipText}>{subject.subjectLabel}</Text>
                  </Pressable>
                ))}
              </View>
            )}

            <View style={styles.listStack}>
              {(searchTerm.trim() ? visibleReports : recentReports).map((report) => (
                <ReportCard
                  key={report.id}
                  onPress={() => navigation.navigate('Detail', { reportId: report.id })}
                  report={report}
                />
              ))}
            </View>
          </View>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

function LookupScreen({ navigation, route, reports, profile, showToast }) {
  const { width } = useWindowDimensions();
  const isWide = width >= 900;
  const initialType = route.params?.initialType || 'sms';
  const initialValue = route.params?.initialValue || '';
  const initialSenderId = route.params?.initialSenderId || initialValue;
  const initialMessage = route.params?.initialMessage || '';
  const [type, setType] = useState(initialType);
  const [senderId, setSenderId] = useState(initialSenderId);
  const [message, setMessage] = useState(initialMessage);
  const [value, setValue] = useState(initialValue);
  const [submittedType, setSubmittedType] = useState(initialType);
  const [submittedSenderId, setSubmittedSenderId] = useState(initialSenderId);
  const [submittedMessage, setSubmittedMessage] = useState(initialMessage);
  const [submittedValue, setSubmittedValue] = useState(initialValue);
  const [hasSearched, setHasSearched] = useState(
    Boolean(initialType === 'sms' ? initialSenderId.trim() || initialMessage.trim() : initialValue.trim())
  );
  const [searching, setSearching] = useState(false);
  const searchTimerRef = useRef(null);

  useEffect(() => {
    cancelPendingSearch();

    const nextType = route.params?.initialType || 'sms';
    const nextValue = route.params?.initialValue || '';
    const nextSenderId = route.params?.initialSenderId || nextValue;
    const nextMessage = route.params?.initialMessage || '';

    setType(nextType);
    setSenderId(nextSenderId);
    setMessage(nextMessage);
    setValue(nextValue);
    setSubmittedType(nextType);
    setSubmittedSenderId(nextSenderId);
    setSubmittedMessage(nextMessage);
    setSubmittedValue(nextValue);
    setHasSearched(Boolean(nextType === 'sms' ? nextSenderId.trim() || nextMessage.trim() : nextValue.trim()));
  }, [
    route.params?.initialMessage,
    route.params?.initialSenderId,
    route.params?.initialType,
    route.params?.initialValue,
  ]);

  useEffect(
    () => () => {
      if (searchTimerRef.current) {
        clearTimeout(searchTimerRef.current);
      }
    },
    []
  );

  const cancelPendingSearch = () => {
    if (searchTimerRef.current) {
      clearTimeout(searchTimerRef.current);
      searchTimerRef.current = null;
    }

    setSearching(false);
  };

  const performSearch = (override = {}) => {
    const nextType = override.type || type;
    const nextSenderId = `${override.senderId ?? senderId}`.trim();
    const nextMessage = `${override.message ?? message}`.trim();
    const nextValue = `${override.value ?? value}`.trim();
    const nextSubjectValue = nextType === 'sms' ? nextSenderId : nextValue;
    const canSearch = Boolean(nextType === 'sms' ? nextSenderId || nextMessage : nextSubjectValue);

    if (!canSearch) {
      Alert.alert('Add details', 'Enter a sender ID, phone number, or handle before searching.');
      return;
    }

    cancelPendingSearch();

    setType(nextType);
    if (override.senderId !== undefined) {
      setSenderId(nextSenderId);
    }

    if (override.message !== undefined) {
      setMessage(nextMessage);
    }

    if (override.value !== undefined) {
      setValue(nextValue);
    }

    setSubmittedType(nextType);
    setSubmittedSenderId(nextSenderId);
    setSubmittedMessage(nextMessage);
    setSubmittedValue(nextValue);
    setSearching(true);
    setHasSearched(false);

    const nextMatches = findMatchingReports(nextType, nextSubjectValue, reports);

    searchTimerRef.current = setTimeout(() => {
      setSearching(false);
      setHasSearched(true);
      searchTimerRef.current = null;

      showToast?.(
        nextMatches.length
          ? `Found ${nextMatches.length} matching record${nextMatches.length === 1 ? '' : 's'}.`
          : 'No exact match found yet.',
        nextMatches.length ? 'success' : 'info'
      );
    }, 550);
  };

  const activeSubjectValue = submittedType === 'sms' ? submittedSenderId : submittedValue;
  const hasCurrentInput = type === 'sms' ? Boolean(senderId.trim() || message.trim()) : Boolean(value.trim());
  const searchSuggestions = useMemo(
    () => buildHotspotCards(reports).filter((item) => item.reportType === type).slice(0, 6),
    [reports, type]
  );
  const prompt = getLookupPrompt(type);
  const analysis = useMemo(() => {
    if (!hasSearched) {
      return null;
    }

    return analyzeReportDraft({
      reportType: submittedType,
      subjectValue: activeSubjectValue,
      note: '',
      message: submittedMessage,
      reports,
    });
  }, [activeSubjectValue, hasSearched, reports, submittedMessage, submittedType]);

  const matches = useMemo(() => {
    if (!hasSearched) {
      return [];
    }

    return findMatchingReports(submittedType, activeSubjectValue, reports);
  }, [activeSubjectValue, hasSearched, reports, submittedType]);

  return (
    <SafeAreaView style={styles.screenShell}>
      <ScrollView
        contentContainerStyle={[styles.screenContent, isWide ? styles.screenContentWide : null]}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.maxWidth}>
          <ScreenHeader
            backLabel="Back"
            onBack={() => navigation.goBack()}
            title="Search live records"
            subtitle={`Check saved ${getReportTypeLabel(type).toLowerCase()} records from Firestore.`}
          />

          <View style={[styles.sectionCard, isWide ? styles.columnSplitCard : null]}>
            <Text style={styles.sectionEyebrow}>Search type</Text>
            <View style={styles.typeRow}>
              {['sms', 'contact', 'social'].map((item) => (
                <TypeChip
                  key={item}
                  active={item === type}
                  label={getReportTypeLabel(item)}
                  onPress={() => {
                    cancelPendingSearch();
                    setType(item);
                    setHasSearched(false);
                  }}
                />
              ))}
            </View>

            <Text style={styles.helperText}>
              Enter the sender details, then tap search to check the Firestore database.
            </Text>

            {type === 'sms' ? (
              <>
                <FormField label={prompt.label}>
                  <TextInput
                    autoCorrect={false}
                    autoCapitalize="characters"
                    placeholder={prompt.placeholder}
                    placeholderTextColor={colors.muted}
                    style={styles.textInput}
                    value={senderId}
                    onChangeText={(text) => {
                      cancelPendingSearch();
                      setSenderId(text);
                      setHasSearched(false);
                    }}
                    onSubmitEditing={() => performSearch()}
                    returnKeyType="search"
                  />
                </FormField>

                <FormField label="Message">
                  <TextInput
                    autoCorrect={false}
                    multiline
                    numberOfLines={4}
                    placeholder="Paste the SMS text here"
                    placeholderTextColor={colors.muted}
                    style={[styles.textInput, styles.multiLineInput]}
                    value={message}
                    onChangeText={(text) => {
                      cancelPendingSearch();
                      setMessage(text);
                      setHasSearched(false);
                    }}
                    onSubmitEditing={() => performSearch()}
                    returnKeyType="search"
                  />
                </FormField>

                <View style={styles.lookupActionRow}>
                  <Pressable
                    disabled={!hasCurrentInput || searching}
                    onPress={() => performSearch()}
                    style={[
                      styles.lookupSearchButton,
                      !hasCurrentInput || searching ? styles.buttonDisabled : null,
                    ]}
                  >
                    {searching ? (
                      <ActivityIndicator color={colors.white} size="small" />
                    ) : (
                      <Feather name="search" size={16} color={colors.white} />
                    )}
                    <Text style={styles.lookupSearchButtonText}>
                      {searching ? 'Searching...' : 'Search SMS'}
                    </Text>
                  </Pressable>
                </View>
              </>
            ) : (
              <FormField label={prompt.label}>
                <View style={styles.lookupInputRow}>
                  <TextInput
                    autoCorrect={false}
                    placeholder={prompt.placeholder}
                    placeholderTextColor={colors.muted}
                    style={[styles.textInput, styles.lookupInlineInput]}
                    value={value}
                    onChangeText={(text) => {
                      cancelPendingSearch();
                      setValue(text);
                      setHasSearched(false);
                    }}
                    onSubmitEditing={() => performSearch()}
                    returnKeyType="search"
                  />
                  <Pressable
                    disabled={!hasCurrentInput || searching}
                    onPress={() => performSearch()}
                    style={[
                      styles.lookupSearchIconButton,
                      !hasCurrentInput || searching ? styles.buttonDisabled : null,
                    ]}
                  >
                    {searching ? (
                      <ActivityIndicator color={colors.white} size="small" />
                    ) : (
                      <Feather name="search" size={16} color={colors.white} />
                    )}
                  </Pressable>
                </View>
              </FormField>
            )}

            {searching ? (
              <View style={styles.processingState}>
                <ActivityIndicator color={colors.primary} />
                <Text style={styles.processingStateTitle}>Searching Firestore</Text>
                <Text style={styles.processingStateText}>
                  Matching the current input against community records.
                </Text>
              </View>
            ) : hasSearched && analysis ? (
              <View style={styles.analysisCard}>
                <View style={styles.analysisTopRow}>
                  <View>
                    <Text style={styles.analysisLabel}>AI not integrated</Text>
                    <Text style={styles.analysisScore}>{analysis.headline}</Text>
                  </View>
                  <View style={styles.aiUnavailablePill}>
                    <Text style={styles.aiUnavailablePillText}>Firestore only</Text>
                  </View>
                </View>
                <Text style={styles.analysisSummary}>{analysis.summary}</Text>

                {analysis.signals.length ? (
                  <View style={styles.signalList}>
                    {analysis.signals.slice(0, 4).map((signal, index) => (
                      <View key={`${signal}-${index}`} style={styles.signalRow}>
                        <View style={styles.signalDot} />
                        <Text style={styles.signalText}>{signal}</Text>
                      </View>
                    ))}
                  </View>
                ) : null}

                {analysis.nextSteps.length ? (
                  <View style={styles.stepList}>
                    {analysis.nextSteps.slice(0, 3).map((step, index) => (
                      <View key={`${step}-${index}`} style={styles.stepRow}>
                        <View style={styles.stepNumber}>
                          <Text style={styles.stepNumberText}>{index + 1}</Text>
                        </View>
                        <Text style={styles.stepText}>{step}</Text>
                      </View>
                    ))}
                  </View>
                ) : null}
              </View>
            ) : (
              <View style={styles.emptyState}>
                <Feather name="search" size={22} color={colors.primary} />
                <Text style={styles.emptyStateTitle}>Search to review a record</Text>
                <Text style={styles.emptyStateText}>
                  Choose a category, enter the sender details, and tap the search icon to compare
                  against Firestore records.
                </Text>
                {searchSuggestions.length ? (
                  <View style={styles.shortcutRow}>
                    {searchSuggestions.map((subject) => (
                      <Pressable
                        key={subject.subjectKey}
                        onPress={() =>
                          performSearch(
                            subject.reportType === 'sms'
                              ? {
                                  type: subject.reportType,
                                  senderId: subject.linkedSmsSenderId || subject.subjectLabel,
                                  value: '',
                                  message: subject.latestReport?.message || '',
                                }
                              : {
                                  type: subject.reportType,
                                  value: subject.subjectLabel,
                                }
                          )
                        }
                        style={styles.shortcutChip}
                      >
                        <Text style={styles.shortcutChipText}>{subject.subjectLabel}</Text>
                      </Pressable>
                    ))}
                  </View>
                ) : (
                  <Text style={styles.helperText}>
                    No saved suggestions yet. Add a report to build the database.
                  </Text>
                )}
              </View>
            )}

            {hasSearched ? (
              <>
                <View style={styles.sectionHeader}>
                  <View>
                    <Text style={styles.sectionTitle}>Matches</Text>
                    <Text style={styles.sectionSubtitle}>Results synced from Firestore.</Text>
                  </View>
                </View>

                {matches.length ? (
                  <View style={styles.listStack}>
                    {matches.map((report) => (
                      <ReportCard
                        key={report.id}
                        onPress={() => navigation.navigate('Detail', { reportId: report.id })}
                        report={report}
                      />
                    ))}
                  </View>
                ) : (
                  <View style={styles.emptyState}>
                    <Feather name="search" size={22} color={colors.primary} />
                    <Text style={styles.emptyStateTitle}>No exact match yet</Text>
                    <Text style={styles.emptyStateText}>
                      Try another Firestore record or add a new report for this subject.
                    </Text>
                    {searchSuggestions.slice(0, 3).length ? (
                      <View style={styles.shortcutRow}>
                        {searchSuggestions.slice(0, 3).map((subject) => (
                          <Pressable
                            key={subject.subjectKey}
                            onPress={() =>
                              performSearch(
                                subject.reportType === 'sms'
                                  ? {
                                      type: subject.reportType,
                                      senderId: subject.linkedSmsSenderId || subject.subjectLabel,
                                      value: '',
                                      message: subject.latestReport?.message || '',
                                    }
                                  : {
                                      type: subject.reportType,
                                      value: subject.subjectLabel,
                                    }
                              )
                            }
                            style={styles.shortcutChip}
                          >
                            <Text style={styles.shortcutChipText}>{subject.subjectLabel}</Text>
                          </Pressable>
                        ))}
                      </View>
                    ) : null}
                  </View>
                )}
              </>
            ) : null}
          </View>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

function CreateReportScreen({ navigation, profile, reports, route, showToast }) {
  const { width } = useWindowDimensions();
  const isWide = width >= 900;
  const [type, setType] = useState(route.params?.presetType || 'sms');
  const [subjectValue, setSubjectValue] = useState(route.params?.presetValue || '');
  const [note, setNote] = useState(route.params?.presetNote || '');
  const [message, setMessage] = useState(route.params?.presetMessage || '');
  const [platform, setPlatform] = useState(route.params?.presetPlatform || '');
  const [rating, setRating] = useState(() => normalizeStarRating(route.params?.presetRating || 0, 0));
  const [evidenceUri, setEvidenceUri] = useState('');
  const [saving, setSaving] = useState(false);
  const [attachingEvidence, setAttachingEvidence] = useState(false);
  const [error, setError] = useState('');
  const isMountedRef = useRef(true);

  useEffect(() => {
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    if (route.params?.presetType) {
      setType(route.params.presetType);
    }

    if (route.params?.presetValue) {
      setSubjectValue(route.params.presetValue);
    }

    if (route.params?.presetRating !== undefined) {
      setRating(normalizeStarRating(route.params.presetRating || 0, 0));
    }
  }, [route.params]);

  const analysis = useMemo(
    () =>
      analyzeReportDraft({
        reportType: type,
        subjectValue,
        note,
        message,
        platform,
        reports,
      }),
    [message, note, platform, reports, subjectValue, type]
  );

  const canSave = subjectValue.trim() && (note.trim() || message.trim()) && rating > 0;

  const attachEvidence = async () => {
    setAttachingEvidence(true);

    try {
      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();

      if (!permission.granted) {
        Alert.alert('Permission needed', 'Allow photo access if you want to attach evidence.');
        return;
      }

      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ImagePicker.MediaTypeOptions.Images,
        quality: 0.8,
        allowsEditing: true,
      });

      if (!result.canceled && result.assets?.[0]?.uri) {
        setEvidenceUri(result.assets[0].uri);
        showToast?.('Evidence attached.', 'success');
      }
    } catch (attachError) {
      console.error('[CreateReportScreen] Evidence attach failed', attachError);
      Alert.alert('Attachment failed', 'Could not open your photo library. Please try again.');
    } finally {
      if (isMountedRef.current) {
        setAttachingEvidence(false);
      }
    }
  };

  const handleSave = async () => {
    if (!subjectValue.trim()) {
      setError('Enter the sender ID, number, or handle.');
      return;
    }

    if (!note.trim() && !message.trim()) {
      setError('Add a short note or message so the report is useful.');
      return;
    }

    if (!rating) {
      setError('Choose a star rating before saving.');
      return;
    }

    setSaving(true);
    setError('');

    try {
      const trimmedSubjectValue = subjectValue.trim();
      const reportPayload = {
        evidenceUri,
        message,
        note,
        platform,
        rating,
        reportType: type,
        subjectValue: trimmedSubjectValue,
      };

      if (type === 'sms') {
        reportPayload.senderId = trimmedSubjectValue;
      } else if (type === 'contact') {
        reportPayload.phoneNumber = trimmedSubjectValue;
      } else {
        reportPayload.socialHandle = trimmedSubjectValue;
      }

      console.log('[CreateReportScreen] Saving report', {
        reportType: type,
        subjectValue: trimmedSubjectValue,
        noteLength: note.trim().length,
        messageLength: message.trim().length,
        rating,
        hasEvidence: Boolean(evidenceUri),
        reporterPhone: profile?.phoneNumber || profile?.normalizedPhone || '',
      });

      const nextReport = await createReport({
        form: reportPayload,
        reporterProfile: profile,
      });

      showToast?.('Report saved to Firestore.', 'success');
      navigation.replace('Detail', { initialReport: nextReport, reportId: nextReport.id });
    } catch (saveError) {
      console.error('[CreateReportScreen] Save failed', saveError);
      setError(saveError?.message || 'Could not save the report.');
      Alert.alert('Save failed', saveError?.message || 'Could not save the report. Please try again.');
    } finally {
      if (isMountedRef.current) {
        setSaving(false);
      }
    }
  };

  return (
    <SafeAreaView style={styles.screenShell}>
      <ScrollView
        contentContainerStyle={[styles.screenContent, isWide ? styles.screenContentWide : null]}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.maxWidth}>
          <ScreenHeader
            backLabel="Back"
            onBack={() => navigation.goBack()}
            title="Save a community report"
            subtitle="Your report goes to Firestore and shows up in future searches."
          />

            <View style={[styles.sectionCard, isWide ? styles.columnSplitCard : null]}>
            <Text style={styles.sectionEyebrow}>Report type</Text>
            <View style={styles.typeRow}>
              {['sms', 'contact', 'social'].map((item) => (
                <TypeChip
                  key={item}
                  active={item === type}
                  label={getReportTypeLabel(item)}
                  onPress={() => setType(item)}
                />
              ))}
            </View>

            <FormField label={getReportPrompt(type).label}>
              <TextInput
                autoCorrect={false}
                placeholder={getReportPrompt(type).placeholder}
                placeholderTextColor={colors.muted}
                style={styles.textInput}
                value={subjectValue}
                onChangeText={setSubjectValue}
              />
            </FormField>

            <FormField label="Short note">
              <TextInput
                autoCorrect={false}
                placeholder="Write a short summary of what happened"
                placeholderTextColor={colors.muted}
                style={styles.textArea}
                multiline
                value={note}
                onChangeText={setNote}
              />
            </FormField>

            <FormField label={type === 'sms' ? 'Message text' : 'Optional message'}>
              <TextInput
                autoCorrect={false}
                placeholder={type === 'sms' ? 'Paste the message text here' : 'Add extra context'}
                placeholderTextColor={colors.muted}
                style={styles.textArea}
                multiline
                value={message}
                onChangeText={setMessage}
              />
            </FormField>

            <FormField label="Platform or channel">
              <TextInput
                autoCorrect={false}
                placeholder="WhatsApp, Telegram, Instagram, X"
                placeholderTextColor={colors.muted}
                style={styles.textInput}
                value={platform}
                onChangeText={setPlatform}
              />
            </FormField>

            <FormField label="Star rating">
              <View style={styles.starPickerRow}>
                <StarRatingInput value={rating} onChange={setRating} />
                <Text style={styles.starPickerHint}>
                  Rate how trustworthy this person or account feels from 1 to 5 stars.
                </Text>
              </View>
            </FormField>

            <View style={styles.evidenceRow}>
              <SecondaryButton
                label="Attach evidence"
                onPress={attachEvidence}
                iconLeft="camera"
                loading={attachingEvidence}
                disabled={attachingEvidence || saving}
              />
              {evidenceUri ? <Text style={styles.evidenceLabel}>Evidence attached</Text> : null}
            </View>

            {evidenceUri ? <Image source={{ uri: evidenceUri }} style={styles.evidencePreview} /> : null}

            {error ? <Text style={styles.errorText}>{error}</Text> : null}

            <View style={styles.buttonRow}>
              <PrimaryButton
                label={saving ? 'Saving...' : 'Save report'}
                onPress={handleSave}
                disabled={!canSave || saving}
                iconRight="checkmark"
                loading={saving}
              />
            </View>
          </View>

          <View style={[styles.sectionCard, isWide ? styles.columnSplitCard : null]}>
            <View style={styles.analysisTopRow}>
              <View>
                <Text style={styles.sectionEyebrow}>Preview</Text>
                <Text style={styles.sectionTitle}>AI not integrated</Text>
              </View>
              <View style={styles.aiUnavailablePill}>
                <Text style={styles.aiUnavailablePillText}>Preview only</Text>
              </View>
            </View>
            <Text style={styles.analysisSummary}>{analysis.summary}</Text>
          </View>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

function DetailScreen({ navigation, reports, route }) {
  const report =
    reports.find((item) => item.id === route.params?.reportId) || route.params?.initialReport || null;
  const [communityModalVisible, setCommunityModalVisible] = useState(false);
  const subjectReports = useMemo(() => {
    if (!report) {
      return [];
    }

    const matchedReports = findMatchingReports(report.reportType, report.subjectValue, reports);

    if (matchedReports.some((item) => item.id === report.id)) {
      return matchedReports;
    }

    return sortReports([report, ...matchedReports]);
  }, [report, reports]);
  const communityReports = useMemo(
    () => subjectReports,
    [subjectReports]
  );
  const subjectSummary = useMemo(
    () => (report ? getSubjectSummary(report.subjectKey, subjectReports) : null),
    [report, subjectReports]
  );
  const communitySummary = useMemo(
    () => buildCommunitySummary(communityReports, report?.reportType, subjectSummary),
    [communityReports, report?.reportType, subjectSummary]
  );

  return (
    <SafeAreaView style={styles.screenShell}>
      <ScrollView contentContainerStyle={styles.screenContent} showsVerticalScrollIndicator={false}>
        <View style={styles.maxWidth}>
          <ScreenHeader
            backLabel="Back"
            onBack={() => navigation.goBack()}
            title={report ? report.title : 'Report not found'}
            subtitle={report ? report.subjectLabel : 'The record is not available anymore.'}
          />

          {!report ? (
            <View style={styles.emptyState}>
              <Feather name="file-text" size={22} color={colors.primary} />
              <Text style={styles.emptyStateTitle}>Nothing to show</Text>
              <Text style={styles.emptyStateText}>
                Go back to the dashboard or search for another saved record.
              </Text>
            </View>
          ) : (
            <>
              <LinearGradient colors={[colors.navy, colors.navySoft]} style={styles.detailHero}>
                <View style={styles.detailHeroTop}>
                  <View style={styles.detailHeroRatingBlock}>
                    <StarRatingDisplay rating={subjectSummary?.averageRating || report.rating || 0} />
                    <Text style={styles.detailHeroScore}>
                      {`${formatAverageRating(subjectSummary?.averageRating || report.rating || 0)} / 5`}
                    </Text>
                  </View>
                  <RiskPill riskLevel={subjectSummary?.riskLevel || report.riskLevel} />
                </View>
                <Text style={styles.detailHeroSummary}>{report.note || report.message || AI_NOT_READY_MESSAGE}</Text>
                <View style={styles.detailMetaRow}>
                  <DetailMeta label="Type" value={getReportTypeLabel(report.reportType)} />
                  <DetailMeta label="Location" value={report.location} />
                  <DetailMeta label="Reported" value={getRelativeTimeLabel(report.createdAtIso)} />
                </View>
              </LinearGradient>

              <View style={styles.sectionCard}>
                <Text style={styles.sectionTitle}>AI not integrated</Text>
                <Text style={styles.sectionSubtitle}>{AI_NOT_READY_MESSAGE}</Text>
              </View>

              <View style={styles.sectionCard}>
                <Text style={styles.sectionTitle}>Saved details</Text>
                <View style={styles.detailInfoGrid}>
                  <DetailMeta label="Subject" value={report.subjectLabel} />
                  <DetailMeta
                    label="Rating"
                    value={`${formatAverageRating(subjectSummary?.averageRating || report.rating || 0)} / 5`}
                  />
                  <DetailMeta label="Reporter" value={report.reporterName || 'You'} />
                  <DetailMeta label="Channels" value={(report.channels || []).join(', ')} />
                  <DetailMeta label="Country" value={report.reporterCountry?.name || 'Synced to Firestore'} />
                </View>
                {report.note ? <Text style={styles.detailNote}>{report.note}</Text> : null}
                {report.message ? <Text style={styles.detailMessage}>{report.message}</Text> : null}
                {report.evidence?.url || report.evidence?.localUri ? (
                  <Image
                    source={{ uri: report.evidence?.url || report.evidence?.localUri }}
                    style={styles.evidencePreview}
                  />
                ) : null}
              </View>

              <View style={styles.sectionCard}>
                <View style={styles.sectionHeader}>
                  <View>
                    <Text style={styles.sectionTitle}>What people are saying</Text>
                    <Text style={styles.sectionSubtitle}>{communitySummary}</Text>
                  </View>
                  <Pressable
                    disabled={!communityReports.length}
                    onPress={() => setCommunityModalVisible(true)}
                    style={[
                      styles.communityActionButton,
                      !communityReports.length ? styles.buttonDisabled : null,
                    ]}
                  >
                    <Feather name="message-circle" size={16} color={colors.white} />
                    <Text style={styles.communityActionButtonText}>
                      {communityReports.length ? `View all (${communityReports.length})` : 'No comments'}
                    </Text>
                  </Pressable>
                </View>

                {communityReports.length ? (
                  <View style={styles.listStack}>
                    {communityReports.slice(0, 3).map((item) => (
                      <View key={item.id} style={styles.communityPreviewCard}>
                        <View style={styles.communityPreviewTopRow}>
                          <View style={styles.communityPreviewCopy}>
                            <Text style={styles.communityPreviewName}>{item.reporterName || 'Anonymous'}</Text>
                            <Text style={styles.communityPreviewMeta}>
                              {item.location} - {getRelativeTimeLabel(item.createdAtIso)}
                            </Text>
                          </View>
                          <RiskPill riskLevel={item.riskLevel} />
                        </View>
                        <View style={styles.communityRatingRow}>
                          <StarRatingDisplay rating={item.rating || item.averageRating || 0} />
                          <Text style={styles.communityRatingText}>
                            {`${formatAverageRating(item.rating || item.averageRating || 0)} / 5`}
                          </Text>
                        </View>
                        <Text style={styles.communityPreviewText}>
                          {item.note || item.message || AI_NOT_READY_MESSAGE}
                        </Text>
                      </View>
                    ))}
                  </View>
                ) : (
                  <Text style={styles.sectionSubtitle}>
                    No community comments have been saved for this account yet.
                  </Text>
                )}
              </View>
            </>
          )}
        </View>
      </ScrollView>

      <Modal
        animationType="fade"
        onRequestClose={() => setCommunityModalVisible(false)}
        transparent
        visible={communityModalVisible}
      >
        <View style={styles.modalBackdrop}>
          <Pressable
            onPress={() => setCommunityModalVisible(false)}
            style={StyleSheet.absoluteFillObject}
          />
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <View style={styles.modalHeaderCopy}>
                <Text style={styles.modalEyebrow}>Community chatter</Text>
                <Text style={styles.modalTitle}>{report?.subjectLabel || 'Account comments'}</Text>
                <Text style={styles.modalSubtitle}>{communitySummary}</Text>
              </View>
              <Pressable
                onPress={() => setCommunityModalVisible(false)}
                style={styles.modalCloseButton}
              >
                <Feather name="x" size={18} color={colors.text} />
              </Pressable>
            </View>

            <ScrollView
              contentContainerStyle={styles.modalScrollContent}
              showsVerticalScrollIndicator={false}
              style={styles.modalScroll}
            >
              {communityReports.map((item) => (
                <View key={item.id} style={styles.modalCommentCard}>
                  <View style={styles.modalCommentTopRow}>
                    <View style={styles.modalCommentCopy}>
                      <Text style={styles.modalCommentName}>{item.reporterName || 'Anonymous'}</Text>
                      <Text style={styles.modalCommentMeta}>
                        {item.location} - {getRelativeTimeLabel(item.createdAtIso)}
                      </Text>
                    </View>
                    <RiskPill riskLevel={item.riskLevel} />
                  </View>
                  <View style={styles.communityRatingRow}>
                    <StarRatingDisplay rating={item.rating || item.averageRating || 0} />
                    <Text style={styles.communityRatingText}>
                      {`${formatAverageRating(item.rating || item.averageRating || 0)} / 5`}
                    </Text>
                  </View>
                  {item.note ? <Text style={styles.modalCommentText}>{item.note}</Text> : null}
                  {item.message ? <Text style={styles.modalCommentText}>{item.message}</Text> : null}
                  <Text style={styles.modalCommentSummary}>
                    {item.note || item.message || AI_NOT_READY_MESSAGE}
                  </Text>
                </View>
              ))}
            </ScrollView>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

function ProfileScreen({ navigation, onLogout, profile, reports, session }) {
  const { width } = useWindowDimensions();
  const isWide = width >= 900;
  const [signingOut, setSigningOut] = useState(false);
  const isMountedRef = useRef(true);

  useEffect(
    () => () => {
      isMountedRef.current = false;
    },
    []
  );

  return (
    <SafeAreaView style={styles.screenShell}>
      <ScrollView
        contentContainerStyle={[styles.screenContent, isWide ? styles.screenContentWide : null]}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.maxWidth}>
          <ScreenHeader
            backLabel="Back"
            onBack={() => navigation.goBack()}
            title="Profile"
            subtitle="Your profile is stored in Firestore and this device remembers your session."
          />

          <View style={styles.sectionCard}>
            <View style={styles.profileHeader}>
              <View style={styles.profileAvatar}>
                <Text style={styles.profileAvatarText}>{getFlagEmoji(profile.country?.cca2 || 'US')}</Text>
              </View>
              <View style={styles.profileHeaderCopy}>
                <Text style={styles.sectionTitle}>{profile.fullName}</Text>
                <Text style={styles.sectionSubtitle}>
                  {`${profile.email || 'Email not saved'} - ${
                    profile.phoneNumber
                      ? `+${profile.country?.callingCode || ''} ${profile.phoneNumber}`
                      : 'Phone synced to Firestore'
                  }`}
                </Text>
              </View>
            </View>

            <View style={styles.detailInfoGrid}>
              <DetailMeta
                label="Phone"
                value={
                  profile.phoneNumber
                    ? `+${profile.country?.callingCode || ''} ${profile.phoneNumber}`
                    : 'Synced to Firestore'
                }
              />
              <DetailMeta label="Country" value={profile.country?.name || 'Unknown'} />
              <DetailMeta
                label="Auth"
                value={profile.authProvider === 'phone-otp' ? 'Phone OTP + Firestore' : 'Firestore profile'}
              />
              <DetailMeta label="Session" value="Active on this device" />
              <DetailMeta label="Community records" value={String(reports.length)} />
              <DetailMeta
                label="Last sign in"
                value={formatAbsoluteDate(session?.signedInAtIso || profile.lastSignedInAtIso)}
              />
            </View>

            <Text style={styles.helperText}>
              Your session returns when you reopen the app unless you sign out.
            </Text>

            <View style={styles.buttonRow}>
            <PrimaryButton
              label="Sign out"
              loading={signingOut}
              onPress={() => {
                Alert.alert('Sign out', 'Do you want to sign out from this device?', [
                  { text: 'Cancel', style: 'cancel' },
                  {
                    text: 'Sign out',
                    style: 'destructive',
                    onPress: async () => {
                      setSigningOut(true);

                      try {
                        await onLogout();
                      } finally {
                        if (isMountedRef.current) {
                          setSigningOut(false);
                        }
                      }
                    },
                  },
                ]);
              }}
              danger
              iconRight="log-out-outline"
              disabled={signingOut}
            />
          </View>
        </View>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

function FormField({ label, children }) {
  return (
    <View style={styles.formField}>
      <Text style={styles.formLabel}>{label}</Text>
      {children}
    </View>
  );
}

function ScreenHeader({ title, subtitle, onBack, backLabel = 'Back' }) {
  return (
    <View style={styles.screenHeader}>
      <Pressable onPress={onBack} style={styles.backButton}>
        <Ionicons name="chevron-back" size={18} color={colors.text} />
        <Text style={styles.backButtonText}>{backLabel}</Text>
      </Pressable>
      <View style={styles.screenHeaderCopy}>
        <Text style={styles.sectionTitle}>{title}</Text>
        <Text style={styles.sectionSubtitle}>{subtitle}</Text>
      </View>
    </View>
  );
}

function StatCard({ label, value, hint, tone }) {
  const toneStyle =
    tone === 'danger'
      ? styles.statDanger
      : tone === 'warning'
        ? styles.statWarning
        : styles.statDefault;

  return (
    <View style={[styles.statCard, toneStyle]}>
      <Text style={styles.statLabel}>{label}</Text>
      <Text style={styles.statValue}>{value}</Text>
      <Text style={styles.statHint}>{hint}</Text>
    </View>
  );
}

function ActionCard({ action, onPress }) {
  return (
    <Pressable onPress={onPress} style={styles.actionCard}>
      <View style={styles.actionHeaderRow}>
        <View style={styles.actionIcon}>
          <RenderIcon pack={action.iconPack} name={action.icon} color={colors.primary} size={22} />
        </View>
        <Text style={styles.actionTitle}>{action.title}</Text>
      </View>
      <Text style={styles.actionSubtitle}>{action.subtitle}</Text>
    </Pressable>
  );
}

function ReportCard({ report, onPress }) {
  const palette = riskPalette[report.riskLevel] || riskPalette.low;
  const ratingValue = report.ratingAverage || report.averageRating || report.rating || 0;

  return (
    <Pressable onPress={onPress} style={styles.reportCard}>
      <View style={styles.reportTopRow}>
        <View style={styles.reportTypePill}>
          <Text style={styles.reportTypePillText}>{getReportTypeLabel(report.reportType)}</Text>
        </View>
        <RiskPill riskLevel={report.riskLevel} />
      </View>
      <Text style={styles.reportTitle}>{report.title}</Text>
      <Text style={styles.reportSubject}>{report.subjectLabel}</Text>
      <View style={styles.reportRatingRow}>
        <StarRatingDisplay rating={ratingValue} />
        <Text style={styles.reportRatingText}>{`${formatAverageRating(ratingValue)} / 5`}</Text>
      </View>
      <Text style={styles.reportSummary}>{report.note || report.message || AI_NOT_READY_MESSAGE}</Text>
      <View style={styles.reportMetaRow}>
        <Text style={styles.reportMetaText}>{report.location}</Text>
        <Text style={styles.reportMetaText}>{getRelativeTimeLabel(report.createdAtIso)}</Text>
      </View>
      <View style={[styles.reportAccentBar, { backgroundColor: palette.accent }]} />
    </Pressable>
  );
}

function RiskPill({ riskLevel }) {
  const palette = riskPalette[riskLevel] || riskPalette.low;

  return (
    <View
      style={[
        styles.riskPill,
        {
          backgroundColor: palette.soft,
          borderColor: palette.border,
        },
      ]}
    >
      <Text style={[styles.riskPillText, { color: palette.text }]}>{palette.label}</Text>
    </View>
  );
}

function StarRatingDisplay({ rating = 0 }) {
  const normalizedRating = Math.max(0, Math.min(5, Number(rating) || 0));

  return (
    <View style={styles.starDisplayRow}>
      {[1, 2, 3, 4, 5].map((star) => {
        let iconName = 'star-outline';

        if (normalizedRating >= star) {
          iconName = 'star';
        } else if (normalizedRating >= star - 0.5) {
          iconName = 'star-half';
        }

        return (
          <Ionicons
            key={`star-${star}`}
            name={iconName}
            size={14}
            color={normalizedRating >= star - 0.5 ? '#F59E0B' : '#CBD5E1'}
          />
        );
      })}
    </View>
  );
}

function StarRatingInput({ value = 0, onChange }) {
  const selectedValue = Math.max(0, Math.min(5, Number(value) || 0));

  return (
    <View style={styles.starInputRow}>
      {[1, 2, 3, 4, 5].map((star) => {
        const isActive = selectedValue >= star;

        return (
          <Pressable
            key={`rating-${star}`}
            onPress={() => onChange?.(star)}
            style={[styles.starButton, isActive ? styles.starButtonActive : null]}
          >
            <Ionicons
              name={isActive ? 'star' : 'star-outline'}
              size={22}
              color={isActive ? '#F59E0B' : colors.muted}
            />
          </Pressable>
        );
      })}
    </View>
  );
}

function TypeChip({ label, active, onPress }) {
  return (
    <Pressable onPress={onPress} style={[styles.typeChip, active ? styles.typeChipActive : null]}>
      <Text style={[styles.typeChipText, active ? styles.typeChipTextActive : null]}>{label}</Text>
    </Pressable>
  );
}

function DetailMeta({ label, value }) {
  return (
    <View style={styles.detailMeta}>
      <Text style={styles.detailMetaLabel}>{label}</Text>
      <Text style={styles.detailMetaValue}>{value || 'Not available'}</Text>
    </View>
  );
}

function PrimaryButton({
  label,
  onPress,
  iconLeft,
  iconRight,
  loading = false,
  danger = false,
  disabled = false,
}) {
  const isDisabled = disabled || loading;

  return (
    <Pressable
      disabled={isDisabled}
      onPress={onPress}
      style={[
        styles.primaryButton,
        danger ? styles.primaryButtonDanger : null,
        isDisabled ? styles.buttonDisabled : null,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={colors.white} size="small" />
      ) : iconLeft ? (
        <RenderIcon pack="Ionicons" name={iconLeft} color={colors.white} size={16} />
      ) : null}
      <Text style={styles.primaryButtonText}>{label}</Text>
      {!loading && iconRight ? (
        <RenderIcon pack="Ionicons" name={iconRight} color={colors.white} size={16} />
      ) : null}
    </Pressable>
  );
}

function SecondaryButton({
  label,
  onPress,
  iconLeft,
  iconRight,
  loading = false,
  compact = false,
  light = false,
  disabled = false,
}) {
  const isDisabled = disabled || loading;
  const iconColor = light ? colors.white : colors.text;

  return (
    <Pressable
      disabled={isDisabled}
      onPress={onPress}
      style={[
        styles.secondaryButton,
        compact ? styles.secondaryButtonCompact : null,
        light ? styles.secondaryButtonLight : null,
        isDisabled ? styles.buttonDisabled : null,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={iconColor} size="small" />
      ) : iconLeft ? (
        <RenderIcon pack="Ionicons" name={iconLeft} color={iconColor} size={16} />
      ) : null}
      <Text style={[styles.secondaryButtonText, light ? styles.secondaryButtonTextLight : null]}>
        {label}
      </Text>
      {!loading && iconRight ? (
        <RenderIcon pack="Ionicons" name={iconRight} color={iconColor} size={16} />
      ) : null}
    </Pressable>
  );
}

function RenderIcon({ pack, name, color, size }) {
  if (pack === 'MaterialCommunityIcons') {
    return <MaterialCommunityIcons name={name} size={size} color={color} />;
  }

  if (pack === 'Feather') {
    return <Feather name={name} size={size} color={color} />;
  }

  return <Ionicons name={name} size={size} color={color} />;
}

function PhoneAuthHeroCard({ profile, subtitle, title }) {
  return (
    <LinearGradient colors={[colors.navy, colors.navySoft]} style={styles.heroCard}>
      <View style={styles.heroTopRow}>
        <View style={styles.brandRow}>
          <Ionicons name="shield-checkmark" size={18} color={colors.white} />
          <Text style={styles.brandText}>TrustLens</Text>
        </View>
      </View>

      <View style={styles.heroBody}>
        <View style={styles.heroCopy}>
          <Text style={styles.heroEyebrow}>Phone OTP</Text>
          <Text style={styles.heroTitle}>{title}</Text>
          <Text style={styles.heroSubtitle}>{subtitle}</Text>
        </View>

        {profile ? (
          <View style={styles.profileChip}>
            <Text style={styles.profileChipFlag}>{getFlagEmoji(profile.country?.cca2 || 'US')}</Text>
            <View style={styles.profileChipCopy}>
              <Text style={styles.profileChipName}>{profile.fullName}</Text>
              <Text style={styles.profileChipMeta}>
                {profile.phoneNumber
                  ? `+${profile.country?.callingCode || ''} ${profile.phoneNumber}`
                  : 'Phone synced to Firestore'}
              </Text>
            </View>
          </View>
        ) : null}
      </View>
    </LinearGradient>
  );
}

function PhoneAuthEntryScreen({
  authBusy,
  error,
  mode,
  onChangeRegisterDraft,
  onChangeSignInDraft,
  onRegister,
  onSignIn,
  onSwitchMode,
  profile,
  registerDraft,
  signInDraft,
}) {
  const selectedCountry =
    (mode === 'signin' ? signInDraft.country : registerDraft.country) || defaultCountry;
  const heroTitle =
    mode === 'signin'
      ? 'Sign in with your phone'
      : 'Create your phone-based account';
  const heroSubtitle =
    mode === 'signin'
      ? 'We will send a one-time code to the phone number on your account.'
      : 'Create your profile once, verify your phone, and we will save it to Firestore.';

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      style={styles.safeFlex}
    >
      <ScrollView
        contentContainerStyle={styles.authScroll}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.authPage}>
          <PhoneAuthHeroCard profile={profile} subtitle={heroSubtitle} title={heroTitle} />

          <View style={styles.formCard}>
            <View style={styles.authModeRow}>
              <TypeChip label="Sign in" active={mode === 'signin'} onPress={() => onSwitchMode('signin')} />
              <TypeChip
                label="Create account"
                active={mode === 'signup'}
                onPress={() => onSwitchMode('signup')}
              />
            </View>

            <Text style={styles.helperText}>
              {mode === 'signin'
                ? 'Enter the phone number linked to your account.'
                : 'Enter your details, then we will send a verification code.'}
            </Text>

            {mode === 'signin' ? (
              <>
                <FormField label="Phone number">
                  <View style={styles.phoneRow}>
                    <View style={styles.countryCodeChip}>
                      <Text style={styles.countryCodeChipText}>
                        +{selectedCountry.callingCode || ''}
                      </Text>
                    </View>
                    <TextInput
                      autoCorrect={false}
                      keyboardType="phone-pad"
                      placeholder="Enter your phone number"
                      placeholderTextColor={colors.muted}
                      style={[styles.textInput, styles.phoneInput]}
                      value={signInDraft.phoneNumber}
                      onChangeText={(value) =>
                        onChangeSignInDraft((current) => ({ ...current, phoneNumber: value }))
                      }
                    />
                  </View>
                </FormField>

                <FormField label="Country">
                  <View style={styles.countryPickerShell}>
                    <CountryPicker
                      countryCode={selectedCountry.cca2}
                      containerButtonStyle={styles.countryPickerButton}
                      onSelect={(country) =>
                        onChangeSignInDraft((current) => ({
                          ...current,
                          country: normalizeCountrySelection(country),
                        }))
                      }
                      withAlphaFilter
                      withCallingCode
                      withCountryNameButton
                      withEmoji
                      withFilter
                      withFlag
                    />
                  </View>
                </FormField>

                <Text style={styles.helperText}>We will send a six-digit code to this number.</Text>
              </>
            ) : (
              <>
                <FormField label="Full name">
                  <TextInput
                    autoCapitalize="words"
                    autoCorrect={false}
                    placeholder="Enter your full name"
                    placeholderTextColor={colors.muted}
                    style={styles.textInput}
                    value={registerDraft.fullName}
                    onChangeText={(value) =>
                      onChangeRegisterDraft((current) => ({ ...current, fullName: value }))
                    }
                  />
                </FormField>

                <FormField label="Phone number">
                  <View style={styles.phoneRow}>
                    <View style={styles.countryCodeChip}>
                      <Text style={styles.countryCodeChipText}>
                        +{selectedCountry.callingCode || ''}
                      </Text>
                    </View>
                    <TextInput
                      autoCorrect={false}
                      keyboardType="phone-pad"
                      placeholder="Enter your phone number"
                      placeholderTextColor={colors.muted}
                      style={[styles.textInput, styles.phoneInput]}
                      value={registerDraft.phoneNumber}
                      onChangeText={(value) =>
                        onChangeRegisterDraft((current) => ({ ...current, phoneNumber: value }))
                      }
                    />
                  </View>
                  <Text style={styles.helperText}>
                    This is the number we will verify with OTP.
                  </Text>
                </FormField>

                <FormField label="Country">
                  <View style={styles.countryPickerShell}>
                    <CountryPicker
                      countryCode={selectedCountry.cca2}
                      containerButtonStyle={styles.countryPickerButton}
                      onSelect={(country) =>
                        onChangeRegisterDraft((current) => ({
                          ...current,
                          country: normalizeCountrySelection(country),
                        }))
                      }
                      withAlphaFilter
                      withCallingCode
                      withCountryNameButton
                      withEmoji
                      withFilter
                      withFlag
                    />
                  </View>
                </FormField>

                <Text style={styles.helperText}>
                  We will save your verified profile to Firestore after the code is confirmed.
                </Text>
              </>
            )}

            {error ? <Text style={styles.errorText}>{error}</Text> : null}

            <View style={styles.buttonRow}>
              <PrimaryButton
                iconRight="arrow-forward"
                label={mode === 'signin' ? 'Send code' : 'Continue'}
                loading={authBusy}
                onPress={mode === 'signin' ? onSignIn : onRegister}
              />
              <SecondaryButton
                disabled={authBusy}
                label={mode === 'signin' ? 'Create account' : 'Sign in'}
                onPress={() => onSwitchMode(mode === 'signin' ? 'signup' : 'signin')}
              />
            </View>
          </View>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

function PhoneOtpScreen({
  code,
  draft,
  error,
  otpInput,
  onClose,
  onChangeOtp,
  onDialHint,
  onResend,
  onVerify,
  resending,
  verifying,
  visible,
}) {
  const selectedCountry = draft?.country || defaultCountry;

  return (
    <Modal animationType="fade" onRequestClose={onClose} transparent visible={visible}>
      <View style={styles.modalBackdrop}>
        <Pressable onPress={onClose} style={StyleSheet.absoluteFillObject} />
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={styles.otpModalShell}
        >
          <View style={styles.otpModalCard}>
            <View style={styles.otpModalHeader}>
              <View style={styles.otpModalHeaderCopy}>
                <Text style={styles.sectionEyebrow}>Verify phone</Text>
                <Text style={styles.sectionTitle}>Enter the code</Text>
                <Text style={styles.sectionSubtitle}>
                  We sent a 6-digit code to your phone. You can also dial *928*01# to retrieve it.
                </Text>
              </View>
              <Pressable onPress={onClose} style={styles.modalCloseButton}>
                <Feather name="x" size={18} color={colors.text} />
              </Pressable>
            </View>

            <View style={styles.profileChip}>
              <Text style={styles.profileChipFlag}>{getFlagEmoji(selectedCountry.cca2)}</Text>
              <View style={styles.profileChipCopy}>
                <Text style={styles.profileChipName}>{draft?.fullName || 'Account'}</Text>
                <Text style={styles.profileChipMeta}>
                  {selectedCountry.name} - +{selectedCountry.callingCode || ''} {draft?.phoneNumber}
                </Text>
              </View>
            </View>

            <View style={styles.codeHintCard}>
              <Text style={styles.codeCardLabel}>Recovery</Text>
              <Text style={styles.codeHintValue}>{code || '*928*01#'}</Text>
              <Text style={styles.codeHintText}>
                Dial *928*01# if you need to retrieve the verification code again.
              </Text>
            </View>

            <FormField label="Enter code">
              <TextInput
                keyboardType="number-pad"
                maxLength={6}
                placeholder="000000"
                placeholderTextColor={colors.muted}
                style={styles.textInput}
                value={otpInput}
                onChangeText={onChangeOtp}
              />
            </FormField>

            {error ? <Text style={styles.errorText}>{error}</Text> : null}

            <View style={styles.buttonRow}>
              <PrimaryButton
                label="Confirm code"
                onPress={onVerify}
                iconRight="checkmark"
                loading={verifying}
              />
              <SecondaryButton
                label={resending ? 'Resending...' : 'Resend'}
                onPress={onResend}
                disabled={verifying || resending}
                loading={resending}
              />
              <SecondaryButton
                label="Dial *928*01#"
                onPress={onDialHint}
                disabled={verifying || resending}
              />
            </View>
          </View>
        </KeyboardAvoidingView>
      </View>
    </Modal>
  );
}

function getLookupPrompt(type) {
  if (type === 'contact') {
    return {
      label: 'Phone number',
      placeholder: '+233249018821',
    };
  }

  if (type === 'social') {
    return {
      label: 'Handle',
      placeholder: '@fastcash_help',
    };
  }

  return {
    label: 'Sender ID',
    placeholder: 'FASTCASH',
  };
}

function getReportPrompt(type) {
  if (type === 'contact') {
    return {
      label: 'Phone number',
      placeholder: '+233249018821',
    };
  }

  if (type === 'social') {
    return {
      label: 'Handle',
      placeholder: '@fastcash_help',
    };
  }

  return {
    label: 'Sender ID',
    placeholder: 'FASTCASH',
  };
}

function createRegistrationDraft(profile) {
  return {
    fullName: profile?.fullName || '',
    phoneNumber: profile?.phoneNumber || '',
    country: profile?.country || defaultCountry,
  };
}

function createSignInDraft(profile) {
  return {
    phoneNumber: profile?.phoneNumber || '',
    country: profile?.country || defaultCountry,
  };
}

function composeDialedPhoneNumber(country, phoneNumber) {
  const countryCode = normalizePhoneDigits(country?.callingCode || '');
  const phoneDigits = normalizePhoneDigits(phoneNumber);

  if (!phoneDigits) {
    return '';
  }

  if (!countryCode) {
    return phoneDigits;
  }

  const nationalDigits = phoneDigits.startsWith(countryCode)
    ? phoneDigits.slice(countryCode.length)
    : phoneDigits.replace(/^0+/, '');

  return `${countryCode}${nationalDigits || phoneDigits}`;
}

function buildPhoneAuthProfile({ draft, existingProfile, phone, authMode }) {
  const now = new Date().toISOString();
  const sourceProfile = existingProfile || null;
  const country = normalizeCountrySelection(draft?.country || sourceProfile?.country || defaultCountry);
  const fullName =
    `${draft?.fullName || ''}`.trim() ||
    sourceProfile?.fullName ||
    `${phone || ''}`.trim() ||
    'Member';
  const phoneNumber =
    normalizePhoneDigits(draft?.phoneNumber || sourceProfile?.phoneNumber || phone) ||
    normalizePhoneDigits(sourceProfile?.phoneNumber || phone);
  const normalizedPhone = composeDialedPhoneNumber(country, phoneNumber || phone);

  return {
    ...(sourceProfile || {}),
    fullName,
    phoneNumber,
    normalizedPhone,
    country,
    createdAtIso: sourceProfile?.createdAtIso || now,
    lastSignedInAtIso: now,
    lastVerifiedAtIso: now,
    authUid: sourceProfile?.authUid || normalizedPhone,
    authProvider: 'phone-otp',
    authMode,
    phoneVerified: true,
  };
}

function normalizeCountrySelection(country) {
  return {
    cca2: country?.cca2 || defaultCountry.cca2,
    name: getCountryName(country) || defaultCountry.name,
    callingCode: Array.isArray(country?.callingCode)
      ? country.callingCode[0]
      : country?.callingCode || defaultCountry.callingCode,
  };
}

function createSessionToken() {
  return `TL-${Math.random().toString(36).slice(2, 8).toUpperCase()}-${Date.now()
    .toString(36)
    .toUpperCase()}`;
}

function formatAbsoluteDate(value) {
  const parsed = new Date(value);

  if (Number.isNaN(parsed.getTime())) {
    return 'Just now';
  }

  return parsed.toLocaleString();
}

function getWindowedArrayValue(values, fallback) {
  return Array.isArray(values) && values.length ? values[0] : fallback;
}

function buildCommunitySummary(reports = [], reportType = 'sms', summary = null) {
  if (!reports.length) {
    return 'No community comments have been saved for this account yet.';
  }

  const subjectLabel =
    reportType === 'contact' ? 'phone number' : reportType === 'social' ? 'handle' : 'sender ID';
  const averageRating = summary?.averageRating || computeAverageRating(reports);
  const ratingLabel = `${formatAverageRating(averageRating)} / 5`;
  const latestReport = reports[0];
  const latestComment = truncateText(latestReport.note || latestReport.message || '', 120);

  return `We found ${reports.length} community report${reports.length === 1 ? '' : 's'} for this ${subjectLabel}. Average rating: ${ratingLabel}.${latestComment ? ` Latest note: ${latestComment}` : ''}`;
}

function computeAverageRating(reports = []) {
  if (!reports.length) {
    return 0;
  }

  const total = reports.reduce((sum, report) => sum + Number(report.rating || report.averageRating || 0), 0);
  return Math.round((total / reports.length) * 10) / 10;
}

function truncateText(value, maxLength = 120) {
  const text = `${value || ''}`.trim();

  if (text.length <= maxLength) {
    return text;
  }

  return `${text.slice(0, Math.max(0, maxLength - 3)).trimEnd()}...`;
}

const styles = StyleSheet.create({
  safeFlex: {
    flex: 1,
  },
  splashRoot: {
    flex: 1,
    backgroundColor: colors.navy,
  },
  splashGradient: {
    alignItems: 'center',
    flex: 1,
    justifyContent: 'center',
    padding: 24,
  },
  splashBadge: {
    alignItems: 'center',
    backgroundColor: 'rgba(255,255,255,0.12)',
    borderRadius: 24,
    height: 82,
    justifyContent: 'center',
    marginBottom: 18,
    width: 82,
  },
  splashTitle: {
    color: colors.white,
    fontSize: 34,
    fontWeight: '800',
    letterSpacing: 0.2,
  },
  splashSubtitle: {
    color: 'rgba(255,255,255,0.84)',
    fontSize: 15,
    lineHeight: 24,
    marginBottom: 24,
    marginTop: 12,
    textAlign: 'center',
  },
  authRoot: {
    flex: 1,
    backgroundColor: colors.page,
  },
  authHero: {
    flex: 1,
  },
  authTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingTop: 10,
  },
  brandPill: {
    alignItems: 'center',
    backgroundColor: 'rgba(255,255,255,0.12)',
    borderRadius: 999,
    flexDirection: 'row',
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  brandPillText: {
    color: colors.white,
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 1.2,
  },
  onboardingCard: {
    backgroundColor: colors.surface,
    borderRadius: 30,
    marginHorizontal: 20,
    marginTop: 28,
    padding: 22,
  },
  onboardingBadge: {
    alignSelf: 'flex-start',
    backgroundColor: colors.primarySoft,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  onboardingBadgeText: {
    color: colors.primary,
    fontSize: 13,
    fontWeight: '800',
  },
  onboardingEyebrow: {
    color: colors.primary,
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 1,
    marginTop: 16,
    textTransform: 'uppercase',
  },
  onboardingTitle: {
    color: colors.text,
    fontSize: 32,
    fontWeight: '800',
    lineHeight: 38,
    marginTop: 8,
  },
  onboardingDescription: {
    color: colors.muted,
    fontSize: 15,
    lineHeight: 24,
    marginTop: 12,
  },
  dotRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 22,
  },
  dot: {
    backgroundColor: '#CBD5E1',
    borderRadius: 999,
    height: 10,
    width: 10,
  },
  dotActive: {
    backgroundColor: colors.primary,
    width: 34,
  },
  buttonRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
    marginTop: 20,
  },
  primaryButton: {
    alignItems: 'center',
    backgroundColor: colors.primary,
    borderRadius: 999,
    flexDirection: 'row',
    gap: 8,
    justifyContent: 'center',
    minHeight: 48,
    paddingHorizontal: 18,
    paddingVertical: 14,
  },
  primaryButtonDanger: {
    backgroundColor: colors.danger,
  },
  primaryButtonText: {
    color: colors.white,
    fontSize: 14,
    fontWeight: '800',
  },
  buttonDisabled: {
    opacity: 0.6,
  },
  secondaryButton: {
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderRadius: 999,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 8,
    justifyContent: 'center',
    minHeight: 48,
    paddingHorizontal: 18,
    paddingVertical: 14,
  },
  secondaryButtonCompact: {
    minHeight: 40,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  secondaryButtonLight: {
    backgroundColor: 'rgba(255,255,255,0.1)',
    borderColor: 'rgba(255,255,255,0.2)',
  },
  secondaryButtonText: {
    color: colors.text,
    fontSize: 14,
    fontWeight: '800',
  },
  secondaryButtonTextLight: {
    color: colors.white,
  },
  processingState: {
    alignItems: 'center',
    backgroundColor: colors.surfaceSoft,
    borderColor: colors.border,
    borderRadius: 20,
    borderWidth: 1,
    gap: 10,
    justifyContent: 'center',
    padding: 20,
  },
  processingStateTitle: {
    color: colors.text,
    fontSize: 16,
    fontWeight: '800',
  },
  processingStateText: {
    color: colors.muted,
    fontSize: 13,
    lineHeight: 20,
    textAlign: 'center',
  },
  toastHost: {
    left: 16,
    position: 'absolute',
    right: 16,
    zIndex: 30,
  },
  toastCard: {
    alignItems: 'center',
    alignSelf: 'center',
    borderRadius: 18,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 10,
    maxWidth: 560,
    paddingHorizontal: 14,
    paddingVertical: 12,
    shadowColor: colors.navy,
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.14,
    shadowRadius: 16,
    width: '100%',
  },
  toastIcon: {
    alignItems: 'center',
    backgroundColor: 'rgba(255,255,255,0.72)',
    borderRadius: 999,
    height: 28,
    justifyContent: 'center',
    width: 28,
  },
  toastText: {
    color: colors.text,
    flex: 1,
    fontSize: 13,
    fontWeight: '700',
    lineHeight: 20,
  },
  authScroll: {
    flexGrow: 1,
    padding: 20,
  },
  authPage: {
    gap: 16,
    alignSelf: 'center',
    maxWidth: 720,
    width: '100%',
  },
  authCopyBlock: {
    gap: 8,
  },
  sectionEyebrow: {
    color: colors.primary,
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 1.2,
    textTransform: 'uppercase',
  },
  sectionTitle: {
    color: colors.text,
    fontSize: 24,
    fontWeight: '800',
    lineHeight: 30,
  },
  sectionSubtitle: {
    color: colors.muted,
    fontSize: 14,
    lineHeight: 22,
  },
  formCard: {
    backgroundColor: colors.surface,
    borderRadius: 24,
    gap: 16,
    padding: 18,
  },
  authModeRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  formField: {
    gap: 8,
  },
  formLabel: {
    color: colors.text,
    fontSize: 14,
    fontWeight: '700',
  },
  textInput: {
    backgroundColor: colors.surfaceSoft,
    borderColor: colors.border,
    borderRadius: 16,
    borderWidth: 1,
    color: colors.text,
    fontSize: 15,
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
  textArea: {
    backgroundColor: colors.surfaceSoft,
    borderColor: colors.border,
    borderRadius: 16,
    borderWidth: 1,
    color: colors.text,
    fontSize: 15,
    minHeight: 112,
    paddingHorizontal: 16,
    paddingVertical: 14,
    textAlignVertical: 'top',
  },
  phoneRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 10,
  },
  phoneInput: {
    flex: 1,
  },
  countryCodeChip: {
    alignItems: 'center',
    backgroundColor: colors.primarySoft,
    borderRadius: 14,
    justifyContent: 'center',
    minHeight: 50,
    paddingHorizontal: 14,
  },
  countryCodeChipText: {
    color: colors.primary,
    fontSize: 14,
    fontWeight: '800',
  },
  countryPickerShell: {
    backgroundColor: colors.surfaceSoft,
    borderColor: colors.border,
    borderRadius: 16,
    borderWidth: 1,
    overflow: 'hidden',
  },
  countryPickerButton: {
    paddingHorizontal: 16,
    paddingVertical: 14,
    width: '100%',
  },
  starPickerRow: {
    gap: 10,
  },
  starPickerHint: {
    color: colors.muted,
    fontSize: 13,
    lineHeight: 20,
  },
  countryPreview: {
    alignItems: 'center',
    backgroundColor: colors.surfaceSoft,
    borderRadius: 16,
    flexDirection: 'row',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  countryPreviewFlag: {
    fontSize: 22,
  },
  countryPreviewText: {
    color: colors.text,
    fontSize: 14,
    fontWeight: '700',
  },
  infoBanner: {
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderRadius: 18,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 12,
    padding: 14,
  },
  infoBannerBody: {
    flex: 1,
    gap: 2,
  },
  infoBannerTitle: {
    color: colors.text,
    fontSize: 14,
    fontWeight: '800',
  },
  infoBannerText: {
    color: colors.muted,
    fontSize: 13,
    lineHeight: 20,
  },
  errorText: {
    color: colors.danger,
    fontSize: 13,
    fontWeight: '700',
  },
  authActionRow: {
    alignItems: 'flex-end',
  },
  authInlineLinkButton: {
    alignSelf: 'flex-end',
    paddingVertical: 4,
  },
  authInlineLink: {
    color: colors.primary,
    fontSize: 13,
    fontWeight: '800',
  },
  profileChip: {
    alignItems: 'center',
    backgroundColor: colors.surfaceSoft,
    borderRadius: 18,
    flexDirection: 'row',
    gap: 12,
    padding: 14,
  },
  profileChipFlag: {
    fontSize: 28,
  },
  profileChipCopy: {
    flex: 1,
    gap: 2,
  },
  profileChipName: {
    color: colors.text,
    fontSize: 16,
    fontWeight: '800',
  },
  profileChipMeta: {
    color: colors.muted,
    fontSize: 13,
  },
  codeCard: {
    alignItems: 'center',
    backgroundColor: colors.navy,
    borderRadius: 18,
    gap: 6,
    padding: 18,
  },
  codeCardLabel: {
    color: 'rgba(255,255,255,0.7)',
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 1,
    textTransform: 'uppercase',
  },
  codeCardValue: {
    color: colors.white,
    fontSize: 30,
    fontWeight: '800',
    letterSpacing: 4,
  },
  screenShell: {
    flex: 1,
    backgroundColor: colors.page,
  },
  screenContent: {
    padding: 16,
    paddingBottom: 28,
  },
  screenContentWide: {
    paddingHorizontal: 24,
  },
  dashboardAppBar: {
    alignItems: 'center',
    backgroundColor: 'rgba(15, 23, 42, 0.96)',
    borderBottomColor: 'rgba(255, 255, 255, 0.08)',
    borderBottomWidth: 1,
    flexDirection: 'row',
    justifyContent: 'space-between',
    left: 0,
    paddingHorizontal: 16,
    paddingVertical: 12,
    position: 'absolute',
    right: 0,
    top: 0,
    zIndex: 20,
  },
  dashboardScrollContent: {
    paddingTop: 92,
  },
  maxWidth: {
    alignSelf: 'center',
    maxWidth: 1120,
    width: '100%',
  },
  twoColumnShell: {
    gap: 16,
  },
  heroCard: {
    borderRadius: 30,
    gap: 20,
    padding: 20,
  },
  heroTopRow: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  brandRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 8,
  },
  brandText: {
    color: colors.white,
    fontSize: 16,
    fontWeight: '800',
    letterSpacing: 0.2,
  },
  heroActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  heroBody: {
    gap: 14,
  },
  heroBodyWide: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 20,
  },
  heroCopy: {
    flex: 1,
    gap: 10,
  },
  heroEyebrow: {
    color: 'rgba(255,255,255,0.7)',
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 1.2,
    textTransform: 'uppercase',
  },
  heroTitle: {
    color: colors.white,
    fontSize: 30,
    fontWeight: '800',
    lineHeight: 36,
  },
  heroSubtitle: {
    color: 'rgba(255,255,255,0.86)',
    fontSize: 15,
    lineHeight: 24,
  },
  heroFooterRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
    marginTop: 4,
  },
  heroMetaCard: {
    backgroundColor: 'rgba(255,255,255,0.1)',
    borderRadius: 18,
    minWidth: 150,
    padding: 14,
  },
  heroMetaLabel: {
    color: 'rgba(255,255,255,0.7)',
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.8,
    textTransform: 'uppercase',
  },
  heroMetaValue: {
    color: colors.white,
    fontSize: 15,
    fontWeight: '800',
    marginTop: 6,
  },
  heroProfileCard: {
    alignItems: 'center',
    alignSelf: 'stretch',
    backgroundColor: 'rgba(255,255,255,0.1)',
    borderRadius: 20,
    justifyContent: 'center',
    minWidth: 220,
    padding: 18,
  },
  heroProfileAvatar: {
    alignItems: 'center',
    backgroundColor: 'rgba(255,255,255,0.16)',
    borderRadius: 999,
    height: 68,
    justifyContent: 'center',
    marginBottom: 10,
    width: 68,
  },
  heroProfileAvatarText: {
    fontSize: 30,
  },
  heroProfileName: {
    color: colors.white,
    fontSize: 18,
    fontWeight: '800',
  },
  heroProfileCountry: {
    color: 'rgba(255,255,255,0.82)',
    fontSize: 13,
    marginTop: 4,
  },
  heroProfileSession: {
    color: 'rgba(255,255,255,0.72)',
    fontSize: 12,
    marginTop: 8,
    textAlign: 'center',
  },
  statsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
    marginTop: 16,
  },
  statsGridWide: {
    gap: 14,
  },
  statCard: {
    backgroundColor: colors.surface,
    borderRadius: 20,
    borderWidth: 1,
    flexGrow: 1,
    flexBasis: '31%',
    gap: 8,
    minWidth: 160,
    padding: 16,
  },
  statDefault: {
    borderColor: colors.border,
  },
  statDanger: {
    backgroundColor: colors.dangerSoft,
    borderColor: '#FECACA',
  },
  statWarning: {
    backgroundColor: colors.warningSoft,
    borderColor: '#FCD34D',
  },
  statLabel: {
    color: colors.muted,
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 0.6,
    textTransform: 'uppercase',
  },
  statValue: {
    color: colors.text,
    fontSize: 22,
    fontWeight: '800',
  },
  statHint: {
    color: colors.muted,
    fontSize: 13,
  },
  actionGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
    marginTop: 16,
  },
  actionGridWide: {
    gap: 14,
  },
  actionCard: {
    alignItems: 'stretch',
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderRadius: 20,
    borderWidth: 1,
    flexBasis: '48%',
    flexDirection: 'column',
    gap: 12,
    padding: 16,
  },
  actionHeaderRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 12,
  },
  actionIcon: {
    alignItems: 'center',
    backgroundColor: colors.primarySoft,
    borderRadius: 16,
    height: 54,
    justifyContent: 'center',
    width: 54,
  },
  actionCopy: {
    flex: 1,
    gap: 4,
  },
  actionTitle: {
    color: colors.text,
    fontSize: 16,
    fontWeight: '800',
    flex: 1,
    lineHeight: 22,
  },
  actionSubtitle: {
    color: colors.muted,
    fontSize: 13,
    lineHeight: 19,
  },
  sectionCard: {
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderRadius: 24,
    borderWidth: 1,
    gap: 16,
    marginTop: 16,
    padding: 18,
  },
  columnSplitCard: {
    flexBasis: '49%',
  },
  sectionHeader: {
    alignItems: 'center',
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    gap: 12,
  },
  searchBox: {
    alignItems: 'center',
    backgroundColor: colors.surfaceSoft,
    borderColor: colors.border,
    borderRadius: 16,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  searchInput: {
    color: colors.text,
    flex: 1,
    fontSize: 15,
    paddingVertical: 0,
  },
  helperText: {
    color: colors.muted,
    fontSize: 12,
    lineHeight: 18,
  },
  lookupInputRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 10,
  },
  lookupInlineInput: {
    flex: 1,
  },
  lookupActionRow: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'flex-end',
  },
  lookupSearchButton: {
    alignItems: 'center',
    alignSelf: 'flex-start',
    backgroundColor: colors.primary,
    borderRadius: 16,
    flexDirection: 'row',
    gap: 8,
    minHeight: 50,
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
  lookupSearchButtonText: {
    color: colors.white,
    fontSize: 14,
    fontWeight: '800',
  },
  lookupSearchIconButton: {
    alignItems: 'center',
    alignSelf: 'stretch',
    backgroundColor: colors.primary,
    borderRadius: 16,
    justifyContent: 'center',
    minHeight: 50,
    width: 52,
  },
  multiLineInput: {
    minHeight: 112,
    textAlignVertical: 'top',
  },
  shortcutRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  shortcutChip: {
    backgroundColor: colors.primarySoft,
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  shortcutChipText: {
    color: colors.primary,
    fontSize: 13,
    fontWeight: '800',
  },
  listStack: {
    gap: 12,
  },
  reportCard: {
    backgroundColor: colors.surfaceSoft,
    borderColor: colors.border,
    borderRadius: 20,
    borderWidth: 1,
    gap: 10,
    overflow: 'hidden',
    padding: 16,
    paddingBottom: 18,
  },
  reportTopRow: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  reportTypePill: {
    backgroundColor: colors.surface,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  reportTypePillText: {
    color: colors.text,
    fontSize: 12,
    fontWeight: '800',
  },
  reportTitle: {
    color: colors.text,
    fontSize: 18,
    fontWeight: '800',
    lineHeight: 24,
  },
  reportSubject: {
    color: colors.primary,
    fontSize: 14,
    fontWeight: '700',
  },
  reportSummary: {
    color: colors.muted,
    fontSize: 14,
    lineHeight: 22,
  },
  reportRatingRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 10,
  },
  reportRatingText: {
    color: colors.muted,
    fontSize: 12,
    fontWeight: '700',
  },
  starDisplayRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 2,
  },
  starInputRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 8,
  },
  starButton: {
    alignItems: 'center',
    backgroundColor: colors.surfaceSoft,
    borderColor: colors.border,
    borderRadius: 14,
    borderWidth: 1,
    height: 40,
    justifyContent: 'center',
    width: 40,
  },
  starButtonActive: {
    backgroundColor: colors.primarySoft,
    borderColor: colors.primary,
  },
  reportMetaRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
  },
  reportMetaText: {
    color: colors.text,
    fontSize: 12,
    fontWeight: '700',
  },
  reportAccentBar: {
    borderRadius: 999,
    height: 4,
    marginTop: 2,
    width: 72,
  },
  riskPill: {
    borderRadius: 999,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  riskPillText: {
    fontSize: 12,
    fontWeight: '800',
  },
  analysisCard: {
    backgroundColor: colors.surfaceSoft,
    borderColor: colors.border,
    borderRadius: 20,
    borderWidth: 1,
    gap: 14,
    padding: 16,
  },
  analysisTopRow: {
    alignItems: 'flex-start',
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 12,
  },
  analysisLabel: {
    color: colors.muted,
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 0.8,
    textTransform: 'uppercase',
  },
  analysisScore: {
    color: colors.text,
    fontSize: 34,
    fontWeight: '800',
    lineHeight: 40,
  },
  aiUnavailablePill: {
    alignSelf: 'flex-start',
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderRadius: 999,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  aiUnavailablePillText: {
    color: colors.text,
    fontSize: 12,
    fontWeight: '800',
  },
  analysisSummary: {
    color: colors.text,
    fontSize: 14,
    lineHeight: 22,
  },
  signalList: {
    gap: 10,
  },
  signalRow: {
    alignItems: 'flex-start',
    flexDirection: 'row',
    gap: 10,
  },
  signalDot: {
    backgroundColor: colors.primary,
    borderRadius: 999,
    height: 8,
    marginTop: 6,
    width: 8,
  },
  signalText: {
    color: colors.text,
    flex: 1,
    fontSize: 13,
    lineHeight: 21,
  },
  stepList: {
    gap: 10,
  },
  stepRow: {
    alignItems: 'flex-start',
    flexDirection: 'row',
    gap: 10,
  },
  stepNumber: {
    alignItems: 'center',
    backgroundColor: colors.primary,
    borderRadius: 999,
    height: 24,
    justifyContent: 'center',
    width: 24,
  },
  stepNumberText: {
    color: colors.white,
    fontSize: 12,
    fontWeight: '800',
  },
  stepText: {
    color: colors.text,
    flex: 1,
    fontSize: 13,
    lineHeight: 21,
  },
  typeRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  typeChip: {
    alignItems: 'center',
    backgroundColor: colors.surfaceSoft,
    borderColor: colors.border,
    borderRadius: 999,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  typeChipActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  typeChipText: {
    color: colors.text,
    fontSize: 13,
    fontWeight: '800',
  },
  typeChipTextActive: {
    color: colors.white,
  },
  emptyState: {
    alignItems: 'center',
    backgroundColor: colors.surfaceSoft,
    borderColor: colors.border,
    borderRadius: 20,
    borderWidth: 1,
    gap: 10,
    padding: 20,
  },
  emptyStateTitle: {
    color: colors.text,
    fontSize: 16,
    fontWeight: '800',
  },
  emptyStateText: {
    color: colors.muted,
    fontSize: 13,
    lineHeight: 20,
    textAlign: 'center',
  },
  evidenceRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 12,
  },
  evidenceLabel: {
    color: colors.primary,
    fontSize: 13,
    fontWeight: '700',
  },
  evidencePreview: {
    borderRadius: 18,
    height: 220,
    width: '100%',
  },
  detailHero: {
    borderRadius: 24,
    gap: 14,
    marginTop: 16,
    padding: 18,
  },
  detailHeroTop: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  detailHeroRatingBlock: {
    gap: 6,
  },
  detailHeroScore: {
    color: colors.white,
    fontSize: 32,
    fontWeight: '800',
  },
  detailHeroSummary: {
    color: 'rgba(255,255,255,0.88)',
    fontSize: 15,
    lineHeight: 24,
  },
  detailMetaRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
  },
  detailMeta: {
    backgroundColor: colors.surfaceSoft,
    borderColor: colors.border,
    borderRadius: 16,
    borderWidth: 1,
    gap: 6,
    minWidth: 140,
    padding: 14,
  },
  detailMetaLabel: {
    color: colors.muted,
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.8,
    textTransform: 'uppercase',
  },
  detailMetaValue: {
    color: colors.text,
    fontSize: 13,
    fontWeight: '700',
    lineHeight: 20,
  },
  detailInfoGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
  },
  detailNote: {
    color: colors.text,
    fontSize: 14,
    lineHeight: 22,
  },
  detailMessage: {
    color: colors.muted,
    fontSize: 14,
    lineHeight: 22,
  },
  communityActionButton: {
    alignItems: 'center',
    alignSelf: 'flex-start',
    backgroundColor: colors.primary,
    borderRadius: 999,
    flexDirection: 'row',
    gap: 8,
    minHeight: 40,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  communityActionButtonText: {
    color: colors.white,
    fontSize: 13,
    fontWeight: '800',
  },
  communityPreviewCard: {
    backgroundColor: colors.surfaceSoft,
    borderColor: colors.border,
    borderRadius: 18,
    borderWidth: 1,
    gap: 10,
    padding: 14,
  },
  communityPreviewTopRow: {
    alignItems: 'flex-start',
    flexDirection: 'row',
    gap: 10,
    justifyContent: 'space-between',
  },
  communityPreviewCopy: {
    flex: 1,
    gap: 2,
  },
  communityPreviewName: {
    color: colors.text,
    fontSize: 15,
    fontWeight: '800',
  },
  communityPreviewMeta: {
    color: colors.muted,
    fontSize: 12,
    fontWeight: '600',
  },
  communityPreviewText: {
    color: colors.text,
    fontSize: 13,
    lineHeight: 20,
  },
  communityRatingRow: {
    alignItems: 'center',
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  communityRatingText: {
    color: colors.muted,
    fontSize: 12,
    fontWeight: '700',
  },
  modalBackdrop: {
    alignItems: 'center',
    backgroundColor: 'rgba(15,23,42,0.72)',
    flex: 1,
    justifyContent: 'center',
    padding: 16,
  },
  modalCard: {
    backgroundColor: colors.surface,
    borderRadius: 28,
    elevation: 6,
    maxHeight: '90%',
    padding: 18,
    shadowColor: colors.navy,
    shadowOffset: { width: 0, height: 12 },
    shadowOpacity: 0.24,
    shadowRadius: 24,
    width: '100%',
  },
  modalHeader: {
    alignItems: 'flex-start',
    flexDirection: 'row',
    gap: 12,
    justifyContent: 'space-between',
    marginBottom: 14,
  },
  modalHeaderCopy: {
    flex: 1,
    gap: 4,
  },
  modalEyebrow: {
    color: colors.primary,
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1,
    textTransform: 'uppercase',
  },
  modalTitle: {
    color: colors.text,
    fontSize: 21,
    fontWeight: '800',
    lineHeight: 28,
  },
  modalSubtitle: {
    color: colors.muted,
    fontSize: 13,
    lineHeight: 20,
  },
  modalCloseButton: {
    alignItems: 'center',
    backgroundColor: colors.surfaceSoft,
    borderColor: colors.border,
    borderRadius: 999,
    borderWidth: 1,
    height: 40,
    justifyContent: 'center',
    width: 40,
  },
  otpModalShell: {
    flex: 1,
    justifyContent: 'center',
    width: '100%',
  },
  otpModalCard: {
    backgroundColor: colors.surface,
    borderRadius: 28,
    gap: 16,
    padding: 18,
    width: '100%',
  },
  otpModalHeader: {
    alignItems: 'flex-start',
    flexDirection: 'row',
    gap: 12,
    justifyContent: 'space-between',
  },
  otpModalHeaderCopy: {
    flex: 1,
    gap: 6,
  },
  codeHintCard: {
    backgroundColor: colors.navy,
    borderRadius: 18,
    gap: 6,
    padding: 16,
  },
  codeHintValue: {
    color: colors.white,
    fontSize: 28,
    fontWeight: '800',
    letterSpacing: 3,
  },
  codeHintText: {
    color: 'rgba(255,255,255,0.78)',
    fontSize: 12,
    lineHeight: 18,
  },
  modalScroll: {
    maxHeight: '100%',
  },
  modalScrollContent: {
    gap: 12,
    paddingBottom: 4,
  },
  modalCommentCard: {
    backgroundColor: colors.surfaceSoft,
    borderColor: colors.border,
    borderRadius: 20,
    borderWidth: 1,
    gap: 10,
    padding: 14,
  },
  modalCommentTopRow: {
    alignItems: 'flex-start',
    flexDirection: 'row',
    gap: 10,
    justifyContent: 'space-between',
  },
  modalCommentCopy: {
    flex: 1,
    gap: 2,
  },
  modalCommentName: {
    color: colors.text,
    fontSize: 15,
    fontWeight: '800',
  },
  modalCommentMeta: {
    color: colors.muted,
    fontSize: 12,
    fontWeight: '600',
  },
  modalCommentText: {
    color: colors.text,
    fontSize: 13,
    lineHeight: 20,
  },
  modalCommentSummary: {
    color: colors.primary,
    fontSize: 13,
    fontWeight: '700',
    lineHeight: 20,
  },
  profileHeader: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 14,
  },
  profileAvatar: {
    alignItems: 'center',
    backgroundColor: colors.primarySoft,
    borderRadius: 22,
    height: 68,
    justifyContent: 'center',
    width: 68,
  },
  profileAvatarText: {
    fontSize: 30,
  },
  profileHeaderCopy: {
    flex: 1,
    gap: 4,
  },
  screenHeader: {
    gap: 14,
  },
  backButton: {
    alignSelf: 'flex-start',
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderRadius: 999,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  backButtonText: {
    color: colors.text,
    fontSize: 13,
    fontWeight: '800',
  },
  screenHeaderCopy: {
    gap: 6,
  },
  detailText: {
    color: colors.text,
  },
});

export { SplashScreen, ToastHost, AuthFlow, MainApp, createSessionToken };
