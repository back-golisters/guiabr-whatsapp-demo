import { useEffect, useState } from 'react';
import ChatWindow from './components/ChatWindow';
import Landing from './components/Landing';

const API_URL = 'http://localhost:3011';

export default function App() {
  const [provider, setProvider] = useState<string>('');
  const [screen, setScreen] = useState<'landing' | 'chat'>('landing');

  useEffect(() => {
    fetch(`${API_URL}/whatsapp/provider`)
      .then((res) => res.json())
      .then((data) => setProvider(data.provider))
      .catch(() => setProvider('offline'));
  }, []);

  return (
    <div className="page">
      <header className="page-header">
        <h1>Guia BR — Demonstração de integração com WhatsApp</h1>
        <span className={`provider-badge provider-${provider}`}>
          canal ativo: {provider === 'mock' ? 'simulado (mock)' : provider || '...'}
        </span>
      </header>
      {screen === 'landing' ? (
        <Landing onEnter={() => setScreen('chat')} />
      ) : (
        <ChatWindow apiUrl={API_URL} />
      )}
    </div>
  );
}
