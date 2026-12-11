import { BadRequestException, Logger, ValidationPipe } from '@nestjs/common';
import { NestFactory, Reflector } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { AppModule } from './app.module';
import { HttpExceptionFilter } from './common/http-exception.filter';
import { RateLimitGuard } from './common/rate-limit.guard';
import { isProduction } from './common/secrets.util';

/** Flattens class-validator errors (including nested DTOs) to field messages. */
function flattenValidationErrors(
  errors: Array<{ property: string; constraints?: Record<string, string>; children?: unknown[] }>,
  prefix = '',
): Array<{ field: string; message: string }> {
  const flattened: Array<{ field: string; message: string }> = [];
  for (const error of errors) {
    const field = prefix ? `${prefix}.${error.property}` : error.property;
    for (const message of Object.values(error.constraints ?? {})) {
      flattened.push({ field, message });
    }
    if (Array.isArray(error.children) && error.children.length > 0) {
      flattened.push(
        ...flattenValidationErrors(
          error.children as typeof errors,
          field,
        ),
      );
    }
  }
  return flattened;
}

/**
 * Bootstraps the NestJS API server with global validation, CORS,
 * `/api` prefix, and (outside production) Swagger docs at `/api/docs`.
 */
async function bootstrap(): Promise<void> {
  const logger = new Logger('Bootstrap');
  const app = await NestFactory.create(AppModule);

  app.setGlobalPrefix('api');
  app.enableShutdownHooks();

  // CORS: explicit allowlist only. Production must configure CORS_ORIGIN;
  // wildcard reflection with credentials is never acceptable there.
  const corsOrigin = process.env.CORS_ORIGIN?.trim();
  if (!corsOrigin && isProduction()) {
    throw new Error('CORS_ORIGIN must be set in production (comma-separated allowlist)');
  }
  app.enableCors(
    corsOrigin
      ? {
          origin: corsOrigin.split(',').map((o) => o.trim()).filter(Boolean),
          credentials: true,
        }
      : { origin: '*', credentials: false },
  );

  // Baseline security headers + remove framework fingerprint.
  const expressApp = app.getHttpAdapter().getInstance() as {
    disable: (name: string) => void;
  };
  expressApp.disable('x-powered-by');
  app.use((_req: unknown, res: { setHeader: (n: string, v: string) => void }, next: () => void) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'no-referrer');
    next();
  });

  app.useGlobalFilters(new HttpExceptionFilter());
  app.useGlobalGuards(new RateLimitGuard(app.get(Reflector)));

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      transform: true,
      forbidNonWhitelisted: true,
      exceptionFactory: (errors) =>
        new BadRequestException({
          statusCode: 400,
          message: 'Validation failed',
          error: 'Bad Request',
          errors: flattenValidationErrors(errors),
        }),
    }),
  );

  if (!isProduction()) {
    const swaggerConfig = new DocumentBuilder()
      .setTitle('Temple Garba Festival Booking API')
      .setDescription(
        'REST API for configurable Garba festival ticketing, automatic Family Pass optimization, simulated payment, receipt storage, and PBAC-protected volunteer door check-in.',
      )
      .setVersion('1.0.0')
      .addBearerAuth()
      .addTag('Auth', 'Staff authentication and permission introspection')
      .addTag('Configuration', 'Manage configurable prices, age thresholds, and festival nights')
      .addTag('Bookings', 'Live price quoting, booking creation, and receipt retrieval')
      .addTag('Volunteers', 'PBAC-protected door check-in list and live attendance stats')
      .addTag('Health', 'Service readiness check')
      .build();

    const document = SwaggerModule.createDocument(app, swaggerConfig);
    SwaggerModule.setup('api/docs', app, document, {
      swaggerOptions: { persistAuthorization: false },
    });
  }

  // PaaS hosts (Render/Cloud Run/…) inject PORT; Docker/local use API_PORT.
  const port = Number(process.env.API_PORT ?? process.env.PORT ?? 3001);
  await app.listen(port);
  logger.log(`Garba Booking API listening on http://localhost:${port}/api`);
  if (!isProduction()) {
    logger.log(`Swagger documentation available at http://localhost:${port}/api/docs`);
  }
}

bootstrap().catch((error) => {
  const logger = new Logger('Bootstrap');
  logger.error(
    'Fatal startup failure',
    error instanceof Error ? error.stack : String(error),
  );
  process.exit(1);
});
