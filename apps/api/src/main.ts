import 'reflect-metadata';
import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { API_PREFIX, configureApp } from './app.setup';

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create(AppModule);
  const config = configureApp(app);
  app.enableShutdownHooks();

  await app.listen(config.port);
  Logger.log(
    `API listening on http://localhost:${config.port}/${API_PREFIX} (${config.nodeEnv})`,
    'Bootstrap',
  );
}

bootstrap().catch((error: unknown) => {
  Logger.error('API failed to start', error instanceof Error ? error.stack : String(error), 'Bootstrap');
  process.exit(1);
});
