# Roteiro de apresentação — Arquitetura da integração WhatsApp (Guia BR)

Repo: https://github.com/back-golisters/guiabr-whatsapp-demo

Roteiro técnico, com os snippets reais do código (não pseudocódigo) pra
mostrar na tela enquanto apresenta.

---

## 1. Abertura (1 min)

> "Vou mostrar a arquitetura que desenhamos pra integração com WhatsApp:
> como o sistema troca de canal sem reescrever nada, e a prova de que a
> conexão real com a Meta já funciona na camada de API."

---

## 2. Visão geral da arquitetura (3 min)

```
┌─────────────┐      HTTP       ┌──────────────┐   injeta via DI   ┌──────────────────┐
│  Frontend    │ ────────────▶  │  Controller   │ ─────────────────▶ │ WhatsAppProvider  │
│  (React)     │ ◀────────────  │  + Service    │ ◀───────────────── │   (interface)     │
└─────────────┘                 └──────────────┘                    └─────────┬─────────┘
                                        ▲                                       │
                                        │ webhook (mensagem recebida)    ┌──────┴──────┐
                                        └─────────────────────────────  │ Mock │ Meta  │
                                                                         └──────┴──────┘
```

**A ideia central:** o Controller e o Service **nunca falam direto com a
Meta**. Eles falam com uma *interface* (`WhatsAppProvider`). Quem
implementa essa interface pode ser o mock (hoje) ou a Meta Cloud API
(amanhã) — o resto do sistema não sabe a diferença.

---

## 3. A peça central: a interface `WhatsAppProvider`

📄 `backend/src/whatsapp/providers/whatsapp-provider.interface.ts`

```ts
export interface WhatsAppProvider {
  readonly name: string;

  sendMessage(to: string, message: OutboundMessage): Promise<{ providerMessageId: string }>;

  uploadMedia(buffer: Buffer, mimeType: string, filename: string): Promise<{ mediaId: string }>;

  getMedia(mediaId: string): Promise<MediaPayload>;
}
```

> "Três métodos. Qualquer canal — Meta, Blip, 360dialog — só precisa
> implementar esses três. O resto do sistema inteiro (controller, service,
> frontend) não muda uma linha."

---

## 4. A troca de canal é uma variável de ambiente

📄 `backend/src/whatsapp/whatsapp.module.ts`

```ts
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
}
```

> "Isso é injeção de dependência do NestJS. `WHATSAPP_PROVIDER=mock` na
> demo de hoje, `WHATSAPP_PROVIDER=meta` em produção — zero mudança de
> código."

---

## 5. O Service não sabe qual provider está por trás

📄 `backend/src/whatsapp/whatsapp.service.ts`

```ts
async sendMessage(conversationId: string, input: SendMessageInput): Promise<ChatMessage> {
  const conversation = this.requireConversation(conversationId);
  const kind = input.kind ?? 'text';

  // ...monta a mensagem pra salvar na conversa e emitir pro front...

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
```

> "Repara: `this.provider.sendMessage(...)` — o Service não sabe, nem
> precisa saber, se isso vai simular uma resposta ou chamar a Graph API de
> verdade."

---

## 6. A implementação real: `MetaWhatsAppProvider`

📄 `backend/src/whatsapp/providers/meta-whatsapp.provider.ts`

**Envio de mensagem (texto ou mídia):**

```ts
async sendMessage(to: string, message: OutboundMessage) {
  const url = `https://graph.facebook.com/v20.0/${this.phoneNumberId}/messages`;

  const body =
    message.kind === 'text'
      ? { messaging_product: 'whatsapp', to, type: 'text', text: { body: message.text } }
      : {
          messaging_product: 'whatsapp',
          to,
          type: message.kind,
          [message.kind]: { id: message.mediaId, caption: message.caption },
        };

  const response = await fetch(url, {
    method: 'POST',
    headers: { Authorization: `Bearer ${this.token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });

  const data = await response.json();
  return { providerMessageId: data.messages?.[0]?.id ?? 'unknown' };
}
```

**Upload de mídia — sem precisar de URL pública:**

```ts
async uploadMedia(buffer: Buffer, mimeType: string, filename: string) {
  const url = `https://graph.facebook.com/v20.0/${this.phoneNumberId}/media`;
  const form = new FormData();
  form.append('messaging_product', 'whatsapp');
  form.append('file', new Blob([buffer], { type: mimeType }), filename);

  const response = await fetch(url, {
    method: 'POST',
    headers: { Authorization: `Bearer ${this.token}` },
    body: form,
  });

  const data = await response.json();
  return { mediaId: data.id };
}
```

> "Ponto importante pra equipe técnica: o arquivo vai **direto em bytes**
> pra Meta via multipart/form-data. A gente não precisa hospedar a
> imagem/documento em lugar nenhum público — resolve um problema real que
> tivemos durante os testes (expor localhost)."

**Download de mídia recebida — processo em duas etapas da própria Meta:**

```ts
async getMedia(mediaId: string) {
  // 1. Resolve o id pra uma URL assinada (temporária, expira)
  const metaResponse = await fetch(`https://graph.facebook.com/v20.0/${mediaId}`, {
    headers: { Authorization: `Bearer ${this.token}` },
  });
  const { url, mime_type: mimeType } = await metaResponse.json();

  // 2. Baixa os bytes dessa URL — ainda precisa do mesmo Bearer token
  const fileResponse = await fetch(url, { headers: { Authorization: `Bearer ${this.token}` } });
  const buffer = Buffer.from(await fileResponse.arrayBuffer());
  return { buffer, mimeType };
}
```

---

## 7. Os endpoints HTTP (Controller)

📄 `backend/src/whatsapp/whatsapp.controller.ts`

```ts
@Post('messages')
async sendMessage(@Body() dto: SendMessageDto) {
  return this.whatsappService.sendMessage(dto.conversationId, { ...dto });
}

@Post('media')
@UseInterceptors(FileInterceptor('file'))
async uploadMedia(@UploadedFile() file: Express.Multer.File) {
  return this.whatsappService.uploadMedia(file.buffer, file.mimetype, file.originalname);
}

@Get('media/:id')
async getMedia(@Param('id') id: string, @Res() res: Response) {
  const { buffer, mimeType } = await this.whatsappService.getMedia(id);
  res.setHeader('Content-Type', mimeType);
  res.send(buffer);
}
```

**Webhook — handshake de verificação (a Meta chama isso uma vez, ao
cadastrar a URL no painel):**

```ts
@Get('webhook')
verifyWebhook(@Query() query: Record<string, string>) {
  const mode = query['hub.mode'];
  const token = query['hub.verify_token'];
  const challenge = query['hub.challenge'];

  if (mode === 'subscribe' && token === process.env.META_WEBHOOK_VERIFY_TOKEN) {
    return challenge; // precisa devolver em texto puro, exatamente assim
  }
  return 'Forbidden';
}
```

**Webhook — recebimento real de mensagens (texto ou mídia) do contato:**

```ts
@Post('webhook')
receiveWebhook(@Body() payload: MetaWebhookPayload) {
  const message = payload.entry?.[0]?.changes?.[0]?.value?.messages?.[0];
  if (!message) return { received: true };

  const kind = (message.type ?? 'text') as ChatMessageKind;

  if (kind === 'text') {
    this.whatsappService.handleIncomingMessage({ from: message.from, kind: 'text', text: message.text?.body });
  } else {
    const media = message[kind]; // image | audio | document | video
    this.whatsappService.handleIncomingMessage({
      from: message.from, kind, mediaId: media.id, mimeType: media.mime_type, caption: media.caption,
    });
  }
  return { received: true };
}
```

> "Esse endpoint é exatamente o mesmo, não importa se a mensagem é
> enviada pelo mock pra simular, ou se vem de verdade da Meta."

---

## 8. O frontend: upload de arquivo em 3 passos

📄 `frontend/src/components/ChatWindow.tsx`

```ts
async function handleFileSelected(event: React.ChangeEvent<HTMLInputElement>) {
  const file = event.target.files?.[0];

  // 1. Sobe o arquivo, recebe um mediaId
  const form = new FormData();
  form.append('file', file);
  const uploadRes = await fetch(`${apiUrl}/whatsapp/media`, { method: 'POST', body: form });
  const { mediaId } = await uploadRes.json();

  // 2. Detecta o tipo pelo MIME (image/ -> image, audio/ -> audio, etc.)
  const kind = kindFromMimeType(file.type);

  // 3. Manda a mensagem referenciando o mediaId (não o arquivo de novo)
  await fetch(`${apiUrl}/whatsapp/messages`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ conversationId: 'demo', kind, mediaId, mimeType: file.type, filename: file.name }),
  });
}
```

> "Upload e envio são duas chamadas separadas de propósito — é o mesmo
> padrão que a própria Cloud API usa (`/media` depois `/messages`), então
> o frontend já fala a 'língua' certa desde a demo."

---

## 9. Demo ao vivo (5 min)

1. `localhost:5173` → tela inicial com ícone do WhatsApp → clica pra
   entrar no chat.
2. Manda uma mensagem de texto → mostra a resposta simulada chegando via
   WebSocket.
3. Clica no 📎 → sobe uma imagem → aponta pro Network tab do navegador:
   `POST /whatsapp/media` (201) seguido de `POST /whatsapp/messages`
   (201) — exatamente o fluxo do snippet acima.
4. Mostra a bolha renderizando a imagem, e a resposta automática que às
   vezes vem com imagem também (prova de recebimento de mídia).

---

## 10. Prova técnica — conexão real com a Meta (3 min)

```bash
curl -X POST "https://graph.facebook.com/v20.0/{phone_number_id}/messages" \
  -H "Authorization: Bearer {token}" \
  -d '{"messaging_product":"whatsapp","to":"...","type":"template", ...}'

# Resposta real da Meta:
{"messages":[{"id":"wamid...","message_status":"accepted"}]}
```

Mostra o painel da Meta Business: app `Guia BR Integrações` (Tech
Provider próprio), WABA conectada, webhook verificado, pagamento ativo.

---

## 11. Status e bloqueio atual (2 min)

> "A Meta exige verificação de negócio aprovada antes de liberar envio
> pra números no Brasil em contas novas. Já resolvemos pagamento e perfil
> da empresa; falta só a aprovação final da verificação de identidade."

Erro técnico, se perguntarem: `130497` — "Business account is restricted
from messaging users in this country" — bloqueio de compliance da Meta,
não bug nosso. A API aceita e processa a chamada (`"accepted"`); quem
segura a entrega final é esse checklist de conta.

---

## 12. Roadmap

| Etapa | Status |
|---|---|
| Arquitetura (provider pattern, endpoints, DTOs) | ✅ Pronto |
| Frontend com upload/renderização de mídia | ✅ Pronto |
| Conta Meta (pagamento, perfil) | ✅ Resolvido |
| Verificação de negócio | 🟡 Em andamento |
| Número de telefone de produção | ⬜ Próximo passo |
| Deploy em produção | ⬜ Planejado |

---

## 13. Perguntas prováveis

- **"Quanto custa?"** → Conversas de serviço (iniciadas pelo usuário) são
  gratuitas até um volume mensal; conversas iniciadas pela empresa
  (marketing/utilidade) são pagas por conversa, variando por país.
- **"Quando fica pronto?"** → Depende só da aprovação da Meta na
  verificação de negócio; depois é registrar o número de produção.
- **"Por que não Blip?"** → Decisão já tomada: controle total, sem custo
  de BSP terceiro, dados ficam só com a gente (Tech Provider próprio).
- **"Trocar de canal no futuro é difícil?"** → Não — é exatamente o que a
  interface `WhatsAppProvider` resolve: implementa os 3 métodos pro novo
  canal, muda uma variável de ambiente.
- **"É seguro?"** → Token nunca chega no frontend; toda chamada passa
  pelo backend; mídia nunca trafega sem autenticação.
