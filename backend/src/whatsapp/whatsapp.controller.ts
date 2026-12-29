import {
  Body,
  Controller,
  Get,
  Logger,
  Param,
  Post,
  Query,
  Res,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Response } from 'express';
import { SendMessageDto } from './dto/send-message.dto';
import { ChatMessageKind, WhatsappService } from './whatsapp.service';

interface MetaWebhookMediaObject {
  id: string;
  mime_type: string;
  caption?: string;
  filename?: string;
}

interface MetaWebhookPayload {
  entry?: Array<{
    changes?: Array<{
      value?: {
        messages?: Array<{
          from: string;
          type?: string;
          text?: { body?: string };
          image?: MetaWebhookMediaObject;
          audio?: MetaWebhookMediaObject;
          document?: MetaWebhookMediaObject;
          video?: MetaWebhookMediaObject;
        }>;
        statuses?: Array<{
          id: string;
          status: string;
          errors?: Array<{ code: number; title: string; message?: string }>;
        }>;
      };
    }>;
  }>;
}

const MEDIA_KINDS: ChatMessageKind[] = ['image', 'audio', 'document', 'video'];

@Controller('whatsapp')
export class WhatsappController {
  private readonly logger = new Logger(WhatsappController.name);

  constructor(private readonly whatsappService: WhatsappService) {}

  @Get('provider')
  getProvider() {
    return { provider: this.whatsappService.providerName };
  }

  @Get('conversations/:id')
  getConversation(@Param('id') id: string) {
    return this.whatsappService.getConversation(id) ?? { id, messages: [] };
  }

  @Post('messages')
  async sendMessage(@Body() dto: SendMessageDto) {
    return this.whatsappService.sendMessage(dto.conversationId, {
      kind: dto.kind,
      text: dto.text,
      mediaId: dto.mediaId,
      mimeType: dto.mimeType,
      caption: dto.caption,
      filename: dto.filename,
    });
  }

  /**
   * Recebe um arquivo (imagem/áudio/documento/vídeo) do front e sobe pro
   * provider ativo. O id devolvido é usado em seguida em POST /messages.
   */
  @Post('media')
  @UseInterceptors(FileInterceptor('file'))
  async uploadMedia(@UploadedFile() file: Express.Multer.File) {
    if (!file) {
      return { error: 'Nenhum arquivo enviado' };
    }
    return this.whatsappService.uploadMedia(file.buffer, file.mimetype, file.originalname);
  }

  /**
   * Serve os bytes de uma mídia (enviada por nós ou recebida do contato),
   * resolvendo o id através do provider ativo. No provider Meta isso faz
   * o download real (com o token) e repassa pro front, que não tem como
   * (nem deveria) guardar esse token.
   */
  @Get('media/:id')
  async getMedia(@Param('id') id: string, @Res() res: Response) {
    const { buffer, mimeType } = await this.whatsappService.getMedia(id);
    res.setHeader('Content-Type', mimeType);
    res.send(buffer);
  }

  /**
   * Handshake de verificação que a Meta faz uma vez, ao cadastrar a URL do
   * webhook no painel do app. Precisa devolver exatamente o hub.challenge
   * recebido, em texto puro, quando o verify_token bate com o configurado.
   */
  @Get('webhook')
  verifyWebhook(@Query() query: Record<string, string>) {
    const mode = query['hub.mode'];
    const token = query['hub.verify_token'];
    const challenge = query['hub.challenge'];

    if (mode === 'subscribe' && token === process.env.META_WEBHOOK_VERIFY_TOKEN) {
      return challenge;
    }
    return 'Forbidden';
  }

  /**
   * Endpoint real de webhook: é esse endereço (público, com HTTPS) que
   * seria cadastrado no painel da Meta pra receber mensagens novas. Faz o
   * parsing do formato da Cloud API — texto e mídia — e repassa pro mesmo
   * fluxo que o provider mock usa pra simular uma mensagem recebida.
   */
  @Post('webhook')
  receiveWebhook(@Body() payload: MetaWebhookPayload) {
    this.logger.log(`Webhook recebido: ${JSON.stringify(payload)}`);

    const value = payload.entry?.[0]?.changes?.[0]?.value;
    const message = value?.messages?.[0];
    const status = value?.statuses?.[0];

    if (status) {
      this.logger.log(
        `Status da mensagem ${status.id}: ${status.status}${
          status.errors ? ` | erro: ${JSON.stringify(status.errors)}` : ''
        }`,
      );
    }

    if (message) {
      const kind = (message.type ?? 'text') as ChatMessageKind;

      if (kind === 'text') {
        this.whatsappService.handleIncomingMessage({
          from: message.from,
          kind: 'text',
          text: message.text?.body ?? '',
        });
      } else if (MEDIA_KINDS.includes(kind)) {
        const media = message[kind as 'image' | 'audio' | 'document' | 'video'];
        if (media) {
          this.whatsappService.handleIncomingMessage({
            from: message.from,
            kind,
            mediaId: media.id,
            mimeType: media.mime_type,
            caption: media.caption,
            filename: media.filename,
          });
        }
      }
    }
    return { received: true };
  }
}
