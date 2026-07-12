import { apiConfig, buildApiUrl, hasRealAuthApiBaseUrl } from '../config/apiConfig';
import { normalizePhoneDigits } from './reportUtils';

function buildAuthError(message, status = 500, code = 'auth/unknown') {
  const error = new Error(message);
  error.status = status;
  error.code = code;
  return error;
}

function parseResponseError(payload, fallbackMessage) {
  return (
    payload?.message ||
    payload?.data?.message ||
    payload?.error ||
    fallbackMessage ||
    'Something went wrong. Please try again.'
  );
}

export async function sendPhoneOtp({ phone }) {
  const normalizedPhone = normalizePhoneDigits(phone);

  if (!normalizedPhone) {
    throw buildAuthError('Enter a valid phone number.', 400, 'auth/invalid-phone');
  }

  if (!hasRealAuthApiBaseUrl()) {
    throw buildAuthError(
      'The authentication backend is not configured.',
      503,
      'auth/backend-unavailable'
    );
  }

  const response = await fetch(buildApiUrl(apiConfig.authApiBaseUrl, '/auth/send-otp'), {
    method: 'POST',
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      phone: normalizedPhone,
    }),
  });

  const payload = await readJsonResponse(response);

  if (!response.ok || payload?.success === false || payload?.status === 'error') {
    throw buildAuthError(
      parseResponseError(payload, 'Could not send the verification code.'),
      response.status,
      payload?.code || 'auth/send-otp-failed'
    );
  }

  return payload;
}

export async function verifyPhoneOtp({ phone, otp }) {
  const normalizedPhone = normalizePhoneDigits(phone);
  const normalizedOtp = `${otp || ''}`.trim();

  if (!normalizedPhone || !normalizedOtp) {
    throw buildAuthError('Phone and OTP are required.', 400, 'auth/missing-otp');
  }

  if (!hasRealAuthApiBaseUrl()) {
    throw buildAuthError(
      'The authentication backend is not configured.',
      503,
      'auth/backend-unavailable'
    );
  }

  const response = await fetch(buildApiUrl(apiConfig.authApiBaseUrl, '/auth/verify-otp'), {
    method: 'POST',
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      phone: normalizedPhone,
      otp: normalizedOtp,
    }),
  });

  const payload = await readJsonResponse(response);

  if (!response.ok || payload?.success === false || payload?.status === 'error') {
    throw buildAuthError(
      parseResponseError(payload, 'OTP verification failed.'),
      response.status,
      payload?.code || 'auth/verify-otp-failed'
    );
  }

  return payload;
}

export function getPhoneAuthErrorMessage(error, fallback = 'Something went wrong. Please try again.') {
  const code = error?.code;

  if (code === 'auth/invalid-phone') {
    return 'Enter a valid phone number.';
  }

  if (code === 'auth/missing-otp') {
    return 'Enter the verification code.';
  }

  if (code === 'auth/invalid-otp') {
    return 'That code is not correct. Try again.';
  }

  if (code === 'auth/backend-unavailable') {
    return 'Authentication is not configured on this device.';
  }

  return `${error?.message || fallback}`.trim() || fallback;
}

async function readJsonResponse(response) {
  try {
    return await response.json();
  } catch {
    return {};
  }
}
