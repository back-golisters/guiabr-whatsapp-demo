export type WhatsAppMediaKind = 'image' | 'audio' | 'document' | 'video';

export type OutboundMessage =
  | { kind: 'text'; text: string }
  | {
      kind: WhatsAppMediaKind;
      mediaId: string;
      mimeType: string;
      caption?: string;
      filename?: string;
    };

export interface MediaPayload {
  buffer: Buffer;
  mimeType: string;
}

export interface WhatsAppProvider {
  /** Nome do provider, só pra aparecer na UI qual canal está "ativo" na demo. */
  readonly name: string;

  /**
   * Envia uma mensagem (texto ou mídia) para um contato.
   * Em produção isso dispara a chamada HTTP real pra API do canal
   * (Meta Cloud API, Blip, 360dialog, etc).
   */
  sendMessage(to: string, message: OutboundMessage): Promise<{ providerMessageId: string }>;

  /**
   * Sobe um arquivo (imagem/áudio/documento/vídeo) pro canal e devolve o
   * id de mídia usado depois em `sendMessage`. Evita precisar de uma URL
   * pública: o arquivo vai direto, em bytes, pro provider.
   */
  uploadMedia(buffer: Buffer, mimeType: string, filename: string): Promise<{ mediaId: string }>;

  /**
   * Resolve um id de mídia (de algo que nós enviamos ou que o contato
   * mandou) pros bytes reais, pra poder servir pro front.
   */
  getMedia(mediaId: string): Promise<MediaPayload>;
}

export const WHATSAPP_PROVIDER = Symbol('WHATSAPP_PROVIDER');
