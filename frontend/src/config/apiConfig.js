export const apiConfig = {
  smsReviewEndpoint: '',
  authApiBaseUrl: 'http://172.20.10.3:3000',
};

export function hasRealSmsReviewEndpoint() {
  return (
    typeof apiConfig.smsReviewEndpoint === 'string' &&
    apiConfig.smsReviewEndpoint.startsWith('http') &&
    !apiConfig.smsReviewEndpoint.includes('example.com')
  );
}

export function hasRealAuthApiBaseUrl() {
  return (
    typeof apiConfig.authApiBaseUrl === 'string' &&
    apiConfig.authApiBaseUrl.startsWith('http') &&
    !apiConfig.authApiBaseUrl.includes('example.com')
  );
}

export function buildApiUrl(baseUrl, path) {
  const normalizedBase = `${baseUrl || ''}`.trim().replace(/\/+$/, '');
  const normalizedPath = `${path || ''}`.trim().replace(/^\/+/, '');

  if (!normalizedBase) {
    return `/${normalizedPath}`;
  }

  return `${normalizedBase}/${normalizedPath}`;
}
