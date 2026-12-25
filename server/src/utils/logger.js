const format = (level, msg, meta) => {
  const ts = new Date().toISOString();
  if (meta && Object.keys(meta).length > 0) {
    return `[${ts}] [${level}] ${msg} ${JSON.stringify(meta)}`;
  }
  return `[${ts}] [${level}] ${msg}`;
};

export const logger = {
  info: (msg, meta) => console.log(format('INFO', msg, meta)),
  warn: (msg, meta) => console.warn(format('WARN', msg, meta)),
  error: (msg, meta) => console.error(format('ERROR', msg, meta)),
  debug: (msg, meta) => {
    if (process.env.DEBUG === 'true') console.log(format('DEBUG', msg, meta));
  },
};
