import bcrypt from 'bcryptjs';
import { connectDB, disconnectDB } from '../src/config/db.js';
import { env } from '../src/config/env.js';
import { logger } from '../src/config/logger.js';
import { User } from '../src/models/User.js';

async function seedAdmin() {
  const email = env.ADMIN_EMAIL.trim().toLowerCase();
  const name = env.ADMIN_NAME.trim() || 'Krikbuzz Admin';
  const password = env.ADMIN_PASSWORD;

  if (!env.MONGODB_URI) {
    throw new Error('MONGODB_URI must be set in environment variables.');
  }
  if (!email || !password) {
    throw new Error('ADMIN_EMAIL and ADMIN_PASSWORD must be set in environment variables.');
  }
  if (password.length < 10) {
    throw new Error('ADMIN_PASSWORD must be at least 10 characters long.');
  }

  await connectDB(env.MONGODB_URI);

  try {
    const passwordHash = await bcrypt.hash(password, 12);
    const existing = await User.findOne({ email });

    if (existing) {
      existing.name = name;
      existing.role = 'admin';
      existing.passwordHash = passwordHash;
      await existing.save();
      logger.info('Existing user promoted/updated as admin', { email, name });
    } else {
      await User.create({
        name,
        email,
        passwordHash,
        role: 'admin',
      });
      logger.info('Admin user created successfully', { email, name });
    }
  } finally {
    await disconnectDB();
  }
}

seedAdmin().catch((err) => {
  logger.error('Failed to seed admin user', { error: err.message });
  process.exit(1);
});
