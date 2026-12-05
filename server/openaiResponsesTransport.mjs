// @ts-check
import { aiAttemptMetric, aiUsageMetric } from './costAiTelemetry.mjs';

/** @typedef {'news_adapter' | 'youtube_pipeline'} ResponsesScope */

/**
 * One request per call. Callers own model settings, deadlines and error handling.
 * @param {{scope: ResponsesScope, fetcher: typeof fetch, apiKey: string, body: unknown, timeoutMs: number}} options
 */
export function requestOpenAIResponse({scope, fetcher, apiKey, body, timeoutMs}) {
  aiAttemptMetric(scope);
  return fetcher('https://api.openai.com/v1/responses', {
    method: 'POST',
    redirect: 'error',
    headers: {Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json'},
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(timeoutMs),
  });
}

/**
 * Record available provider usage before callers validate the output.
 * @param {Response} response
 * @param {ResponsesScope} scope
 * @param {string} model
 */
export async function readOpenAIResponse(response, scope, model) {
  const result = await response.json();
  aiUsageMetric(scope, result.usage, result.status, model);
  return result;
}
