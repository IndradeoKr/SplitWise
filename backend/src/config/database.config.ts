import { registerAs } from '@nestjs/config';
import { TypeOrmModuleOptions } from '@nestjs/typeorm';

export default registerAs('database', (): TypeOrmModuleOptions => {
  const isProd = process.env.NODE_ENV === 'production';
  const synchronize =
    !isProd && process.env.DB_SYNCHRONIZE === 'true';

  return {
    type: 'postgres',
    host: process.env.DB_HOST || process.env.DATABASE_HOST || 'localhost',
    port: parseInt(
      process.env.DB_PORT || process.env.DATABASE_PORT || '5432',
      10,
    ),
    username:
      process.env.DB_USERNAME || process.env.DATABASE_USER || 'postgres',
    password:
      process.env.DB_PASSWORD || process.env.DATABASE_PASSWORD || 'postgres',
    database:
      process.env.DB_NAME ||
      process.env.DB_DATABASE ||
      process.env.DATABASE_NAME ||
      'splitwise',
    autoLoadEntities: true,
    synchronize,
    migrationsRun: process.env.DB_MIGRATIONS_RUN === 'true',
    migrations: [__dirname + '/../database/migrations/*{.ts,.js}'],
    ssl:
      process.env.DB_SSL === 'true'
        ? { rejectUnauthorized: false }
        : false,
    logging: process.env.DB_LOGGING === 'true',
  };
});
