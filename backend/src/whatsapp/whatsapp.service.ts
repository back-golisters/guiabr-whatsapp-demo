import { Inject, Injectable } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import {
  MediaPayload,
  OutboundMessage,
  WhatsAppProvider,
  WHATSAPP_PROVIDER,
} from './providers/whatsapp-provider.interface';
import { WhatsappGateway } from './whatsapp.gateway';

export type ChatMessageKind = 'text' | 'image' | 'audio' | 'document' | 'video';

export interface ChatMessage {
  id: string;
  conversationId: string;
  direction: 'outbound' | 'inbound';
  kind: ChatMessageKind;
  /** Texto da mensagem (kind=text) ou legenda da mídia, se houver. */
  text?: string;
  /** Id de mídia (nosso ou do provider) — baixável via GET /whatsapp/media/:id. */
  mediaId?: string;
  mimeType?: string;
  filename?: string;
  createdAt: string;
}

export interface Conversation {
  id: string;
  contactName: string;
  contactNumber: string;
  messages: ChatMessage[];
}

export interface SendMessageInput {
  kind?: ChatMessageKind;
  text?: string;
  mediaId?: string;
  mimeType?: string;
  caption?: string;
  filename?: string;
}

export interface IncomingMessageInput {
  from: string;
  kind?: ChatMessageKind;
  text?: string;
  mediaId?: string;
  mimeType?: string;
  caption?: string;
  filename?: string;
}

/**
 * Armazenamento só em memória, pra demo. Em produção isso seria uma
 * tabela de conversas/mensagens (como já existe no chat 1:1 da intimaSpace).
 */
@Injectable()
export class WhatsappService {
  private readonly conversations = new Map<string, Conversation>();

  constructor(
    @Inject(WHATSAPP_PROVIDER) private readonly provider: WhatsAppProvider,
    private readonly gateway: WhatsappGateway,
  ) {
    this.conversations.set('demo', {
      id: 'demo',
      contactName: 'Cliente Demo',
      contactNumber: process.env.DEMO_RECIPIENT_NUMBER ?? '+55 11 90000-0000',
      messages: [],
    });
  }

  get providerName(): string {
    return this.provider.name;
  }

  getConversation(conversationId: string): Conversation | undefined {
    return this.conversations.get(conversationId);
  }

  async sendMessage(conversationId: string, input: SendMessageInput): Promise<ChatMessage> {
    const conversation = this.requireConversation(conversationId);
    const kind = input.kind ?? 'text';

    const message: ChatMessage = {
      id: `${Date.now()}-out`,
      conversationId,
      direction: 'outbound',
      kind,
      text: kind === 'text' ? input.text : input.caption,
      mediaId: kind === 'text' ? undefined : input.mediaId,
      mimeType: kind === 'text' ? undefined : input.mimeType,
      filename: input.filename,
      createdAt: new Date().toISOString(),
    };
    conversation.messages.push(message);
    this.gateway.emitNewMessage(message);

    const outbound: OutboundMessage =
      kind === 'text'
        ? { kind: 'text', text: input.text ?? '' }
        : {
            kind,
            mediaId: input.mediaId ?? '',
            mimeType: input.mimeType ?? 'application/octet-stream',
            caption: input.caption,
            filename: input.filename,
          };

    await this.provider.sendMessage(conversation.contactNumber, outbound);

    return message;
  }

  /** Sobe um arquivo (imagem/áudio/documento/vídeo) pro provider ativo. */
  async uploadMedia(
    buffer: Buffer,
    mimeType: string,
    filename: string,
  ): Promise<{ mediaId: string }> {
    return this.provider.uploadMedia(buffer, mimeType, filename);
  }

  /** Resolve um id de mídia (nosso ou recebido do contato) pros bytes reais. */
  async getMedia(mediaId: string): Promise<MediaPayload> {
    return this.provider.getMedia(mediaId);
  }

  /**
   * Ponto de entrada de mensagens recebidas do canal de WhatsApp.
   * Em produção é chamado a partir do webhook público (ver
   * WhatsappController.receiveWebhook); na demo, o MockWhatsAppProvider
   * emite o mesmo evento pra simular a resposta do contato.
   */
  @OnEvent('whatsapp.message.received')
  handleIncomingMessage(payload: IncomingMessageInput) {
    const conversation = this.requireConversation('demo');
    const kind = payload.kind ?? 'text';

    const message: ChatMessage = {
      id: `${Date.now()}-in`,
      conversationId: conversation.id,
      direction: 'inbound',
      kind,
      text: kind === 'text' ? payload.text : (payload.caption ?? payload.text),
      mediaId: kind === 'text' ? undefined : payload.mediaId,
      mimeType: kind === 'text' ? undefined : payload.mimeType,
      filename: payload.filename,
      createdAt: new Date().toISOString(),
    };
    conversation.messages.push(message);
    this.gateway.emitNewMessage(message);
  }

  private requireConversation(conversationId: string): Conversation {
    const conversation = this.conversations.get(conversationId);
    if (!conversation) {
      throw new Error(`Conversa ${conversationId} não encontrada`);
    }
    return conversation;
  }
}
