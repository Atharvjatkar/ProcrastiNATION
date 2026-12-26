import { extractJsonObject } from '../services/agentPlanner.js';
import { SarvamApiError } from '../services/sarvamClient.js';

/**
 * Calls Sarvam chatCompletions expecting structured JSON.
 * If the response is truncated or malformed JSON, retries ONCE with temperature=0 and
 * reasoning_effort='none', then throws a clean 422 SarvamApiError without mutating DB state.
 */
export async function callSarvamJsonWithRetry({
  sarvamClient,
  messages,
  temperature = 0.15,
  max_tokens = 3500,
  reasoning_effort = 'low',
  tools,
  tool_choice,
  sessionAffinity,
  model,
  validate = null,
  retryInstruction = 'CRITICAL: Return ONLY valid, complete, single-line JSON strings with no markdown fences and no unescaped quotes.',
  truncatedCode = 'LLM_OUTPUT_TRUNCATED',
  invalidJsonMessage = 'Sarvam AI returned malformed JSON after retrying. No changes were saved — please try again.'
}) {
  const attempt = async (opts) => {
    const completion = await sarvamClient.chatCompletions(opts);
    const choice = completion?.choices?.[0];
    if (choice?.finish_reason === 'length') {
      throw new SarvamApiError(
        'Sarvam response was truncated before finishing. Please try a shorter input.',
        { status: 422, code: truncatedCode }
      );
    }
    const content = choice?.message?.content || '';
    let parsed = extractJsonObject(content);
    if (typeof validate === 'function') {
      parsed = validate(parsed);
    }
    return { parsed, choice, completion };
  };

  try {
    return await attempt({
      messages,
      temperature,
      max_tokens,
      reasoning_effort,
      ...(tools ? { tools } : {}),
      ...(tool_choice ? { tool_choice } : {}),
      response_format: tools ? undefined : { type: 'json_object' },
      sessionAffinity,
      ...(model ? { model } : {})
    });
  } catch (err) {
    if (err instanceof SarvamApiError && err.code !== truncatedCode) {
      throw err;
    }
    const retryMessages = messages.map((m, idx) =>
      idx === messages.length - 1 && m.role === 'user'
        ? { ...m, content: `${m.content}\n\n${retryInstruction}` }
        : m
    );

    let retryCompletion;
    try {
      retryCompletion = await sarvamClient.chatCompletions({
        messages: retryMessages,
        temperature: 0.0,
        max_tokens: Math.max(max_tokens, 4000),
        reasoning_effort: 'none',
        response_format: { type: 'json_object' },
        sessionAffinity,
        ...(model ? { model } : {})
      });
    } catch (apiErr) {
      throw apiErr;
    }

    const retryChoice = retryCompletion?.choices?.[0];
    if (retryChoice?.finish_reason === 'length') {
      throw new SarvamApiError(
        'Sarvam response was truncated twice (token limit reached). No changes were saved.',
        { status: 422, code: truncatedCode }
      );
    }

    try {
      const content = retryChoice?.message?.content || '';
      let parsed = extractJsonObject(content);
      if (typeof validate === 'function') {
        parsed = validate(parsed);
      }
      return { parsed, choice: retryChoice, completion: retryCompletion };
    } catch {
      throw new SarvamApiError(invalidJsonMessage, {
        status: 422,
        code: 'LLM_INVALID_JSON'
      });
    }
  }
}
