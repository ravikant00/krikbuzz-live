const SENSITIVE_KEYS = new Set([
  'password',
  'passwordhash',
  'jwt',
  'token',
  'authorization',
  'secret',
  'jwt_secret',
  'groq_api_key',
  'apikey',
  'api_key',
  'mongodb_uri',
  'admin_password',
]);

function redactValue(value, depth = 0) {
  if (depth > 4) return '[TRUNCATED]';
  if (value === null || value === undefined) return value;
  if (value instanceof Error) {
    return { name: value.name, message: value.message };
  }
  if (Array.isArray(value)) {
    return value.slice(0, 20).map((item) => redactValue(item, depth + 1));
  }
  if (typeof value === 'object') {
    const clean = {};
    for (const [key, val] of Object.entries(value)) {
      if (SENSITIVE_KEYS.has(key.toLowerCase())) {
        clean[key] = '[REDACTED]';
      } else {
        clean[key] = redactValue(val, depth + 1);
      }
    }
    return clean;
  }
  return value;
}

function writeLog(level, message, meta) {
  if (process.env.NODE_ENV === 'test' && level === 'info') {
    return;
  }
  const entry = {
    timestamp: new Date().toISOString(),
    level,
    message,
  };
  if (meta !== undefined) {
    entry.meta = redactValue(meta);
  }
  const line = JSON.stringify(entry);
  if (level === 'error') {
    console.error(line);
  } else if (level === 'warn') {
    console.warn(line);
  } else {
    console.log(line);
  }
}

export const logger = {
  info: (message, meta) => writeLog('info', message, meta),
  warn: (message, meta) => writeLog('warn', message, meta),
  error: (message, meta) => writeLog('error', message, meta),
};
