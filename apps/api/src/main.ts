import { NestFactory } from '@nestjs/core';
import mongoose from 'mongoose';
import 'reflect-metadata';
import { AppModule } from './app.module';
import { HttpExceptionFilter } from './common/http-exception.filter';
import { requestIdMiddleware } from './common/request-id.middleware';
import { securityHeadersMiddleware } from './common/security-headers.middleware';
import { loadConfig } from './config';

async function bootstrap(): Promise<void> {
  const config = loadConfig();
  mongoose.set('autoIndex', false);
  mongoose.set('autoCreate', false);
  await mongoose.connect(config.MONGODB_URI);
  const app = await NestFactory.create(AppModule, { bufferLogs: true });
  app.getHttpAdapter().getInstance().set('trust proxy', 1);
  app.use(requestIdMiddleware);
  app.use(securityHeadersMiddleware);
  app.setGlobalPrefix('api');
  app.useGlobalFilters(new HttpExceptionFilter());
  app.enableShutdownHooks();
  await app.listen(config.PORT, '0.0.0.0');
  console.log(JSON.stringify({ level: 'info', message: 'api_started', port: config.PORT }));
}

void bootstrap().catch((error: unknown) => {
  const detail = error instanceof Error ? `${error.name}: ${error.message}` : String(error);

  console.error(
    JSON.stringify({
      level: 'error',
      message: 'api_start_failed',
      error: detail,
    }),
  );

  process.exitCode = 1;
});
