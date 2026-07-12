const countryDialingDirectory = [
  { dialCode: '+233', country: 'Ghana', cca2: 'GH' },
  { dialCode: '+234', country: 'Nigeria', cca2: 'NG' },
  { dialCode: '+1', country: 'United States / Canada', cca2: 'US' },
  { dialCode: '+44', country: 'United Kingdom', cca2: 'GB' },
  { dialCode: '+27', country: 'South Africa', cca2: 'ZA' },
  { dialCode: '+254', country: 'Kenya', cca2: 'KE' },
];

export function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

export function normalizeSenderId(value = '') {
  return value.replace(/[^a-z0-9]/gi, '').toUpperCase();
}

export function normalizePhoneDigits(value = '') {
  return value.replace(/\D/g, '');
}

export function normalizeHandle(value = '') {
  const trimmed = value.trim().toLowerCase();

  if (!trimmed) {
    return '';
  }

  return trimmed.startsWith('@') ? trimmed : `@${trimmed}`;
}

export function normalizeStarRating(value, fallback = 0) {
  const parsed = Number(value);

  if (!Number.isFinite(parsed) || parsed <= 0) {
    return fallback;
  }

  return clamp(Math.round(parsed), 1, 5);
}

export function formatAverageRating(value) {
  const parsed = Number(value);

  if (!Number.isFinite(parsed)) {
    return '0.0';
  }

  return parsed.toFixed(1);
}

export function ratingToRiskLevel(value) {
  const parsed = Number(value);

  if (!Number.isFinite(parsed)) {
    return 'medium';
  }

  if (parsed >= 4) {
    return 'low';
  }

  if (parsed >= 3) {
    return 'medium';
  }

  return 'high';
}

export function ratingToTrustLabel(value) {
  const parsed = Number(value);

  if (!Number.isFinite(parsed)) {
    return 'Unrated';
  }

  if (parsed >= 4.5) {
    return 'Trusted';
  }

  if (parsed >= 3.5) {
    return 'Mostly trusted';
  }

  if (parsed >= 2.5) {
    return 'Mixed';
  }

  if (parsed >= 1.5) {
    return 'Needs caution';
  }

  return 'High risk';
}

export function getFlagEmoji(countryCode = 'US') {
  return String.fromCodePoint(
    ...countryCode.toUpperCase().split('').map((char) => 127397 + char.charCodeAt())
  );
}

export function getCountryName(country) {
  if (!country) {
    return '';
  }

  if (typeof country.name === 'string') {
    return country.name;
  }

  if (country.name?.common) {
    return country.name.common;
  }

  return country.cca2 || '';
}

export function getCountryOriginFromPhone(value = '') {
  const compactValue = value.replace(/[\s()-]/g, '');
  const match = countryDialingDirectory.find((item) => compactValue.startsWith(item.dialCode));

  if (!match) {
    return {
      country: 'Unknown origin',
      dialCode: 'Unavailable',
      cca2: null,
      flag: '??',
    };
  }

  return {
    ...match,
    flag: getFlagEmoji(match.cca2),
  };
}

export function toRiskLevel(score) {
  if (score <= 35) {
    return 'high';
  }

  if (score <= 69) {
    return 'medium';
  }

  return 'low';
}

export function getRelativeTimeLabel(value) {
  if (!value) {
    return 'just now';
  }

  const dateValue = new Date(value);

  if (Number.isNaN(dateValue.getTime())) {
    return 'just now';
  }

  const diffInMinutes = Math.max(0, Math.round((Date.now() - dateValue.getTime()) / 60000));

  if (diffInMinutes < 1) {
    return 'just now';
  }

  if (diffInMinutes < 60) {
    return `${diffInMinutes} minute${diffInMinutes === 1 ? '' : 's'} ago`;
  }

  const diffInHours = Math.round(diffInMinutes / 60);

  if (diffInHours < 24) {
    return `${diffInHours} hour${diffInHours === 1 ? '' : 's'} ago`;
  }

  const diffInDays = Math.round(diffInHours / 24);

  if (diffInDays === 1) {
    return 'Yesterday';
  }

  if (diffInDays < 7) {
    return `${diffInDays} days ago`;
  }

  return dateValue.toLocaleDateString();
}

export function uniqueValues(values) {
  return [...new Set(values.filter(Boolean))];
}
