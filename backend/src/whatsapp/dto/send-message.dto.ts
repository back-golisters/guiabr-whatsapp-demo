import { IsIn, IsOptional, IsString, MinLength, ValidateIf } from 'class-validator';

const MEDIA_KINDS = ['image', 'audio', 'document', 'video'] as const;
const ALL_KINDS = ['text', ...MEDIA_KINDS] as const;
type MessageKind = (typeof ALL_KINDS)[number];

export class SendMessageDto {
  @IsString()
  conversationId: string;

  @IsOptional()
  @IsIn(ALL_KINDS)
  kind?: MessageKind;

  /** Obrigatório quando kind é "text" (ou omitido, que é o padrão). */
  @ValidateIf((dto: SendMessageDto) => (dto.kind ?? 'text') === 'text')
  @IsString()
  @MinLength(1)
  text?: string;

  /** Id devolvido por POST /whatsapp/media, obrigatório pra qualquer tipo de mídia. */
  @ValidateIf((dto: SendMessageDto) => MEDIA_KINDS.includes(dto.kind as never))
  @IsString()
  @MinLength(1)
  mediaId?: string;

  @ValidateIf((dto: SendMessageDto) => MEDIA_KINDS.includes(dto.kind as never))
  @IsString()
  @MinLength(1)
  mimeType?: string;

  @IsOptional()
  @IsString()
  caption?: string;

  @IsOptional()
  @IsString()
  filename?: string;
}
