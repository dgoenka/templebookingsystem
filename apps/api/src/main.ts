import { Logger, ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { AppModule } from './app.module';

/**
 * Bootstraps the NestJS API server with global validation, CORS,
 * `/api` prefix, and interactive Swagger/OpenAPI documentation at `/api/docs`.
 */
async function bootstrap(): Promise<void> {
  const logger = new Logger('Bootstrap');
  const app = await NestFactory.create(AppModule);

  app.setGlobalPrefix('api');

  const corsOrigin = process.env.CORS_ORIGIN ?? '*';
  app.enableCors({
    origin: corsOrigin === '*' ? true : corsOrigin.split(',').map((o) => o.trim()),
    credentials: true,
  });

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      transform: true,
      forbidNonWhitelisted: true,
    }),
  );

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
    swaggerOptions: { persistAuthorization: true },
  });

  const port = Number(process.env.API_PORT ?? 3001);
  await app.listen(port);
  logger.log(`Garba Booking API listening on http://localhost:${port}/api`);
  logger.log(`Swagger documentation available at http://localhost:${port}/api/docs`);
}

bootstrap();
