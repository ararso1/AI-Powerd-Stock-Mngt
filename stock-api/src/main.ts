import { ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { GlobalExceptionFilter } from './common/filters/http-exception.filter';

function assertJwtSecrets() {
  const access = process.env.JWT_AT_SECRET ?? '';
  const refresh = process.env.JWT_RT_SECRET ?? '';
  if (
    access.length < 32 ||
    refresh.length < 32 ||
    access.includes('change-me') ||
    refresh.includes('change-me')
  ) {
    throw new Error(
      'JWT_AT_SECRET and JWT_RT_SECRET must be unique values of at least 32 characters. Replace the example change-me secrets before starting the API.',
    );
  }
}

async function bootstrap() {
  assertJwtSecrets();
  const app = await NestFactory.create(AppModule);

  app.setGlobalPrefix('api');

  const configuredOrigins =
    process.env.CORS_ORIGIN?.split(',')
      .map((o) => o.trim())
      .filter(Boolean) ?? [];
  const corsOrigins =
    configuredOrigins.length > 0
      ? [...new Set([...configuredOrigins, 'http://localhost:3000'])]
      : true;

  app.enableCors({
    origin: corsOrigins,
    credentials: true,
  });
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      transform: true,
      forbidNonWhitelisted: true,
    }),
  );
  app.useGlobalFilters(new GlobalExceptionFilter());

  const port = process.env.PORT ?? 3001;
  await app.listen(port, process.env.HOST ?? '0.0.0.0');
  console.log(`Inventory API running on http://localhost:${port}/api`);
}
bootstrap();
