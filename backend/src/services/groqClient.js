import { env } from '../config/env.js';
import { logger } from '../config/logger.js';

/**
 * Reusable Groq LLM client wrapper with:
 * - Configurable model ID (never hardcoded to a single unchangeable model)
 * - Request timeout via AbortController
 * - Bounded retries with exponential backoff (handles 429 rate limits)
 * - Safe logging (never logs API keys or user secrets)
 * - Injectable provider for deterministic automated tests
 */
export function createGroqClient({
  apiKey = env.GROQ_API_KEY,
  model = env.GROQ_MODEL || 'llama-3.1-8b-instant',
  timeoutMs = 8000,
  maxRetries = 2,
  baseUrl = 'https://api.groq.com/openai/v1/chat/completions',
  fetchImpl = globalThis.fetch,
  sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
} = {}) {
  let rateLimitedUntil = 0;

  function isConfigured() {
    return Boolean(apiKey && apiKey.trim().length > 0);
  }

  async function chatCompletion({
    messages,
    temperature = 0.2,
    maxTokens = 200,
    responseFormat = null,
    overrideTimeoutMs,
  }) {
    if (!isConfigured()) {
      const err = new Error('GROQ_API_KEY is not configured');
      err.code = 'GROQ_NOT_CONFIGURED';
      throw err;
    }

    if (Date.now() < rateLimitedUntil) {
      const err = new Error('Groq API temporarily in rate-limit cooldown');
      err.status = 429;
      err.skipRetry = true;
      throw err;
    }

    const activeTimeout = overrideTimeoutMs ?? timeoutMs;
    const body = {
      model,
      messages,
      temperature,
      max_tokens: maxTokens,
    };

    if (/gpt-oss/i.test(model)) {
      body.reasoning_effort = 'low';
    }

    if (responseFormat) {
      body.response_format = responseFormat;
    }

    let lastError;
    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      const controller = new AbortController();
      const timeoutHandle = setTimeout(() => controller.abort(), activeTimeout);

      try {
        const res = await fetchImpl(baseUrl, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${apiKey}`,
          },
          body: JSON.stringify(body),
          signal: controller.signal,
        });

        clearTimeout(timeoutHandle);

        if (res.status === 429 || res.status >= 500) {
          const retryAfter = Number(res.headers?.get?.('retry-after')) || 0;
          lastError = new Error(`Groq API returned HTTP ${res.status}`);
          lastError.status = res.status;

          // If provider asks to wait longer than 10s (e.g. daily quota exhausted),
          // fail fast so callers fall back cleanly instead of stalling workers!
          if (retryAfter > 10) {
            rateLimitedUntil = Date.now() + Math.min(retryAfter * 1000, 60_000);
            logger.warn('Groq API rate limit window too long; failing fast', {
              status: res.status,
              retryAfterSeconds: retryAfter,
              cooldownSeconds: Math.round(Math.min(retryAfter, 60)),
            });
            lastError.skipRetry = true;
            throw lastError;
          }

          if (attempt < maxRetries) {
            const backoffMs = Math.min(3000, Math.max(retryAfter * 1000, 300 * 2 ** attempt));
            logger.warn('Groq API transient error; retrying', {
              status: res.status,
              attempt: attempt + 1,
              backoffMs,
            });
            await sleep(backoffMs);
            continue;
          }
          throw lastError;
        }

        if (!res.ok) {
          const err = new Error(`Groq API rejected request with HTTP ${res.status}`);
          err.status = res.status;
          throw err;
        }

        const data = await res.json();
        const content = data?.choices?.[0]?.message?.content;
        if (typeof content !== 'string' || content.trim().length === 0) {
          throw new Error('Groq API returned an empty response');
        }
        return content.trim();
      } catch (err) {
        clearTimeout(timeoutHandle);
        if (err?.name === 'AbortError') {
          lastError = new Error(`Groq API request timed out after ${activeTimeout}ms`);
          lastError.code = 'GROQ_TIMEOUT';
        } else {
          lastError = err;
        }

        if (err?.skipRetry || (err?.status && err.status >= 400 && err.status < 500 && err.status !== 429)) {
          throw lastError;
        }

        if (attempt < maxRetries) {
          await sleep(300 * 2 ** attempt);
          continue;
        }
        throw lastError;
      }
    }

    throw lastError || new Error('Groq API request failed');
  }

  return {
    isConfigured,
    getModel: () => model,
    chatCompletion,
  };
}

export const defaultGroqClient = createGroqClient();
