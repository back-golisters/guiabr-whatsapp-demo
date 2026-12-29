# Guia BR — Demo de integração com WhatsApp

Mini repo de demonstração de como ficaria a integração do Guia BR com o
WhatsApp, usando a mesma stack/padrões do projeto principal (NestJS no
backend, React no frontend).

Por padrão roda **100% simulado**, sem precisar de nenhuma credencial: o
"contato" responde sozinho, pra mostrar o fluxo de ida e volta (texto,
imagem, áudio, documento, vídeo) funcionando de ponta a ponta.

## Como rodar

```bash
# backend
cd backend
npm install
cp .env.example .env
npm run start:dev    # http://localhost:3011

# frontend (outro terminal)
cd frontend
npm install
npm run dev           # http://localhost:5173
```

Abra `http://localhost:5173` → tela inicial com o ícone do WhatsApp → clica
pra entrar no chat. Manda texto ou anexa um arquivo (📎) pra ver a bolha
renderizando imagem/áudio/vídeo/documento.

## Arquitetura

A peça central é a interface `WhatsAppProvider`
(`backend/src/whatsapp/providers/whatsapp-provider.interface.ts`):

```ts
interface WhatsAppProvider {
  sendMessage(to: string, message: OutboundMessage): Promise<{ providerMessageId: string }>;
  uploadMedia(buffer: Buffer, mimeType: string, filename: string): Promise<{ mediaId: string }>;
  getMedia(mediaId: string): Promise<MediaPayload>;
}
```

Toda a lógica de negócio (service, controller, DTOs, frontend) é igual
independente do provider — só troca a implementação por variável de
ambiente:

- **`MockWhatsAppProvider`** (`WHATSAPP_PROVIDER=mock`, padrão) — simula
  envio/recebimento em memória, incluindo mídia, sem nenhuma credencial.
- **`MetaWhatsAppProvider`** (`WHATSAPP_PROVIDER=meta`) — chamada real pra
  Cloud API da Meta (WhatsApp Business Platform): autenticação, envio de
  texto/mídia, upload de mídia e parsing do webhook de entrada. Decisão de
  arquitetura: Guia BR como Tech Provider próprio, sem BSP terceiro (Blip
  foi avaliado e descartado — ver pesquisa original do projeto).

### Endpoints

| Endpoint | Função |
|---|---|
| `POST /whatsapp/messages` | Envia mensagem (texto ou mídia) |
| `POST /whatsapp/media` | Upload de arquivo → retorna `mediaId` |
| `GET /whatsapp/media/:id` | Baixa mídia (enviada ou recebida) |
| `POST /whatsapp/webhook` | Recebe eventos da Meta (mensagens + status) |
| `GET /whatsapp/webhook` | Handshake de verificação (challenge/token) |

Conversas/mensagens são só em memória — em produção seria persistido.

## Status da integração real (Meta Cloud API)

Validado tecnicamente de ponta a ponta: autenticação, envio (API responde
`"message_status":"accepted"`), upload de mídia, webhook configurado e
verificado.

**Bloqueio atual:** a conta ainda não passou pela verificação de negócio
da Meta — enquanto isso, qualquer envio pra números no Brasil retorna o
erro `130497` ("Business account is restricted from messaging users in
this country"). É um bloqueio de compliance da Meta, não um problema de
código. Resolve assim que a verificação for aprovada.

Veja [`docs/roteiro-apresentacao.md`](docs/roteiro-apresentacao.md) pro
roteiro técnico completo (arquitetura, demo, status, roadmap).
