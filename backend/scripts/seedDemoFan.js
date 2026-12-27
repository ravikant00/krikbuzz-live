import bcrypt from 'bcryptjs';
import { connectDB, disconnectDB } from '../src/config/db.js';
import { env } from '../src/config/env.js';
import { logger } from '../src/config/logger.js';
import { User } from '../src/models/User.js';

const DEMO_FAN_EMAIL = 'fan.demo@krikbuzz.local';
const DEMO_FAN_NAME = 'Evaluator Fan';
const DEMO_FAN_PASSWORD = 'DemoFanPass123!';

async function seedDemoFan() {
  if (!env.MONGODB_URI) {
    throw new Error('MONGODB_URI must be set in backend/.env.');
  }

  await connectDB(env.MONGODB_URI);
  try {
    const passwordHash = await bcrypt.hash(DEMO_FAN_PASSWORD, 10);
    const existing = await User.findOne({ email: DEMO_FAN_EMAIL });

    if (existing) {
      existing.name = DEMO_FAN_NAME;
      existing.role = 'fan';
      existing.passwordHash = passwordHash;
      await existing.save();
      logger.info('Updated dedicated evaluator demo fan account', { email: DEMO_FAN_EMAIL });
    } else {
      await User.create({
        name: DEMO_FAN_NAME,
        email: DEMO_FAN_EMAIL,
        passwordHash,
        role: 'fan',
      });
      logger.info('Created dedicated evaluator demo fan account', { email: DEMO_FAN_EMAIL });
    }
  } finally {
    await disconnectDB();
  }
}

seedDemoFan().catch((err) => {
  logger.error('Failed to seed demo fan account', { error: err.message });
  process.exit(1);
});
