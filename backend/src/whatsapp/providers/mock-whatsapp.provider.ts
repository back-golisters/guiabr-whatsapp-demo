import { Injectable } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { randomUUID } from 'crypto';
import {
  MediaPayload,
  OutboundMessage,
  WhatsAppProvider,
} from './whatsapp-provider.interface';

/** PNG 1x1 verde, só pra ter um fixture de imagem sem depender de arquivo externo. */
const SAMPLE_IMAGE_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';

type CannedReply =
  | { kind: 'text'; text: string }
  | { kind: 'image'; mediaId: string; mimeType: string; caption: string };

/**
 * Provider que não fala com nenhuma API externa: simula o contato
 * respondendo pelo WhatsApp, pra demonstração funcionar sem credenciais.
 *
 * Em produção, a resposta do contato chega via HTTP POST no endpoint de
 * webhook (ver WhatsappController.receiveWebhook). Aqui simulamos esse
 * mesmo caminho, emitindo o evento que o webhook real emitiria.
 */
@Injectable()
export class MockWhatsAppProvider implements WhatsAppProvider {
  readonly name = 'mock';
  private replyCount = 0;

  /** Guarda tanto mídia que "enviamos" quanto a de fixture, pra servir via getMedia. */
  private readonly media = new Map<string, MediaPayload>();

  private readonly cannedReplies: CannedReply[];

  constructor(private readonly events: EventEmitter2) {
    const sampleImageId = `mock-media-${randomUUID()}`;
    this.media.set(sampleImageId, {
      buffer: Buffer.from(SAMPLE_IMAGE_BASE64, 'base64'),
      mimeType: 'image/png',
    });

    this.cannedReplies = [
      {
        kind: 'text',
        text: 'Oi! Recebi sua mensagem 👋 Isso aqui é uma simulação do contato respondendo pelo WhatsApp.',
      },
      {
        kind: 'text',
        text: 'Legal, entendi. Isso ilustra a resposta chegando pelo webhook de entrada.',
      },
      {
        kind: 'image',
        mediaId: sampleImageId,
        mimeType: 'image/png',
        caption: 'Segue uma foto de exemplo, simulando o contato mandando mídia.',
      },
      {
        kind: 'text',
        text: 'Combinado! Em produção essa resposta viria de um número de WhatsApp de verdade.',
      },
    ];
  }

  async sendMessage(to: string, message: OutboundMessage): Promise<{ providerMessageId: string }> {
    const providerMessageId = `mock-${Date.now()}`;

    // Simula a latência de rede de uma API real.
    setTimeout(() => {
      const reply = this.cannedReplies[this.replyCount % this.cannedReplies.length];
      this.replyCount += 1;

      this.events.emit('whatsapp.message.received', {
        from: to,
        providerMessageId: `mock-reply-${Date.now()}`,
        receivedAt: new Date().toISOString(),
        ...reply,
      });
    }, 1200 + Math.random() * 800);

    return { providerMessageId };
  }

  async uploadMedia(buffer: Buffer, mimeType: string): Promise<{ mediaId: string }> {
    const mediaId = `mock-media-${randomUUID()}`;
    this.media.set(mediaId, { buffer, mimeType });
    return { mediaId };
  }

  async getMedia(mediaId: string): Promise<MediaPayload> {
    const payload = this.media.get(mediaId);
    if (!payload) {
      throw new Error(`Mídia ${mediaId} não encontrada no provider mock`);
    }
    return payload;
  }
}
