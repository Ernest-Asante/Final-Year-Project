import {
  addDoc,
  collection,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
} from 'firebase/firestore';
import { getDownloadURL, ref, uploadBytes } from 'firebase/storage';
import { db, isFirebaseConfigured, storage } from '../config/firebaseConfig';
import {
  formatAverageRating,
  getCountryName,
  getRelativeTimeLabel,
  normalizeHandle,
  normalizePhoneDigits,
  normalizeSenderId,
  normalizeStarRating,
  ratingToRiskLevel,
  uniqueValues,
} from './reportUtils';

const REPORTS_COLLECTION = 'reports';
const AI_REVIEW_PLACEHOLDER = "AI not integrated yet, so I can't give a review.";

export function getDataSourceMode() {
  return isFirebaseConfigured() ? 'firebase' : 'unconfigured';
}

export async function ensureSeedReports() {
  return {
    mode: getDataSourceMode(),
    seeded: false,
  };
}

export function subscribeToReports(onValue, onError) {
  if (!isFirebaseConfigured()) {
    onValue([], { mode: 'unconfigured' });
    onError?.(new Error('Firebase is not configured.'));
    return () => {};
  }

  const reportsQuery = query(collection(db, REPORTS_COLLECTION), orderBy('createdAtIso', 'desc'));

  return onSnapshot(
    reportsQuery,
    (snapshot) => {
      onValue(
        sortReports(snapshot.docs.map((doc) => normalizeReport({ id: doc.id, ...doc.data() }))),
        { mode: 'firebase' }
      );
    },
    (error) => {
      onError?.(error);
    }
  );
}

export async function createReport({ form, reporterProfile }) {
  if (!isFirebaseConfigured()) {
    console.error('[reportRepository.createReport] Firebase is not configured.', {
      reportType: form?.reportType,
      subjectValue: form?.subjectValue,
    });
    throw new Error('Firebase is not configured.');
  }

  const draftRecord = buildReportRecord({ form, reporterProfile });

  console.log('[reportRepository.createReport] Building report record', {
    reportType: draftRecord.reportType,
    subjectKey: draftRecord.subjectKey,
    subjectValue: draftRecord.subjectValue,
    reporterId: draftRecord.reporterId || '',
    hasEvidence: Boolean(draftRecord.evidence?.localUri),
  });

  try {
    const evidence = draftRecord.evidence?.localUri
      ? await uploadEvidence({
          evidenceUri: draftRecord.evidence.localUri,
          subjectKey: draftRecord.subjectKey,
        })
      : null;

    const payload = {
      ...draftRecord,
      evidence,
      createdAt: serverTimestamp(),
    };

    const docRef = await addDoc(collection(db, REPORTS_COLLECTION), payload);

    console.log('[reportRepository.createReport] Report saved', {
      id: docRef.id,
      subjectKey: draftRecord.subjectKey,
      reportType: draftRecord.reportType,
    });

    return normalizeReport({
      id: docRef.id,
      ...draftRecord,
      evidence,
    });
  } catch (error) {
    console.error('[reportRepository.createReport] Save failed', {
      reportType: draftRecord.reportType,
      subjectKey: draftRecord.subjectKey,
      error,
    });
    throw error;
  }
}

export async function createComplaint(args) {
  return createReport(args);
}

export function searchReports(reports = [], queryValue = '') {
  const normalizedQuery = queryValue.trim().toLowerCase();

  if (!normalizedQuery) {
    return sortReports(reports);
  }

  return sortReports(
    reports.filter((report) => {
      const fields = [
        report.title,
        report.subjectValue,
        report.subjectLabel,
        report.note,
        report.message,
        report.reporterName,
        report.location,
        report.platform,
        report.aiSummary,
        ...(report.channels || []),
      ];

      return fields.some((field) => `${field || ''}`.toLowerCase().includes(normalizedQuery));
    })
  );
}

export function findMatchingReports(reportType, value, reports = []) {
  if (!value) {
    return [];
  }

  const normalizedValue = getNormalizedSubjectValue(reportType, value);

  return sortReports(
    reports.filter((report) => {
      if (report.reportType !== reportType) {
        return false;
      }

      return getNormalizedSubjectValue(reportType, report.subjectValue) === normalizedValue;
    })
  );
}

export function matchReportsByType(reportType, value, reports = []) {
  return findMatchingReports(reportType, value, reports);
}

export function getSubjectReports(subjectKey, reports = []) {
  return sortReports(
    reports.filter((report) => report.subjectKey === subjectKey).map((report) => normalizeReport(report))
  );
}

export function getSubjectSummary(subjectKey, reports = []) {
  const subjectReports = getSubjectReports(subjectKey, reports);

  if (!subjectReports.length) {
    return null;
  }

  return buildSubjectSummary(subjectReports);
}

export function buildHotspotCards(reports = []) {
  return Object.values(groupReportsBySubject(reports))
    .map((subjectReports) => buildSubjectSummary(subjectReports))
    .sort((left, right) => {
      if (right.reportCount !== left.reportCount) {
        return right.reportCount - left.reportCount;
      }

      return new Date(right.latestCreatedAt).getTime() - new Date(left.latestCreatedAt).getTime();
    });
}

export function sortReports(reports = []) {
  return [...reports].sort(
    (left, right) =>
      new Date(right.createdAtIso || right.createdAt || 0).getTime() -
      new Date(left.createdAtIso || left.createdAt || 0).getTime()
  );
}

function buildReportRecord({ form, reporterProfile }) {
  const createdAtIso = new Date().toISOString();
  const reportType = form.reportType;
  const subjectValue = getSubjectValue(reportType, form);
  const normalizedSubjectValue = getNormalizedSubjectValue(reportType, subjectValue);
  const subjectLabel = getSubjectLabel(reportType, subjectValue);
  const rating = normalizeStarRating(form.rating, 3);
  const title = getTitleForComplaint(form, subjectLabel);
  const channels = uniqueValues(getChannelsForType(reportType, form.platform));

  return normalizeReport({
    reportType,
    subjectKey: `${reportType}:${normalizedSubjectValue}`,
    subjectValue,
    subjectLabel,
    title,
    location: reporterProfile?.country?.name || getCountryName(reporterProfile?.country) || 'Unknown',
    channels,
    note: `${form.note || ''}`.trim(),
    message: reportType === 'sms' ? `${form.message || ''}`.trim() : '',
    platform: `${form.platform || ''}`.trim(),
    rating,
    ratingAverage: rating,
    reporterName: `${reporterProfile?.fullName || ''}`.trim() || 'Anonymous reporter',
    reporterPhone: `${reporterProfile?.phoneNumber || ''}`.trim(),
    reporterPhoneDigits: normalizePhoneDigits(reporterProfile?.phoneNumber || ''),
    reporterId:
      reporterProfile?.authUid ||
      reporterProfile?.normalizedPhone ||
      normalizePhoneDigits(reporterProfile?.phoneNumber || ''),
    reporterCountryCode: reporterProfile?.country?.cca2 || '',
    reporterCountry: normalizeCountry(reporterProfile?.country),
    linkedSmsSenderId: reportType === 'sms' ? subjectValue.trim().toUpperCase() : '',
    linkedPhoneNumber: reportType === 'contact' ? subjectValue.trim() : '',
    linkedSocialHandle: reportType === 'social' ? normalizeHandle(subjectValue) : '',
    evidence: form.evidenceUri ? { localUri: form.evidenceUri } : null,
    aiSummary: AI_REVIEW_PLACEHOLDER,
    aiSignals: [],
    reviewSource: 'community',
    source: 'firestore',
    createdAtIso,
  });
}

async function uploadEvidence({ evidenceUri, subjectKey }) {
  try {
    console.log('[reportRepository.uploadEvidence] Uploading evidence', {
      subjectKey,
      hasUri: Boolean(evidenceUri),
    });

    const response = await fetch(evidenceUri);
    const fileBlob = await response.blob();
    const safeSubjectKey = subjectKey.replace(/[^a-z0-9:_-]/gi, '-');
    const storageRef = ref(storage, `report-evidence/${safeSubjectKey}/${Date.now()}.jpg`);

    await uploadBytes(storageRef, fileBlob, {
      contentType: fileBlob.type || 'image/jpeg',
    });

    const url = await getDownloadURL(storageRef);

    return {
      url,
      path: storageRef.fullPath,
    };
  } catch (error) {
    console.error('[reportRepository.uploadEvidence] Upload failed', {
      subjectKey,
      evidenceUri,
      error,
    });
    throw error;
  }
}

function normalizeReport(report) {
  const evidence = normalizeEvidence(report.evidence);
  const parsedRating = Number(report.rating);
  const parsedRatingAverage = Number(report.ratingAverage);
  const rating = Number.isFinite(parsedRating)
    ? normalizeStarRating(parsedRating, 3)
    : Number.isFinite(parsedRatingAverage)
      ? normalizeStarRating(parsedRatingAverage, 3)
      : 3;
  const ratingAverage = Number.isFinite(parsedRatingAverage) ? parsedRatingAverage : rating;
  const averageRiskScore = Math.max(0, Math.min(100, ratingAverage * 20));
  const riskLevel = report.riskLevel || ratingToRiskLevel(ratingAverage);

  return {
    ...report,
    subjectLabel: report.subjectLabel || report.subjectValue || '',
    reporterCountry: normalizeCountry(report.reporterCountry),
    channels: Array.isArray(report.channels) ? report.channels : [],
    aiSignals: normalizeSignals(report.aiSignals),
    aiSummary: report.aiSummary || AI_REVIEW_PLACEHOLDER,
    evidence,
    createdAtIso: getCreatedAtIso(report),
    rating,
    ratingAverage,
    averageRating: ratingAverage,
    riskScore: Number.isFinite(report.riskScore) ? report.riskScore : averageRiskScore,
    riskLevel,
    reviewSource: report.reviewSource || 'community',
  };
}

function buildSubjectSummary(reports) {
  const sortedReports = sortReports(reports);
  const latestReport = sortedReports[0];
  const ratingAverage = roundToOneDecimal(
    sortedReports.reduce(
      (total, report) =>
        total + normalizeStarRating(report.ratingAverage ?? report.rating, 3),
      0
    ) /
      Math.max(1, sortedReports.length)
  );
  const riskScore = Math.round(ratingAverage * 20);

  return {
    subjectKey: latestReport.subjectKey,
    reportType: latestReport.reportType,
    title: latestReport.title || latestReport.subjectLabel,
    subjectLabel: latestReport.subjectLabel,
    summary: AI_REVIEW_PLACEHOLDER,
    ratingAverage,
    averageRating: ratingAverage,
    ratingLabel: formatAverageRating(ratingAverage),
    riskScore,
    riskLevel: ratingToRiskLevel(ratingAverage),
    reportCount: sortedReports.length,
    complaintCount: sortedReports.length,
    channels: uniqueValues(sortedReports.flatMap((report) => report.channels || [])),
    location: latestReport.location || latestReport.reporterCountry?.name || 'Unknown location',
    latestCreatedAt: latestReport.createdAtIso,
    lastReportedLabel: getRelativeTimeLabel(latestReport.createdAtIso),
    linkedPhoneNumber: latestReport.linkedPhoneNumber || '',
    linkedSmsSenderId: latestReport.linkedSmsSenderId || '',
    linkedSocialHandle: latestReport.linkedSocialHandle || '',
    latestEvidence: latestReport.evidence || null,
    latestRating: latestReport.rating,
    reviewPreview: latestReport.note || latestReport.message || AI_REVIEW_PLACEHOLDER,
    latestReport,
  };
}

function groupReportsBySubject(reports) {
  return sortReports(reports).reduce((accumulator, report) => {
    const normalizedReport = normalizeReport(report);
    const subjectKey = normalizedReport.subjectKey;

    if (!accumulator[subjectKey]) {
      accumulator[subjectKey] = [];
    }

    accumulator[subjectKey].push(normalizedReport);
    return accumulator;
  }, {});
}

function normalizeCountry(country) {
  if (!country?.cca2 && !country?.name) {
    return null;
  }

  return {
    cca2: country.cca2 || '',
    name: getCountryName(country),
  };
}

function normalizeEvidence(evidence) {
  if (!evidence) {
    return null;
  }

  if (typeof evidence === 'string') {
    return { url: evidence };
  }

  return evidence;
}

function getCreatedAtIso(report) {
  if (typeof report.createdAtIso === 'string' && report.createdAtIso.length) {
    return report.createdAtIso;
  }

  if (typeof report.createdAt === 'string' && report.createdAt.length) {
    return report.createdAt;
  }

  if (report.createdAt?.toDate) {
    return report.createdAt.toDate().toISOString();
  }

  return new Date().toISOString();
}

function getSubjectValue(reportType, form) {
  const fallbackValue = `${form.subjectValue || ''}`.trim();

  if (reportType === 'sms') {
    return `${form.senderId || fallbackValue || ''}`.trim().toUpperCase();
  }

  if (reportType === 'contact') {
    return `${form.phoneNumber || fallbackValue || ''}`.trim();
  }

  return normalizeHandle(form.socialHandle || fallbackValue);
}

function getSubjectLabel(reportType, subjectValue) {
  if (reportType === 'sms') {
    return `${subjectValue || ''}`.trim().toUpperCase();
  }

  return `${subjectValue || ''}`.trim();
}

function getNormalizedSubjectValue(reportType, value) {
  if (reportType === 'sms') {
    return normalizeSenderId(value);
  }

  if (reportType === 'contact') {
    return normalizePhoneDigits(value);
  }

  return normalizeHandle(value);
}

function getChannelsForType(reportType, platform) {
  if (reportType === 'sms') {
    return ['SMS'];
  }

  if (reportType === 'contact') {
    return ['Phone'];
  }

  return `${platform || ''}`.trim() ? [`${platform || ''}`.trim()] : ['Social media'];
}

function getTitleForComplaint(form, subjectLabel) {
  if (form.reportType === 'sms') {
    return `SMS review for ${subjectLabel}`;
  }

  if (form.reportType === 'contact') {
    return `Phone review for ${subjectLabel}`;
  }

  return `Handle review for ${subjectLabel}`;
}

function roundToOneDecimal(value) {
  return Math.round(Number(value || 0) * 10) / 10;
}

function normalizeSignals(signals) {
  if (!Array.isArray(signals) || !signals.length) {
    return [];
  }

  return signals
    .map((signal) => `${signal || ''}`.trim())
    .filter((signal) => signal && signal !== AI_REVIEW_PLACEHOLDER);
}
