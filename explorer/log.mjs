/** One JSON object per line, so CloudWatch and grep can both read it. */
export const logger = (part) => Object.fromEntries(['info', 'warn', 'error'].map((level) => [level, (event, detail = {}) =>
  process[level === 'error' ? 'stderr' : 'stdout'].write(`${JSON.stringify({ time: new Date().toISOString(), level, part, event, ...detail })}\n`)]));
