import { findMatchingReports, searchReports, sortReports } from './reportRepository';
import {
  getRelativeTimeLabel,
  normalizeHandle,
  normalizePhoneDigits,
  normalizeSenderId,
  normalizeStarRating,
  ratingToRiskLevel,
} from './reportUtils';

export const AI_NOT_READY_MESSAGE = "AI not integrated yet, so I can't give a review.";

export const riskPalette = {
  low: {
    label: 'Low risk',
    accent: '#16A34A',
    soft: '#DCFCE7',
    border: '#86EFAC',
    text: '#166534',
    summary: 'Community ratings look calmer, but you should still verify through a trusted channel.',
  },
  medium: {
    label: 'Needs a closer look',
    accent: '#F59E0B',
    soft: '#FEF3C7',
    border: '#FCD34D',
    text: '#92400E',
    summary: 'The community picture is mixed. Check the details before you trust it.',
  },
  high: {
    label: 'High risk',
    accent: '#EF4444',
    soft: '#FEE2E2',
    border: '#FCA5A5',
    text: '#991B1B',
    summary: 'Community ratings point to caution. Verify everything through an official source.',
  },
};

export function analyzeReportDraft({ reportType, subjectValue }) {
  return {
    score: null,
    riskLevel: 'medium',
    headline: 'AI not integrated',
    summary: AI_NOT_READY_MESSAGE,
    signals: [],
    nextSteps: [],
    matchedReports: findMatchingReports(reportType, subjectValue, []),
  };
}

export function buildLocalReport({
  profile,
  reportType,
  subjectValue,
  note,
  message,
  platform,
  evidenceUri,
  rating = 3,
}) {
  const createdAtIso = new Date().toISOString();
  const normalizedRating = normalizeStarRating(rating, 3);
  const normalizedValue = getNormalizedSubjectValue(reportType, subjectValue);
  const subjectLabel = getSubjectLabel(reportType, subjectValue);

  return {
    id: `draft-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`,
    reportType,
    subjectKey: `${reportType}:${normalizedValue}`,
    subjectValue: `${subjectValue || ''}`.trim(),
    subjectLabel,
    title: getReportTitle(reportType, subjectLabel),
    location: profile?.country?.name || 'Unknown location',
    channels: getChannelsForType(reportType, platform),
    note: `${note || ''}`.trim(),
    message: `${message || ''}`.trim(),
    rating: normalizedRating,
    ratingAverage: normalizedRating,
    riskLevel: ratingToRiskLevel(normalizedRating),
    riskScore: normalizedRating * 20,
    aiSummary: AI_NOT_READY_MESSAGE,
    aiSignals: [],
    reporterName: profile?.fullName?.trim() || 'Anonymous reporter',
    reporterPhone: profile?.phoneNumber?.trim() || '',
    reporterCountry: profile?.country || null,
    evidence: evidenceUri ? { localUri: evidenceUri } : null,
    createdAtIso,
    source: 'preview',
  };
}

export function getReportTypeLabel(reportType) {
  if (reportType === 'contact') {
    return 'Phone';
  }

  if (reportType === 'social') {
    return 'Handle';
  }

  return 'SMS';
}

export function formatRelativeCreatedAt(value) {
  return getRelativeTimeLabel(value);
}

export { findMatchingReports, searchReports, sortReports };

function getChannelsForType(reportType, platform) {
  if (reportType === 'sms') {
    return ['SMS'];
  }

  if (reportType === 'contact') {
    return ['Phone'];
  }

  return `${platform || ''}`.trim() ? [`${platform || ''}`.trim()] : ['Social media'];
}

function getReportTitle(reportType, subjectLabel) {
  if (reportType === 'contact') {
    return `Phone review for ${subjectLabel}`;
  }

  if (reportType === 'social') {
    return `Handle review for ${subjectLabel}`;
  }

  return `SMS review for ${subjectLabel}`;
}

function getSubjectLabel(reportType, subjectValue) {
  if (reportType === 'social') {
    return normalizeHandle(subjectValue);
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
