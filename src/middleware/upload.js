// Third-party middleware (multer): accepts one optional photo, kept in memory, max 3 MB, images only.
import multer from 'multer';
import { badRequest } from '../utils/httpError.js';

const ALLOWED = ['image/jpeg', 'image/png', 'image/webp'];

export const uploadPhoto = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 3 * 1024 * 1024, files: 1 },
  fileFilter: (req, file, cb) => {
    if (ALLOWED.includes(file.mimetype)) cb(null, true);
    else cb(badRequest('Photo must be a JPG, PNG or WEBP image.'));
  }
}).single('photo');
