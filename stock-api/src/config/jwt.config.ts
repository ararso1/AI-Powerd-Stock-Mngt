import { registerAs } from '@nestjs/config';

/** Access JWT lifetime (short). Session continues via refresh until JWT_RT_EXPIRES_IN. */
export default registerAs('jwt', () => ({
  accessSecret: process.env.JWT_AT_SECRET ?? 'change-me',
  refreshSecret: process.env.JWT_RT_SECRET ?? 'change-me-rt',
  accessExpiresIn: process.env.JWT_AT_EXPIRES_IN ?? '15m',
  /** Absolute session lifetime from login (not extended by refresh). */
  refreshExpiresIn: process.env.JWT_RT_EXPIRES_IN ?? '6h',
}));
