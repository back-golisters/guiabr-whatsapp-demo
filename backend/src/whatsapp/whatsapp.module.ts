import { Module } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { WhatsappController } from './whatsapp.controller';
import { WhatsappGateway } from './whatsapp.gateway';
import { WhatsappService } from './whatsapp.service';
import { WHATSAPP_PROVIDER } from './providers/whatsapp-provider.interface';
import { MockWhatsAppProvider } from './providers/mock-whatsapp.provider';
import { MetaWhatsAppProvider } from './providers/meta-whatsapp.provider';

@Module({
  controllers: [WhatsappController],
  providers: [
    WhatsappService,
    WhatsappGateway,
    {
      provide: WHATSAPP_PROVIDER,
      useFactory: (events: EventEmitter2) => {
        // Trocar o canal de WhatsApp (mock -> Meta Cloud API, ou um
        // provider novo pro Blip) é só mudar essa variável de ambiente.
        if (process.env.WHATSAPP_PROVIDER === 'meta') {
          return new MetaWhatsAppProvider();
        }
        return new MockWhatsAppProvider(events);
      },
      inject: [EventEmitter2],
    },
  ],
})
export class WhatsappModule {}
