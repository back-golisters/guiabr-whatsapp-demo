# Roteiro de apresentação — Integração WhatsApp Business API (Guia BR)

## 1. Abertura (2 min) — contexto e objetivo

> "Fizemos uma pesquisa técnica sobre as opções de integração com WhatsApp
> Business API, decidimos ir direto com a Meta (Cloud API) em vez de um
> BSP como o Blip, e construímos um protótipo funcional pra validar a
> arquitetura antes de investir em produção."

Deixa claro de cara: **isso é um protótipo técnico, não o produto final**
— isso evita a pergunta "por que não tá no site ainda".

## 2. Arquitetura (5 min) — o que foi construído

```
┌─────────────┐      HTTP      ┌──────────────┐    Provider     ┌──────────────┐
│  Frontend    │ ───────────▶  │   Backend     │ ──Interface──▶  │ WhatsApp      │
│  (React)     │ ◀───────────  │   (NestJS)    │ ◀────────────── │ Provider      │
└─────────────┘                └──────────────┘                 └──────┬───────┘
                                       │                                 │
                                 webhook recebe                   ┌─────┴─────┐
                                 mensagens do                     │  mock   │  meta  │
                                 contato                          └─────────┴────────┘
```

**Ponto técnico chave:** o backend usa um **padrão de Provider
intercambiável** (`WhatsAppProvider` interface) — a lógica de negócio
(service, controller, DTOs) é 100% igual, só troca a implementação via
variável de ambiente (`WHATSAPP_PROVIDER=mock|meta`). Isso prova que:
- A arquitetura já está pronta pra produção real, só trocando a peça de
  baixo.
- Dá pra demonstrar sem depender da Meta estar no ar.

**Endpoints implementados:**

| Endpoint | Função |
|---|---|
| `POST /whatsapp/messages` | Envia mensagem (texto ou mídia) |
| `POST /whatsapp/media` | Upload de arquivo → retorna `mediaId` |
| `GET /whatsapp/media/:id` | Baixa mídia (enviada ou recebida) |
| `POST /whatsapp/webhook` | Recebe eventos da Meta (mensagens + status) |
| `GET /whatsapp/webhook` | Handshake de verificação (challenge/token) |

**Recursos de mídia suportados:** texto, imagem, áudio, documento, vídeo —
upload, envio, recebimento e renderização no front, tudo testado.

## 3. Demo ao vivo — modo MOCK primeiro (5 min)

**Por quê começar pelo mock:** garante que a demo funciona 100% sem
depender de internet/Meta estar no ar na hora H.

Roteiro de clique:
1. Abre `localhost:5173` → tela inicial com ícone do WhatsApp.
2. Clica → entra no chat.
3. Manda uma mensagem de texto → mostra a resposta simulada.
4. Clica no 📎 → sobe uma imagem → mostra preview na bolha.
5. Mostra a resposta automática que às vezes vem com imagem (prova que
   recebimento de mídia também funciona).

> "Essa é a experiência completa — texto, imagem, áudio, documento, vídeo
> — simulando exatamente o contrato de dados que a API real da Meta usa."

## 4. Prova técnica — conexão real com a Meta (5 min)

```bash
curl -X POST "https://graph.facebook.com/v25.0/{phone_number_id}/messages" \
  -H "Authorization: Bearer {token}" \
  -d '{"messaging_product":"whatsapp","to":"...","type":"template",...}'

# Resposta:
{"messages":[{"id":"wamid...","message_status":"accepted"}]}
```

Mostra também o painel da Meta (Business Manager) com:
- App registrado: **Guia BR Integrações** (Tech Provider próprio, não
  terceirizado).
- WABA conectada, webhook configurado e verificado.
- Token de acesso válido, conta com pagamento ativo.

**Mensagem chave:** *"A API aceita, autentica e processa nossas
requisições de ponta a ponta. A infraestrutura de produção já está
desenhada."*

## 5. Status real e bloqueio atual (3 min) — seja direto e honesto

> "Hoje a Meta exige **verificação de negócio** aprovada antes de liberar
> envio de mensagens pra números no Brasil com conta nova. Estamos nesse
> processo — identificamos e resolvemos método de pagamento, perfil da
> empresa (CNPJ, endereço, site), e agora estamos no passo final de
> verificação de identidade do negócio."

Erro técnico específico: `130497` — "Business account is restricted from
messaging users in this country" — bloqueio de compliance, não bug nosso.

**Enquadra como progresso, não como travamento:** "checklist de
produção", não "problema".

## 6. Roadmap e próximos passos (2 min)

| Etapa | Status |
|---|---|
| Arquitetura (provider pattern, endpoints, DTOs) | ✅ Pronto |
| Frontend com suporte a mídia completa | ✅ Pronto |
| Conta Meta (pagamento, perfil) | ✅ Resolvido |
| Verificação de negócio | 🟡 Em andamento |
| Número de telefone de produção | ⬜ Próximo passo |
| Deploy em produção (ex: Railway) | ⬜ Planejado |

## 7. Perguntas que provavelmente vão fazer

- **"Quanto custa?"** → Conversas iniciadas pelo usuário (serviço) são
  gratuitas até certo volume; conversas iniciadas pela empresa
  (marketing/utilidade) são pagas por conversa, variando por país. Mil
  primeiras conversas de serviço por mês são grátis.
- **"Quando fica pronto de verdade?"** → Depende só da aprovação da Meta
  na verificação de negócio (fora do nosso controle, pode levar de horas
  a alguns dias); depois disso é só registrar o número de produção.
- **"Por que não usamos Blip?"** → Decisão já tomada: controle total, sem
  custo de BSP terceiro, dados ficam só com a gente.
- **"Isso já está seguro?"** → Token nunca exposto ao frontend, toda
  chamada passa pelo nosso backend, mídia nunca trafega sem autenticação.

---

**Dica de condução:** demo mock primeiro (sempre funciona) → prova
técnica real (curl/painel) → bloqueio honesto como "checklist", não como
falha → roadmap curto no final. Isso mantém o controle da narrativa mesmo
que a Meta não responda ao vivo.
