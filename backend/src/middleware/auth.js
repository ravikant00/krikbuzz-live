import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { User } from '../models/User.js';

export function signAuthToken(user, config = env) {
  return jwt.sign(
    {
      sub: user._id.toString(),
      email: user.email,
    },
    config.JWT_SECRET,
    { expiresIn: config.JWT_EXPIRES_IN }
  );
}

export function createAuthMiddleware({ getUserById = (id) => User.findById(id).lean(), jwtSecret } = {}) {
  return async function requireAuth(req, res, next) {
    try {
      const header = req.headers.authorization;
      if (!header || !header.startsWith('Bearer ')) {
        return res.status(401).json({ error: 'Authentication token is required' });
      }

      const token = header.slice(7).trim();
      if (!token) {
        return res.status(401).json({ error: 'Authentication token is required' });
      }

      const secret = jwtSecret ?? process.env.JWT_SECRET ?? env.JWT_SECRET;
      const payload = jwt.verify(token, secret);
      if (!payload?.sub) {
        return res.status(401).json({ error: 'Invalid authentication token' });
      }

      // Retrieve authoritative user record and role from trusted server data
      const user = await getUserById(payload.sub);
      if (!user) {
        return res.status(401).json({ error: 'User account no longer exists' });
      }

      req.user = {
        id: user._id ? user._id.toString() : user.id,
        name: user.name,
        email: user.email,
        role: user.role,
      };
      return next();
    } catch (err) {
      if (err?.name === 'TokenExpiredError') {
        return res.status(401).json({ error: 'Authentication token has expired' });
      }
      return res.status(401).json({ error: 'Invalid authentication token' });
    }
  };
}

export const requireAuth = createAuthMiddleware();
