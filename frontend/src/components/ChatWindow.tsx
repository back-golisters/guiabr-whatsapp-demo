import { useEffect, useRef, useState } from 'react';
import { io, Socket } from 'socket.io-client';

type MessageKind = 'text' | 'image' | 'audio' | 'document' | 'video';

interface ChatMessage {
  id: string;
  direction: 'outbound' | 'inbound';
  kind: MessageKind;
  text?: string;
  mediaId?: string;
  mimeType?: string;
  filename?: string;
  createdAt: string;
}

interface Conversation {
  id: string;
  contactName: string;
  contactNumber: string;
  messages: ChatMessage[];
}

/** Deduz o "kind" da mensagem a partir do mime type do arquivo escolhido. */
function kindFromMimeType(mimeType: string): MessageKind {
  if (mimeType.startsWith('image/')) return 'image';
  if (mimeType.startsWith('audio/')) return 'audio';
  if (mimeType.startsWith('video/')) return 'video';
  return 'document';
}

export default function ChatWindow({ apiUrl }: { apiUrl: string }) {
  const [conversation, setConversation] = useState<Conversation | null>(null);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const socketRef = useRef<Socket | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    fetch(`${apiUrl}/whatsapp/conversations/demo`)
      .then((res) => res.json())
      .then(setConversation);

    const socket = io(apiUrl);
    socketRef.current = socket;
    socket.on('message', (message: ChatMessage) => {
      setConversation((prev) =>
        prev ? { ...prev, messages: [...prev.messages, message] } : prev,
      );
    });

    return () => {
      socket.disconnect();
    };
  }, [apiUrl]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [conversation?.messages.length]);

  async function handleSend() {
    const text = draft.trim();
    if (!text || sending) return;

    setSending(true);
    setDraft('');
    try {
      await fetch(`${apiUrl}/whatsapp/messages`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ conversationId: 'demo', kind: 'text', text }),
      });
    } finally {
      setSending(false);
    }
  }

  async function handleFileSelected(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file || sending) return;

    setSending(true);
    try {
      const form = new FormData();
      form.append('file', file);

      const uploadRes = await fetch(`${apiUrl}/whatsapp/media`, {
        method: 'POST',
        body: form,
      });
      const { mediaId } = (await uploadRes.json()) as { mediaId?: string };
      if (!mediaId) return;

      const caption = draft.trim();
      setDraft('');

      await fetch(`${apiUrl}/whatsapp/messages`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          conversationId: 'demo',
          kind: kindFromMimeType(file.type),
          mediaId,
          mimeType: file.type || 'application/octet-stream',
          filename: file.name,
          caption: caption || undefined,
        }),
      });
    } finally {
      setSending(false);
    }
  }

  if (!conversation) {
    return <p className="loading">Carregando conversa...</p>;
  }

  return (
    <div className="chat-window">
      <div className="chat-contact">
        <strong>{conversation.contactName}</strong>
        <span>{conversation.contactNumber}</span>
      </div>

      <div className="chat-messages">
        {conversation.messages.length === 0 && (
          <p className="chat-empty">Mande uma mensagem pra ver a conversa simulada.</p>
        )}
        {conversation.messages.map((message) => (
          <div key={message.id} className={`bubble bubble-${message.direction}`}>
            <MessageContent apiUrl={apiUrl} message={message} />
            <time>
              {new Date(message.createdAt).toLocaleTimeString('pt-BR', {
                hour: '2-digit',
                minute: '2-digit',
              })}
            </time>
          </div>
        ))}
        <div ref={bottomRef} />
      </div>

      <div className="chat-input">
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*,audio/*,video/*,.pdf,.doc,.docx"
          style={{ display: 'none' }}
          onChange={handleFileSelected}
        />
        <button
          type="button"
          className="chat-attach"
          title="Anexar imagem, áudio, vídeo ou documento"
          onClick={() => fileInputRef.current?.click()}
          disabled={sending}
        >
          📎
        </button>
        <input
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && handleSend()}
          placeholder="Digite uma mensagem..."
        />
        <button onClick={handleSend} disabled={sending || !draft.trim()}>
          Enviar
        </button>
      </div>
    </div>
  );
}

function MessageContent({ apiUrl, message }: { apiUrl: string; message: ChatMessage }) {
  const mediaUrl = message.mediaId ? `${apiUrl}/whatsapp/media/${message.mediaId}` : undefined;

  switch (message.kind) {
    case 'image':
      return (
        <>
          <img className="bubble-media-image" src={mediaUrl} alt={message.filename ?? 'imagem'} />
          {message.text && <p>{message.text}</p>}
        </>
      );
    case 'audio':
      return (
        <>
          <audio controls src={mediaUrl} />
          {message.text && <p>{message.text}</p>}
        </>
      );
    case 'video':
      return (
        <>
          <video className="bubble-media-video" controls src={mediaUrl} />
          {message.text && <p>{message.text}</p>}
        </>
      );
    case 'document':
      return (
        <>
          <a className="bubble-document" href={mediaUrl} target="_blank" rel="noreferrer">
            📄 {message.filename ?? 'Documento'}
          </a>
          {message.text && <p>{message.text}</p>}
        </>
      );
    default:
      return <p>{message.text}</p>;
  }
}
