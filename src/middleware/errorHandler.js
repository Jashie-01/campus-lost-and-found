// Error-handling middleware: every error becomes one clean JSON shape: { "error": "...", "details"?: [...] }
import multer from 'multer';

export function notFoundApi(req, res) {
  res.status(404).json({ error: `No API endpoint for ${req.method} ${req.originalUrl}` });
}

// Express recognises error handlers by their four parameters.
// eslint-disable-next-line no-unused-vars
export function errorHandler(err, req, res, next) {
  let status = err.status || err.statusCode || 500;
  let message = err.message;

  if (err instanceof multer.MulterError) {
    status = 400;
    message = err.code === 'LIMIT_FILE_SIZE' ? 'Photo must be 3 MB or smaller.' : 'Upload one photo only.';
  } else if (err.type === 'entity.parse.failed') {
    status = 400;
    message = 'Request body is not valid JSON.';
  }

  if (status >= 500) {
    console.error(err);
    message = 'Something went wrong on the server. Please try again.';
  }

  const body = { error: message };
  if (err.details && err.details.length > 1) body.details = err.details;
  res.status(status).json(body);
}
