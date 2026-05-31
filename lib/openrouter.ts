/**
 * OpenRouter client with multi-model free fallback chain.
 * Used SERVER-SIDE ONLY via /api/ai route — API key never leaves server.
 */

export const FREE_MODELS = [
  'openai/gpt-oss-120b:free',
  'openai/gpt-oss-20b:free',
  'liquid/lfm-2.5-1.2b-thinking:free',
  'liquid/lfm-2.5-1.2b-instruct:free',
  'nvidia/nemotron-3-super-120b-a12b:free',
  'nvidia/nemotron-3-nano-30b-a3b:free',
  'nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free',
  'google/gemma-4-31b-it:free',
] as const;

export type OpenRouterMessage = {
  role: 'system' | 'user' | 'assistant';
  content: string;
};

export type OpenRouterOptions = {
  messages: OpenRouterMessage[];
  temperature?: number;
  max_tokens?: number;
  response_format?: { type: 'json_object' | 'text' };
};

export type OpenRouterResult = {
  content: string;
  model: string;
  usage?: { prompt_tokens: number; completion_tokens: number; total_tokens: number };
};

const OPENROUTER_BASE = 'https://openrouter.ai/api/v1';

/**
 * Calls OpenRouter with automatic fallback through FREE_MODELS on error/rate-limit.
 */
export async function callOpenRouter(opts: OpenRouterOptions): Promise<OpenRouterResult> {
  const apiKey = process.env.OPENROUTER_API_KEY;
  if (!apiKey) throw new Error('OPENROUTER_API_KEY is not configured');

  let lastError: Error | null = null;

  for (const model of FREE_MODELS) {
    try {
      const body: Record<string, unknown> = {
        model,
        messages: opts.messages,
        temperature: opts.temperature ?? 0.7,
        max_tokens: opts.max_tokens ?? 4096,
      };

      if (opts.response_format) {
        body.response_format = opts.response_format;
      }

      const res = await fetch(`${OPENROUTER_BASE}/chat/completions`, {
        method: 'POST',
        headers: {
          'Authorization':  `Bearer ${apiKey}`,
          'Content-Type':   'application/json',
          'HTTP-Referer':   process.env.NEXT_PUBLIC_APP_URL ?? 'http://localhost:3000',
          'X-Title':        'ResumeForge',
        },
        body: JSON.stringify(body),
      });

      if (res.status === 429 || res.status === 503 || res.status === 502) {
        // Rate-limited or service unavailable — try next model
        console.warn(`[OpenRouter] Model ${model} unavailable (${res.status}), trying next...`);
        continue;
      }

      if (!res.ok) {
        const errText = await res.text();
        throw new Error(`OpenRouter error ${res.status}: ${errText}`);
      }

      const data = await res.json();
      const content = data.choices?.[0]?.message?.content ?? '';

      return {
        content,
        model,
        usage: data.usage,
      };
    } catch (err) {
      lastError = err as Error;
      // All errors, including HTTP error responses and network failures, fall through to the next model
      console.warn(`[OpenRouter] Model ${model} failed:`, (err as Error).message);
    }
  }

  throw lastError ?? new Error('All OpenRouter models failed');
}

/**
 * Parse JSON from LLM output — handles markdown code blocks.
 */
export function extractJSON(text: string): unknown {
  // Strip markdown code blocks
  const stripped = text
    .replace(/^```json\n?/m, '')
    .replace(/^```\n?/m, '')
    .replace(/\n?```$/m, '')
    .trim();
  return JSON.parse(stripped);
}
