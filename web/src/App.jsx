import React, { useEffect, useState } from 'react';
import Documents from './pages/Documents.jsx';
import Chat from './pages/Chat.jsx';
import Eval from './pages/Eval.jsx';
import { api } from './api.js';

const TABS = [
  { id: 'chat', label: 'المحادثة', icon: '💬' },
  { id: 'documents', label: 'المستندات', icon: '📄' },
  { id: 'eval', label: 'التقييم', icon: '📊' },
];

export default function App() {
  const [tab, setTab] = useState('chat');
  const [health, setHealth] = useState(null);
  const [documentsVersion, setDocumentsVersion] = useState(0);

  const refreshHealth = () =>
    api.health().then(setHealth).catch(() => setHealth({ status: 'error' }));

  useEffect(() => {
    refreshHealth();
    const timer = setInterval(refreshHealth, 20000);
    return () => clearInterval(timer);
  }, []);

  const providerLabel = {
    groq: `Groq · ${health?.answerModel || 'نشط'}`,
    ollama: 'Ollama · محلي',
    extractive: 'استخراجي (بدون موديل)',
  }[health?.provider] || '…';

  return (
    <div className="app">
      <header className="topbar">
        <div className="brand">
          <div className="brand-mark">DC</div>
          <div>
            <h1>DocChat</h1>
            <p>اسأل مستنداتك، والإجابة بمصدرها</p>
          </div>
        </div>

        <nav className="tabs">
          {TABS.map((item) => (
            <button
              key={item.id}
              className={`tab ${tab === item.id ? 'active' : ''}`}
              onClick={() => setTab(item.id)}
            >
              <span aria-hidden>{item.icon}</span> {item.label}
            </button>
          ))}
        </nav>

        <div className="status">
          <span className={`dot ${health?.db === 'connected' ? 'ok' : 'bad'}`} />
          <span>{health?.db === 'connected' ? 'MongoDB متصل' : 'MongoDB غير متصل'}</span>
          <span className={`dot ${health?.pineconeConfigured ? 'ok' : 'bad'}`} />
          <span>{health?.pineconeConfigured ? 'Pinecone جاهز' : 'مفتاح Pinecone ناقص'}</span>
          <span className="badge">{providerLabel}</span>
        </div>
      </header>

      <main className="content">
        {tab === 'chat' && <Chat health={health} documentsVersion={documentsVersion} />}
        {tab === 'documents' && (
          <Documents
            health={health}
            onChanged={() => {
              setDocumentsVersion((value) => value + 1);
              refreshHealth();
            }}
          />
        )}
        {tab === 'eval' && <Eval health={health} />}
      </main>

      <footer className="footer">
        <span>DocChat · RAG على MongoDB + Pinecone · إجابات موثقة بالمصدر ورقم الصفحة</span>
        <span>{health?.chunks ? `${health.chunks} مقطع مفهرس` : ''}</span>
      </footer>
    </div>
  );
}
