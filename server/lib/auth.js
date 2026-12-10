import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { User } from '../models/User.js';

const JWT_SECRET = process.env.JWT_SECRET || 'sltl_planning_jwt_secret_2026_x9k2m';

export async function ensureDefaultAdmin() {
  const existing = await User.findOne({ username: /^avishka$/i });
  if (!existing) {
    const passwordHash = await bcrypt.hash('Avishka@123', 10);
    await User.create({
      username: 'Avishka',
      passwordHash,
      role: 'admin',
      displayName: 'Avishka',
    });
  }
}

export function signToken(user) {
  return jwt.sign(
    {
      sub: String(user._id),
      username: user.username,
      role: user.role,
      displayName: user.displayName,
    },
    JWT_SECRET,
    { expiresIn: '7d' }
  );
}

export function requireAuth(req, res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) {
    return res.status(401).json({ error: 'Authentication required' });
  }
  try {
    const payload = jwt.verify(token, JWT_SECRET);
    req.user = payload;
    return next();
  } catch {
    return res.status(401).json({ error: 'Invalid or expired token' });
  }
}
