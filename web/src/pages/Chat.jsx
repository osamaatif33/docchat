import React, { useEffect, useRef, useState } from 'react';
import { api } from '../api.js';

const SUGGESTIONS = {
  docs: [
    'كام مدة الاختبار للعامل الجديد؟',
    'إيه غرامة التأخير في سداد الإيجار؟',
    'نسبة التوفر المضمونة في اتفاقية مستوى الخدمة كام؟',
    'What notice period applies for termination for convenience?',
    'How long do the confidentiality obligations survive?',
  ],
  free: [
    'إيه الفرق بين RAG والـfine-tuning؟',
    'اشرحلي إيه هو الـembedding في سطرين.',
    'What is cosine similarity?',
  ],
};

const PROVIDER_LABEL = {
  groq: 'Groq',
  ollama: 'Ollama',
  extractive: 'استخراجي',
  none: 'بدون سياق',
};

function Message({ message }) {
  const [openSources, setOpenSources] = useState(false);
  const isUser = message.role === 'user';
  return (
    <div className={`message ${isUser ? 'user' : 'assistant'}`}>
      <div className="bubble">
        <div className="bubble-text">{message.content}</div>
        {!isUser && message.mode === 'free' && (
          <div className="free-notice">🌐 إجابة من معرفة الموديل العامة — مش من مستنداتك، ومفيش مراجع.</div>
        )}
        {!isUser && message.citations?.length > 0 && (
          <div className="citations">
            {message.citations.map((citation, index) => (
              <span className="citation" key={`${citation.document}-${citation.page}-${index}`}>
                📎 {citation.document} — صفحة {citation.page}
              </span>
            ))}
          </div>
        )}
        {!isUser && message.sources?.length > 0 && (
          <div className="sources">
            <button className="link" onClick={() => setOpenSources((value) => !value)}>
              {openSources ? 'إخفاء المقاطع المسترجعة' : `عرض المقاطع المسترجعة (${message.sources.length})`}
            </button>
            {openSources && (
              <ul>
                {message.sources.map((source, index) => (
                  <li key={index}>
                    <div className="source-head">
                      <span>{source.document}</span>
                      <span className="muted">صفحة {source.page}</span>
                      <span className="score">{(source.score ?? 0).toFixed(3)}</span>
                    </div>
                    <p>{source.text}</p>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
        {!isUser && (
          <div className="meta-line">
            <span className="chip">{PROVIDER_LABEL[message.provider] || message.provider || '—'}</span>
            {message.latencyMs ? <span className="muted">{message.latencyMs} مللي ثانية</span> : null}
            {message.refused ? <span className="chip warn">امتنع عن الإجابة</span> : null}
          </div>
        )}
      </div>
    </div>
  );
}

/** Models sometimes wrap words in **markdown**; the chat renders plain text. */
const cleanAnswer = (text) => String(text || '').replace(/\*\*/g, '').replace(/^#+\s*/gm, '');

export default function Chat({ documentsVersion }) {
  const [mode, setMode] = useState('docs');
  const [messages, setMessages] = useState([]);
  const [question, setQuestion] = useState('');
  const [conversationId, setConversationId] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const bottomRef = useRef(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, loading]);

  const ask = async (text) => {
    const value = (text ?? question).trim();
    if (!value || loading) return;
    setQuestion('');
    setError('');
    setMessages((current) => [...current, { role: 'user', content: value }]);
    setLoading(true);
    try {
      const response = await api.ask(value, conversationId, mode);
      setConversationId(response.conversationId);
      setMessages((current) => [
        ...current,
        {
          role: 'assistant',
          content: cleanAnswer(response.answer),
          citations: response.citations,
          sources: response.sources,
          provider: response.provider,
          latencyMs: response.latencyMs,
          refused: response.refused,
          mode: response.mode,
        },
      ]);
    } catch (cause) {
      setError(cause.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="page chat-page">
      <div className="page-head">
        <div>
          <h2>المحادثة</h2>
          <p className="muted">
            {mode === 'docs'
              ? 'اسأل بالعربي أو بالإنجليزي — الإجابة تطلع بنفس لغة السؤال، ومعاها اسم الملف ورقم الصفحة. لو الإجابة مش في المستندات هيقولك كده بدل ما يخترع.'
              : 'المود الحر: الإجابة من معرفة الموديل العامة، مش من مستنداتك، ومفيش مراجع ولا صفحات. مناسب للأسئلة العامة والمفاهيم.'}
          </p>
        </div>
        {messages.length > 0 && (
          <button
            className="btn ghost"
            onClick={() => { setMessages([]); setConversationId(null); setError(''); }}
          >
            محادثة جديدة
          </button>
        )}
      </div>

      <div className="chat-card">
        <div className="mode-switch" role="tablist" aria-label="مصدر الإجابة">
          <button
            className={`mode-btn ${mode === 'docs' ? 'active' : ''}`}
            onClick={() => { setMode('docs'); setMessages([]); setConversationId(null); }}
          >
            📄 مستنداتي
          </button>
          <button
            className={`mode-btn ${mode === 'free' ? 'active' : ''}`}
            onClick={() => { setMode('free'); setMessages([]); setConversationId(null); }}
          >
            🌐 اسأل بحري
          </button>
          <span className="mode-hint muted">
            {mode === 'docs' ? 'إجابة موثقة من ملفاتك' : 'إجابة من معرفة الموديل — مش من ملفاتك'}
          </span>
        </div>
        <div className="messages">
          {messages.length === 0 && (
            <div className="empty-chat">
              <h3>اسأل عن أي حاجة في مستنداتك</h3>
              <p className="muted">جرّب أحد الأسئلة دي:</p>
              <div className="suggestions">
                {SUGGESTIONS[mode].map((suggestion) => (
                  <button key={suggestion} className="suggestion" onClick={() => ask(suggestion)}>
                    {suggestion}
                  </button>
                ))}
              </div>
            </div>
          )}
          {messages.map((message, index) => <Message key={index} message={message} />)}
          {loading && (
            <div className="message assistant">
              <div className="bubble loading-bubble">
                <span className="spinner" /> بيدوّر في المستندات ويصيغ الإجابة...
              </div>
            </div>
          )}
          <div ref={bottomRef} />
        </div>

        {error && <div className="notice error">{error}</div>}

        <form
          className="composer"
          onSubmit={(event) => { event.preventDefault(); ask(); }}
        >
          <textarea
            value={question}
            onChange={(event) => setQuestion(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && !event.shiftKey) {
                event.preventDefault();
                ask();
              }
            }}
            placeholder="اكتب سؤالك هنا... (Enter للإرسال)"
            rows={1}
          />
          <button className="btn primary" type="submit" disabled={loading || !question.trim()}>
            إرسال
          </button>
        </form>
      </div>
    </div>
  );
}
