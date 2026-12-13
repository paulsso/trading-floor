// @ts-check
import { ConfigError } from './ConfigError.js';

/**
 * Validates an environment object against a Zod schema and fails fast with a
 * readable message (spec §14). Pure: the caller passes `process.env`.
 *
 * @template {import('zod/v4').ZodType} S
 * @param {S} schema
 * @param {Record<string, string | undefined>} env
 * @returns {import('zod/v4').infer<S>}
 */
export function parseConfig(schema, env) {
  const result = schema.safeParse(env);
  if (result.success) return result.data;
  const problems = result.error.issues.map((issue) => {
    const key = issue.path.join('.') || '(root)';
    return `${key}: ${issue.message}`;
  });
  throw new ConfigError(problems);
}
