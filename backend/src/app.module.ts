import { Module } from '@nestjs/common';
import { EventEmitterModule } from '@nestjs/event-emitter';
import { WhatsappModule } from './whatsapp/whatsapp.module';

@Module({
  imports: [EventEmitterModule.forRoot(), WhatsappModule],
})
export class AppModule {}
