import jwt from 'jsonwebtoken';
import { UnauthorizedError } from '../exceptions/index.js';

export const authenticate = (req, res, next) => {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      throw new UnauthorizedError('Authentication token is required');
    }

    const token = authHeader.split(' ')[1];
    const secret = process.env.JWT_SECRET || 'fiftyfifty_jwt_super_secret_key_2026';

    const decoded = jwt.verify(token, secret);

    // Tab-based session verification:
    // When a token is bound to a specific browser tab, enforce that the request originates from that tab
    if (decoded.tabId) {
      const clientTabId = req.headers['x-tab-id'] || req.query?.tabId;
      if (!clientTabId) {
        throw new UnauthorizedError('Tab session identifier missing. Access restricted to originating browser tab.');
      }
      if (clientTabId !== decoded.tabId) {
        throw new UnauthorizedError('Authentication session belongs to another browser tab. Access denied.');
      }
    }

    req.user = decoded; // { id, email, role, gymId, fullName, tabId }
    next();
  } catch (error) {
    if (error.name === 'TokenExpiredError') {
      next(new UnauthorizedError('Session expired. Please log in again.'));
    } else if (error.name === 'JsonWebTokenError') {
      next(new UnauthorizedError('Invalid authentication token'));
    } else {
      next(error);
    }
  }
};

export const optionalAuthenticate = (req, res, next) => {
  try {
    const authHeader = req.headers.authorization;
    if (authHeader && authHeader.startsWith('Bearer ')) {
      const token = authHeader.split(' ')[1];
      const secret = process.env.JWT_SECRET || 'fiftyfifty_jwt_super_secret_key_2026';

      const decoded = jwt.verify(token, secret);
      if (decoded.tabId) {
        const clientTabId = req.headers['x-tab-id'] || req.query?.tabId;
        if (!clientTabId || clientTabId !== decoded.tabId) {
          return next();
        }
      }
      req.user = decoded;
    }
    next();
  } catch (_e) {
    next();
  }
};

export default {
  authenticate,
  optionalAuthenticate
};
