import 'dotenv/config';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';

async function bootstrap() {
  const app = await NestFactory.create(AppModule, { cors: true });
  app.enableCors({ origin: true });
  const port = process.env.PORT ?? 3011;
  await app.listen(port);
  // eslint-disable-next-line no-console
  console.log(`Guia BR WhatsApp demo backend ouvindo na porta ${port}`);
}
bootstrap();
