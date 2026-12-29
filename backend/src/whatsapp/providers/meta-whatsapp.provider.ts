import { Injectable } from '@nestjs/common';
import {
  MediaPayload,
  OutboundMessage,
  WhatsAppProvider,
} from './whatsapp-provider.interface';

const GRAPH_API_VERSION = 'v20.0';

/**
 * Referência de como fica a integração real com a Cloud API da Meta
 * (WhatsApp Business Platform). Não está ligado por padrão na demo —
 * ative com WHATSAPP_PROVIDER=meta e as variáveis META_WHATSAPP_* no .env.
 *
 * O recebimento de mensagens, nesse provider, não acontece aqui: a Meta
 * chama o endpoint público POST /whatsapp/webhook (configurado no painel
 * do Meta for Developers) e esse mesmo controller trata a mensagem.
 */
@Injectable()
export class MetaWhatsAppProvider implements WhatsAppProvider {
  readonly name = 'meta';

  private readonly token = process.env.META_WHATSAPP_TOKEN;
  private readonly phoneNumberId = process.env.META_WHATSAPP_PHONE_NUMBER_ID;

  async sendMessage(to: string, message: OutboundMessage): Promise<{ providerMessageId: string }> {
    const url = `https://graph.facebook.com/${GRAPH_API_VERSION}/${this.phoneNumberId}/messages`;

    const body =
      message.kind === 'text'
        ? {
            messaging_product: 'whatsapp',
            to,
            type: 'text',
            text: { body: message.text },
          }
        : {
            messaging_product: 'whatsapp',
            to,
            type: message.kind,
            [message.kind]: {
              id: message.mediaId,
              ...(message.caption ? { caption: message.caption } : {}),
              ...(message.kind === 'document' && message.filename
                ? { filename: message.filename }
                : {}),
            },
          };

    const response = await fetch(url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${this.token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
    });

    if (!response.ok) {
      const errorBody = await response.text();
      throw new Error(`Falha ao enviar mensagem via Meta Cloud API: ${errorBody}`);
    }

    const data = (await response.json()) as { messages?: { id: string }[] };
    return { providerMessageId: data.messages?.[0]?.id ?? 'unknown' };
  }

  /**
   * Envia os bytes do arquivo pro endpoint de mídia da Cloud API. Isso
   * dispensa ter uma URL pública: o arquivo sobe direto pra Meta e volta
   * só um id, usado depois em `sendMessage`.
   */
  async uploadMedia(
    buffer: Buffer,
    mimeType: string,
    filename: string,
  ): Promise<{ mediaId: string }> {
    const url = `https://graph.facebook.com/${GRAPH_API_VERSION}/${this.phoneNumberId}/media`;

    const form = new FormData();
    form.append('messaging_product', 'whatsapp');
    const arrayBuffer = new ArrayBuffer(buffer.byteLength);
    new Uint8Array(arrayBuffer).set(buffer);
    form.append('file', new Blob([arrayBuffer], { type: mimeType }), filename);

    const response = await fetch(url, {
      method: 'POST',
      headers: { Authorization: `Bearer ${this.token}` },
      body: form,
    });

    if (!response.ok) {
      const errorBody = await response.text();
      throw new Error(`Falha ao subir mídia na Meta Cloud API: ${errorBody}`);
    }

    const data = (await response.json()) as { id: string };
    return { mediaId: data.id };
  }

  /**
   * Resolução em duas etapas que a Cloud API exige: primeiro pega a URL
   * temporária (assinada, expira) do id de mídia, depois baixa os bytes —
   * as duas chamadas precisam do mesmo Bearer token.
   */
  async getMedia(mediaId: string): Promise<MediaPayload> {
    const metaUrl = `https://graph.facebook.com/${GRAPH_API_VERSION}/${mediaId}`;
    const metaResponse = await fetch(metaUrl, {
      headers: { Authorization: `Bearer ${this.token}` },
    });

    if (!metaResponse.ok) {
      const errorBody = await metaResponse.text();
      throw new Error(`Falha ao resolver mídia na Meta Cloud API: ${errorBody}`);
    }

    const { url, mime_type: mimeType } = (await metaResponse.json()) as {
      url: string;
      mime_type: string;
    };

    const fileResponse = await fetch(url, {
      headers: { Authorization: `Bearer ${this.token}` },
    });

    if (!fileResponse.ok) {
      throw new Error('Falha ao baixar os bytes da mídia na Meta Cloud API');
    }

    const buffer = Buffer.from(await fileResponse.arrayBuffer());
    return { buffer, mimeType };
  }
}
