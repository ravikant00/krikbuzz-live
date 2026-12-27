import bcrypt from 'bcryptjs';
import { env } from '../config/env.js';
import { User } from '../models/User.js';
import { signAuthToken } from '../middleware/auth.js';

const BCRYPT_ROUNDS = 10;

export async function signup(req, res, next) {
  try {
    const { name, email, password } = req.validatedBody;
    const normalizedEmail = email.trim().toLowerCase();

    const existing = await User.findOne({ email: normalizedEmail }).lean();
    if (existing) {
      return res.status(409).json({ error: 'An account with this email already exists' });
    }

    const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);

    // Public signup MUST always create a fan regardless of any extra request fields
    const user = await User.create({
      name: name.trim(),
      email: normalizedEmail,
      passwordHash,
      role: 'fan',
    });

    const secret = process.env.JWT_SECRET || env.JWT_SECRET;
    if (!secret) {
      throw new Error('JWT_SECRET is not configured');
    }

    const token = signAuthToken(user, {
      JWT_SECRET: secret,
      JWT_EXPIRES_IN: process.env.JWT_EXPIRES_IN || env.JWT_EXPIRES_IN,
    });

    return res.status(201).json({
      token,
      user: user.toPublicJSON(),
    });
  } catch (err) {
    if (err?.code === 11000) {
      return res.status(409).json({ error: 'An account with this email already exists' });
    }
    return next(err);
  }
}

export async function login(req, res, next) {
  try {
    const { email, password } = req.validatedBody;
    const normalizedEmail = email.trim().toLowerCase();

    const user = await User.findOne({ email: normalizedEmail }).select('+passwordHash');
    if (!user) {
      return res.status(401).json({ error: 'Invalid email or password' });
    }

    const isMatch = await bcrypt.compare(password, user.passwordHash);
    if (!isMatch) {
      return res.status(401).json({ error: 'Invalid email or password' });
    }

    const secret = process.env.JWT_SECRET || env.JWT_SECRET;
    if (!secret) {
      throw new Error('JWT_SECRET is not configured');
    }

    const token = signAuthToken(user, {
      JWT_SECRET: secret,
      JWT_EXPIRES_IN: process.env.JWT_EXPIRES_IN || env.JWT_EXPIRES_IN,
    });

    return res.status(200).json({
      token,
      user: user.toPublicJSON(),
    });
  } catch (err) {
    return next(err);
  }
}

export async function getMe(req, res) {
  return res.status(200).json({ user: req.user });
}
