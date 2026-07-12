import { matchReportsByType } from './reportRepository';
import { AI_NOT_READY_MESSAGE } from './localAi';
import {
  clamp,
  getCountryOriginFromPhone,
  getRelativeTimeLabel,
  normalizeHandle,
  normalizePhoneDigits,
  normalizeSenderId,
  toRiskLevel,
  uniqueValues,
} from './reportUtils';

const trustedOrganizations = [
  {
    brand: 'MTN',
    keywords: ['MTN', 'MOMO', 'MOMOAPP', 'MOBILEMONEY'],
    officialSenderIds: ['MTN', 'MOMO', 'MTNMOMO'],
    sensitiveInfoLabel: 'MTN does not request your MoMo PIN or OTP through SMS.',
  },
  {
    brand: 'Vodafone',
    keywords: ['VODAFONE', 'TELECEL', 'VODA'],
    officialSenderIds: ['VODAFONE', 'TELECEL'],
    sensitiveInfoLabel:
      'Telecom support should not ask for PIN codes or one-time passwords in SMS.',
  },
  {
    brand: 'Bank',
    keywords: ['BANK', 'ECOBANK', 'GCB', 'ABSA', 'UBA', 'ZENITH'],
    officialSenderIds: ['GCBALERT', 'ECOBANK', 'ABSABANK', 'UBA', 'ZENITH'],
    sensitiveInfoLabel: 'Banks do not ask customers to share OTP, PIN, or full card details by SMS.',
  },
  {
    brand: 'Courier',
    keywords: ['DHL', 'FEDEX', 'UPS', 'PARCEL', 'SHIP'],
    officialSenderIds: ['DHL', 'FEDEX', 'UPS'],
    sensitiveInfoLabel:
      'Delivery services do not unlock parcels by requesting OTP or wallet PINs.',
  },
];

export const riskCopy = {
  low: {
    label: 'Low risk',
    accent: '#2D8C6A',
    summary:
      'Few scam signals were detected, but the sender should still be verified independently.',
  },
  medium: {
    label: 'Medium risk',
    accent: '#D97706',
    summary: 'This result shows suspicious patterns and deserves a second look before acting.',
  },
  high: {
    label: 'High risk',
    accent: '#D9485F',
    summary: 'This strongly resembles social-engineering or impersonation behavior.',
  },
};

export function analyzeSmsSubmission(senderId, message, reports = []) {
  const normalizedSenderId = normalizeSenderId(senderId);
  const normalizedMessage = message.trim().toLowerCase();
  const matchedProfile = buildCommunityProfile('sms', senderId, reports);
  const signals = [];
  let score = matchedProfile ? Math.min(74, matchedProfile.averageScore + 14) : 91;

  const urgencyPattern =
    /\b(urgent|immediately|now|asap|today|final notice|suspend|blocked|expire|limited time)\b/i;
  const otpPattern = /\b(otp|one[- ]time password|pin code|pincode|pin|verification code)\b/i;
  const credentialPattern = /\b(password|cvv|card number|secret code)\b/i;
  const paymentPattern = /\b(pay|payment|fee|charge|deposit|refund|wallet|transfer)\b/i;
  const rewardPattern = /\b(win|winner|prize|bonus|airtime|gift)\b/i;
  const linkPattern = /(https?:\/\/|www\.|bit\.ly|tinyurl|shorturl|t\.co)/i;
  const responsePattern = /\b(reply|call|tap|click|open this link|confirm now)\b/i;

  if (urgencyPattern.test(message)) {
    score -= 14;
    signals.push('Urgency language appears designed to pressure fast action.');
  }

  if (otpPattern.test(message) || credentialPattern.test(message)) {
    score -= 28;
    signals.push('The message requests sensitive security information such as an OTP or PIN.');
  }

  if (paymentPattern.test(message)) {
    score -= 12;
    signals.push('Financial action is requested, which is common in scam and refund bait messages.');
  }

  if (rewardPattern.test(message)) {
    score -= 10;
    signals.push('Prize or reward language can be used to lure users into hurried responses.');
  }

  if (linkPattern.test(message)) {
    score -= 16;
    signals.push('A link is present, which increases phishing risk when the sender is unverified.');
  }

  if (responsePattern.test(message)) {
    score -= 8;
    signals.push('The sender is pushing for a direct response, click, or callback.');
  }

  const possibleImpersonation = trustedOrganizations.find((entry) =>
    entry.keywords.some(
      (keyword) =>
        normalizedSenderId.includes(keyword) || normalizedMessage.includes(keyword.toLowerCase())
    )
  );

  let impersonationFinding = null;

  if (possibleImpersonation) {
    const isOfficialSender = possibleImpersonation.officialSenderIds.includes(normalizedSenderId);
    const asksForSensitiveInfo = otpPattern.test(message) || credentialPattern.test(message);

    if (!isOfficialSender) {
      score -= asksForSensitiveInfo ? 24 : 14;
      impersonationFinding = `Possible ${possibleImpersonation.brand} impersonation. The sender ID does not match the official patterns we expect.`;
      signals.push(impersonationFinding);
    }

    if (asksForSensitiveInfo) {
      signals.push(possibleImpersonation.sensitiveInfoLabel);
    }
  }

  if (matchedProfile) {
    score = Math.min(score, matchedProfile.averageScore);
    signals.push(
      `Community records already contain ${matchedProfile.reportCount} report${
        matchedProfile.reportCount === 1 ? '' : 's'
      } for this sender ID.`
    );
  }

  score = clamp(score, 4, 98);

  const riskLevel = toRiskLevel(score);
  const nextSteps = [
    'Do not share OTP, PIN, password, or card details through SMS.',
    'Verify the request using an official phone number or app you already trust.',
    'Avoid opening links until the sender identity is confirmed.',
  ];

  if (impersonationFinding) {
    nextSteps.unshift('Treat this as a possible impersonation attempt until proven otherwise.');
  }

  return {
    score,
    riskLevel,
    headline: riskCopy[riskLevel].label,
    summary: riskCopy[riskLevel].summary,
    signals: signals.length ? signals : ['No major scam keywords were detected in this sample.'],
    impersonationFinding,
    matchedProfile,
    nextSteps,
  };
}

export function analyzePhoneSubmission(phoneNumber, reports = []) {
  const normalizedDigits = normalizePhoneDigits(phoneNumber);
  const matchedProfile = buildCommunityProfile('contact', phoneNumber, reports);
  const lookupNumber = matchedProfile?.subjectLabel || phoneNumber;
  const countryOrigin = getCountryOriginFromPhone(lookupNumber);
  const signals = [];
  let score = matchedProfile ? Math.min(76, matchedProfile.averageScore + 12) : 84;

  if (matchedProfile) {
    score = Math.min(score, matchedProfile.averageScore);
    signals.push(
      `This number appears in ${matchedProfile.reportCount} community report${
        matchedProfile.reportCount === 1 ? '' : 's'
      }.`
    );

    if (matchedProfile.reportCount >= 3) {
      score -= 10;
      signals.push('The report volume suggests repeat scam or abuse behavior.');
    }

    if (matchedProfile.linkedAliases.length) {
      signals.push(`Linked identities include ${matchedProfile.linkedAliases.join(', ')}.`);
    }

    signals.push(matchedProfile.complaintSummary);
  } else {
    signals.push('No complaint record was found for this number in the current dataset.');
  }

  if (!countryOrigin.cca2) {
    score -= 8;
    signals.push('The country of origin could not be inferred confidently from the dialing code.');
  } else {
    signals.push(`Dialing pattern points to ${countryOrigin.country} ${countryOrigin.flag}.`);
  }

  if (normalizedDigits.length < 8) {
    score -= 6;
    signals.push('The number looks incomplete, which makes verification harder.');
  }

  score = clamp(score, 8, 98);

  const riskLevel = toRiskLevel(score);

  return {
    score,
    riskLevel,
    headline: riskCopy[riskLevel].label,
    summary: riskCopy[riskLevel].summary,
    signals,
    matchedProfile,
    countryOrigin,
    recordStatus:
      matchedProfile?.reportCount > 0 ? 'Bad records found' : 'No bad records found',
    nextSteps: [
      'Do not trust payment, refund, or verification claims from an unknown caller without a separate check.',
      'Search for the number across trusted records or contact the organization through an official channel.',
      'Block and report the contact if the call or SMS asks for OTP, PIN, or urgent payment.',
    ],
  };
}

export function analyzeSocialHandleSubmission(handle, reports = []) {
  const normalizedHandle = normalizeHandle(handle);
  const matchedProfile = buildCommunityProfile('social', handle, reports);
  const signals = [];
  let score = matchedProfile ? Math.min(76, matchedProfile.averageScore + 12) : 86;
  const impersonationPattern = /(support|care|help|helpdesk|verify|official|service)/i;
  const brandPattern = /(mtn|bank|parcel|cash|hostel|delivery|momo)/i;

  if (impersonationPattern.test(normalizedHandle)) {
    score -= 12;
    signals.push('The handle uses support-style wording often seen in impersonation attempts.');
  }

  if (brandPattern.test(normalizedHandle)) {
    score -= 8;
    signals.push(
      'Brand or service keywords increase the chance that the account is posing as an institution.'
    );
  }

  if (matchedProfile) {
    score = Math.min(score, matchedProfile.averageScore);
    signals.push(
      `This handle appears in ${matchedProfile.reportCount} community report${
        matchedProfile.reportCount === 1 ? '' : 's'
      }.`
    );
    signals.push(`Common disguise: ${matchedProfile.impersonates}.`);
    signals.push(matchedProfile.complaintSummary);
  } else {
    signals.push('No complaint record was found for this handle in the current dataset.');
  }

  const linkedNumberDetails = matchedProfile?.linkedNumbers.map((number) => ({
    number,
    countryOrigin: getCountryOriginFromPhone(number),
  })) || [];

  score = clamp(score, 8, 98);

  const riskLevel = toRiskLevel(score);

  return {
    score,
    riskLevel,
    headline: riskCopy[riskLevel].label,
    summary: riskCopy[riskLevel].summary,
    signals,
    matchedProfile,
    linkedNumberDetails,
    nextSteps: [
      'Do not continue the conversation in direct messages if the account is requesting codes, payments, or urgent personal details.',
      'Compare the handle with the brand official page spelling before trusting it.',
      'Report the profile if it appears to be impersonating support, courier, or banking staff.',
    ],
  };
}

function buildCommunityProfile(reportType, value, reports) {
  const matchedReports = matchReportsByType(reportType, value, reports);

  if (!matchedReports.length) {
    return null;
  }

  const latestReport = matchedReports[0];
  const averageScore = Math.round(
    matchedReports.reduce((total, report) => total + (report.riskScore || 70), 0) /
      matchedReports.length
  );

  return {
    subjectLabel: latestReport.subjectLabel,
    averageScore,
    reportCount: matchedReports.length,
    lastSeen: getRelativeTimeLabel(latestReport.createdAtIso),
    trustLabel: getTrustLabel(averageScore),
    complaintSummary: latestReport.note || latestReport.message || AI_NOT_READY_MESSAGE,
    reviews: matchedReports.slice(0, 3).map((report) => report.note || report.message || ''),
    impersonates: latestReport.title || latestReport.subjectLabel,
    linkedNumbers: uniqueValues(matchedReports.map((report) => report.linkedPhoneNumber)),
    linkedAliases: uniqueValues(
      matchedReports.flatMap((report) => [report.linkedSmsSenderId, report.linkedSocialHandle])
    ),
  };
}

function getTrustLabel(score) {
  const riskLevel = toRiskLevel(score);

  if (riskLevel === 'high') {
    return 'High risk cluster';
  }

  if (riskLevel === 'medium') {
    return 'Mixed reports';
  }

  return 'Lower concern';
}
