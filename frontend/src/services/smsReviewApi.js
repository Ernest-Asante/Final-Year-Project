import { AI_NOT_READY_MESSAGE } from './localAi';

export async function requestSmsReview() {
  return buildUnavailableReview();
}

function buildUnavailableReview() {
  return {
    score: null,
    riskLevel: 'medium',
    headline: 'AI not integrated',
    summary: AI_NOT_READY_MESSAGE,
    signals: [],
    nextSteps: [],
    finalReview: AI_NOT_READY_MESSAGE,
    reviewSource: 'AI not integrated',
  };
}
