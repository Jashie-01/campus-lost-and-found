// Builds the Express app: middleware in request-response order, then routes, then error handling.
import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import { config } from './config.js';
import { requestLogger } from './middleware/logger.js';
import { errorHandler, notFoundApi } from './middleware/errorHandler.js';
import { requirePageAuth } from './middleware/auth.js';
import authRoutes from './routes/authRoutes.js';
import itemRoutes from './routes/itemRoutes.js';
import claimRoutes from './routes/claimRoutes.js';
import reportRoutes from './routes/reportRoutes.js';
import lookupRoutes from './routes/lookupRoutes.js';
import forensicReferralRoutes from './routes/forensicReferralRoutes.js';

export function createApp() {
  const app = express();
  app.set('trust proxy', 1); // Render sits behind a proxy; needed for secure cookies

  // Third-party middleware
  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          // helmet's defaults plus Cloudinary for item photos
          'img-src': ["'self'", 'data:', 'https://res.cloudinary.com'],
          'frame-src': ["'self'", 'https://calendar.google.com']
        }
      }
    })
  );
  app.use(cors({ origin: config.appUrl, credentials: true }));
  app.use(cookieParser());

  // Built-in middleware
  app.use(express.json({ limit: '100kb' }));
  app.use(express.urlencoded({ extended: false }));

  // Custom middleware
  app.use(requestLogger);

  // Our RESTful API
  app.use('/api/auth', authRoutes);
  app.use('/api/items', itemRoutes);
  app.use('/api/claims', claimRoutes);
  app.use('/api/reports', reportRoutes);
  app.use('/api/forensics', forensicReferralRoutes);
  app.use('/api', lookupRoutes);
  app.use('/api', notFoundApi);

  const pageRoles = new Map([
    ['/', []],
    ['/item', []],
    ['/report', []],
    ['/my-claims', ['student', 'faculty']],
    ['/profile', []],
    ['/staff-claims', ['staff']],
    ['/referral-cases', ['staff']],
    ['/appointments', ['staff']],
    ['/staff-items', ['staff']],
    ['/aging', ['staff']],
    ['/claim-review', ['staff']],
    ['/item-edit', ['staff']]
  ]);
  app.use((req, res, next) => {
    const page = req.path.replace(/\/+$/, '').replace(/\.html$/, '').replace(/\/index$/, '/') || '/';
    if (!pageRoles.has(page)) return next();
    return requirePageAuth(...pageRoles.get(page))(req, res, next);
  });

  // Pages (public/*.html served without the .html extension, e.g. /architecture)
  app.use(express.static(config.publicDir, { extensions: ['html'] }));
  app.use((req, res) => res.status(404).sendFile('404.html', { root: config.publicDir }));

  // Error-handling middleware is registered last
  app.use(errorHandler);
  return app;
}
