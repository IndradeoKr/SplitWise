import { registerAs } from '@nestjs/config';

export default registerAs('jwt', () => ({
  secret:
    process.env.JWT_SECRET ||
    'splitwise-dev-super-secret-jwt-key-change-in-prod',
  expiresIn: process.env.JWT_EXPIRES_IN || '7d',
}));
