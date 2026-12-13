// @ts-check

const MASK = '***';

/** Query parameters and headers whose values are always masked. */
const SECRET_PARAM =
  /([?&](?:api[_-]?key|apikey|api[_-]?token|auth[_-]?key|authkey|access[_-]?token|token|key|secret|client[_-]?secret|password|sig|signature)=)[^&#\s"']+/gi;
const BEARER = /(\bBearer\s+)[A-Za-z0-9._~+/=-]+/g;
const BASIC_AUTH_URL = /(\b[a-z][a-z0-9+.-]*:\/\/)[^/\s:@]+:[^/\s@]+@/gi;

/**
 * Masks secrets in any string that may be logged or stored: URL query
 * parameters such as `api_key`/`token`, `Bearer` tokens, credentials embedded
 * in URLs, and any explicitly listed secret values (spec §11).
 *
 * @param {unknown} input       string, Error or anything stringifiable
 * @param {Array<string | undefined | null>} [secrets]  exact values to mask (e.g. API keys from config)
 * @returns {string}
 */
export function redact(input, secrets = []) {
  let text = input instanceof Error ? `${input.name}: ${input.message}` : String(input);
  for (const secret of secrets) {
    if (secret && secret.length >= 4) text = text.split(secret).join(MASK);
  }
  return text
    .replace(SECRET_PARAM, `$1${MASK}`)
    .replace(BEARER, `$1${MASK}`)
    .replace(BASIC_AUTH_URL, `$1${MASK}@`);
}
