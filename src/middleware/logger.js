// Custom middleware: logs every request to the console and to logs/access.log.
// fs.appendFile with a callback is non-blocking: the response is not delayed by the disk write.
import fs from 'node:fs';
import path from 'node:path';
import { config } from '../config.js';

const logFile = path.join(config.logDir, 'access.log');
const quiet = process.env.NODE_ENV === 'test' || Boolean(process.env.NODE_TEST_CONTEXT);

export function requestLogger(req, res, next) {
  const started = Date.now();
  res.on('finish', () => {
    const line = `${new Date().toISOString()} ${req.method} ${req.originalUrl} ${res.statusCode} ${Date.now() - started}ms`;
    if (quiet) return;
    if (req.originalUrl.startsWith('/api')) console.log(line);
    fs.appendFile(logFile, `${line}\n`, (err) => {
      if (err) console.error('Could not write access log:', err.message);
    });
  });
  next();
}
