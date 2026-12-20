import { config, answerProvider } from '../config.js';
import { detectLanguage } from './text.js';
import { normalizeArabic, stemToken } from './arabic.js';

const REFUSAL = {
  ar: 'مش موجود في المستندات.',
  en: 'Not found in the documents.',
};

const SYSTEM_PROMPT = {
  ar: `أنت مساعد عربي يجيب على الأسئلة اعتماداً على المقاطع المسترجعة من مستندات المستخدم فقط.
قواعد صارمة:
1. استخدم المعلومات الموجودة في المقاطع فقط. لا تعتمد على معرفتك العامة ولا تخمّن.
2. إذا لم تحتوِ المقاطع على الإجابة، اكتب بالحرف: "مش موجود في المستندات." بدون أي إضافة.
3. بعد كل جملة مستخرجة من مقطع، أضف الإشارة إلى المصدر بالصيغة: [اسم الملف — صفحة N].
4. اكتب الإجابة بنفس لغة السؤال، بالعربية الفصحى الواضحة، في 3 أسطر كحد أقصى.
5. لا تكرر السؤال ولا تشرح طريقة عملك.`,
  en: `You are an assistant that answers strictly from the retrieved excerpts of the user's documents.
Hard rules:
1. Use only the provided excerpts. Never rely on outside knowledge and never guess.
2. If the excerpts do not contain the answer, reply exactly: "Not found in the documents."
3. After each statement taken from an excerpt, add the source reference as: [file name — page N].
4. Answer in the same language as the question, clearly and concisely, at most 3 sentences.
5. Do not restate the question and do not explain your process.`,
};

function buildContextBlock(matches, lang) {
  return matches
    .map((match, index) => {
      const header = lang === 'ar'
        ? `[مقطع ${index + 1}] الملف: ${match.documentName} — صفحة ${match.page}`
        : `[excerpt ${index + 1}] file: ${match.documentName} — page ${match.page}`;
      return `${header}\n${match.text}`;
    })
    .join('\n\n');
}

export function citationLabel(source, lang) {
  const name = source.documentName || source.document || 'document';
  return lang === 'ar' ? `${name} — صفحة ${source.page}` : `${name} — page ${source.page}`;
}

const AR_STOPWORDS = new Set(['كام', 'قد', 'ايه', 'إيه', 'في', 'من', 'على', 'عن', 'هل', 'و', 'او', 'أو', 'اللي', 'الي', 'التي', 'الذي', 'هو', 'هي', 'مدة', 'بعد', 'قبل', 'لو', 'ان', 'أن']);
const EN_STOPWORDS = new Set(['the', 'is', 'are', 'what', 'how', 'many', 'much', 'does', 'do', 'for', 'of', 'and', 'or', 'in', 'on', 'to', 'a', 'an', 'apply', 'applies', 'period', 'long', 'which', 'that', 'this', 'it', 'be', 'with', 'by']);
const QUANTITY_HINTS = ['كام', 'قد ايه', 'قد إيه', 'كم', 'how many', 'how much', 'what is', 'what are', 'how long', 'قيمة', 'نسبة', 'مدة'];

function contentTokens(text) {
  return normalizeArabic(text)
    .split(/[^\p{L}\p{N}%]+/u)
    .filter((token) => token.length > 2 && !AR_STOPWORDS.has(token) && !EN_STOPWORDS.has(token))
    .map(stemToken)
    .filter((token) => token.length > 1);
}

function overlapRatio(haystackTokens, needleTokens) {
  if (!needleTokens.length) return 0;
  const hay = new Set(haystackTokens);
  const hits = needleTokens.filter((token) => hay.has(token)).length;
  return hits / needleTokens.length;
}

function extractiveAnswer(question, matches, lang) {
  const questionTokens = contentTokens(question);
  const asksForQuantity = QUANTITY_HINTS.some((hint) => normalizeArabic(question).includes(normalizeArabic(hint)));

  let bestRelevance = 0;
  const scored = [];
  for (const match of matches) {
    const text = String(match.text || '');
    const sentences = text
      .split(/(?<=[\.\!\?\u061F])\s+|\n+/)
      .map((sentence) => sentence.trim())
      .filter((sentence) => sentence.length > 20);
    for (const sentence of sentences) {
      const tokens = contentTokens(sentence);
      const sentenceRelevance = overlapRatio(tokens, questionTokens);
      bestRelevance = Math.max(bestRelevance, sentenceRelevance);
      const hasDigit = /[0-9\u0660-\u0669]/.test(sentence) ? 1 : 0;
      const score =
        sentenceRelevance +
        (asksForQuantity && hasDigit ? 0.35 : 0) +
        (match.score || 0) * 0.05;
      scored.push({ sentence, score, match });
    }
  }

  // Nothing in the retrieved context is really about the question: refuse
  // instead of quoting an unrelated passage.
  if (bestRelevance < 0.4) return { answer: REFUSAL[lang], refused: true };

  scored.sort((a, b) => b.score - a.score);
  const picked = [];
  const seen = new Set();
  for (const item of scored) {
    if (item.score < 0.3) break;
    const key = item.sentence.slice(0, 50);
    if (seen.has(key)) continue;
    seen.add(key);
    picked.push(item);
    if (picked.length >= 2) break;
  }
  if (!picked.length) return { answer: REFUSAL[lang], refused: true };
  const body = picked
    .map((item) => `${item.sentence} [${citationLabel(item.match, lang)}]`)
    .join(' ');
  return { answer: body, refused: false };
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** One Groq call, retried while the free tier's per-minute token budget refills. */
async function groqChat(payload, attempts = 4) {
  let lastError = '';
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    const response = await fetch(config.answer.groqUrl, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${config.answer.groqApiKey}`,
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(30000),
    });
    if (response.ok) {
      const data = await response.json();
      return (data.choices?.[0]?.message?.content || '').trim();
    }
    const detail = await response.text();
    lastError = `Groq ${response.status}: ${detail.slice(0, 200)}`;
    if (response.status !== 429 && response.status < 500) throw new Error(lastError);
    const retryAfter = Number(response.headers.get('retry-after'));
    await sleep(Math.min(Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter * 1000 : 8000, 20000));
  }
  throw new Error(lastError);
}

async function callGroq(question, matches, lang) {
  return groqChat({
    model: config.answer.groqModel,
    temperature: 0,
    max_tokens: 400,
    messages: [
      { role: 'system', content: SYSTEM_PROMPT[lang] },
      {
        role: 'user',
        content: `المقاطع المتاحة:\n${buildContextBlock(matches, lang)}\n\nالسؤال: ${question}`,
      },
    ],
  });
}

async function callOllama(question, matches, lang) {
  const response = await fetch(`${config.answer.ollamaBaseUrl}/api/chat`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      model: config.answer.ollamaModel,
      stream: false,
      options: { temperature: 0 },
      messages: [
        { role: 'system', content: SYSTEM_PROMPT[lang] },
        {
          role: 'user',
          content: `المقاطع المتاحة:\n${buildContextBlock(matches, lang)}\n\nالسؤال: ${question}`,
        },
      ],
    }),
    signal: AbortSignal.timeout(60000),
  });
  if (!response.ok) {
    const detail = await response.text();
    throw new Error(`Ollama ${response.status}: ${detail.slice(0, 200)}`);
  }
  const data = await response.json();
  return (data.message?.content || '').trim();
}

function isRefusal(answer, lang) {
  const normalized = normalizeArabic(answer);
  return normalized.includes(normalizeArabic(REFUSAL[lang])) ||
    normalized.includes(normalizeArabic(REFUSAL.ar)) ||
    normalized.includes(normalizeArabic(REFUSAL.en));
}

/**
 * Generate an answer in the language of the question, with page-level citations.
 * Provider chain: Groq → Ollama → extractive, so the endpoint never fails just
 * because no model key is configured.
 */
export async function answerQuestion(question, matches, options = {}) {
  const lang = options.lang || detectLanguage(question);
  const provider = options.provider || answerProvider();
  const started = Date.now();
  const context = matches.slice(0, options.contextCount || 5);

  if (!context.length) {
    return {
      answer: REFUSAL[lang],
      provider: 'none',
      lang,
      refused: true,
      latencyMs: Date.now() - started,
    };
  }

  let answer = '';
  let usedProvider = provider;
  let error = '';

  if (provider === 'groq') {
    try {
      answer = await callGroq(question, context, lang);
    } catch (cause) {
      error = cause.message;
      usedProvider = 'extractive';
    }
  } else if (provider === 'ollama') {
    try {
      answer = await callOllama(question, context, lang);
    } catch (cause) {
      error = cause.message;
      usedProvider = 'extractive';
    }
  } else {
    usedProvider = 'extractive';
  }

  if (!answer) {
    const fallback = extractiveAnswer(question, context, lang);
    answer = fallback.answer;
    if (usedProvider !== 'extractive') usedProvider = 'extractive';
  }

  return {
    answer,
    provider: usedProvider,
    lang,
    refused: isRefusal(answer, lang),
    latencyMs: Date.now() - started,
    error,
  };
}

const FREE_SYSTEM_PROMPT = {
  ar: `أنت مساعد عام. أجب على السؤال من معرفتك العامة فقط.
قواعد:
1. مفيش مستندات مسترجعة في المود ده، فمتقولش إنك قرأت ملفات المستخدم ومتضيفش أي مراجع.
2. لو السؤال عن معلومة حديثة أو متغيرة (أسعار، مواعيد، أخبار) نبه إنك مش متأكد ومتأكدش الرقم.
3. اكتب بنفس لغة السؤال، باختصار ووضوح، في 4 أسطر كحد أقصى.`,
  en: `You are a general assistant. Answer from your own general knowledge only.
Rules:
1. No documents are retrieved in this mode: never claim you read the user's files and never add citations.
2. For facts that change over time (prices, schedules, news) say you may be out of date instead of asserting.
3. Answer in the language of the question, clearly and briefly, at most 4 sentences.`,
};

async function callGroqFree(question, lang) {
  return groqChat({
    model: config.answer.groqModel,
    temperature: 0.3,
    max_tokens: 400,
    messages: [
      { role: 'system', content: FREE_SYSTEM_PROMPT[lang] },
      { role: 'user', content: question },
    ],
  });
}

async function callOllamaFree(question, lang) {
  const response = await fetch(`${config.answer.ollamaBaseUrl}/api/chat`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      model: config.answer.ollamaModel,
      stream: false,
      options: { temperature: 0.3 },
      messages: [
        { role: 'system', content: FREE_SYSTEM_PROMPT[lang] },
        { role: 'user', content: question },
      ],
    }),
    signal: AbortSignal.timeout(60000),
  });
  if (!response.ok) throw new Error(`Ollama ${response.status}`);
  const data = await response.json();
  return (data.message?.content || '').trim();
}

/**
 * Free mode: answer from the model's own knowledge, with no retrieval and no citations.
 * Returns provider 'none' when no model is configured, so the UI can say so plainly.
 */
export async function answerFromKnowledge(question, options = {}) {
  const lang = options.lang || detectLanguage(question);
  const provider = options.provider || answerProvider();
  const started = Date.now();
  let answer = '';
  let usedProvider = provider;
  let error = '';

  if (provider === 'groq') {
    try {
      answer = await callGroqFree(question, lang);
    } catch (cause) {
      error = cause.message;
      usedProvider = 'none';
    }
  } else if (provider === 'ollama') {
    try {
      answer = await callOllamaFree(question, lang);
    } catch (cause) {
      error = cause.message;
      usedProvider = 'none';
    }
  } else {
    usedProvider = 'none';
  }

  if (!answer) {
    answer = lang === 'ar'
      ? 'المود الحر محتاج موديل لغوي. ضيف GROQ_API_KEY أو OLLAMA_BASE_URL في الإعدادات عشان يشتغل.'
      : 'Free mode needs a language model. Set GROQ_API_KEY or OLLAMA_BASE_URL to enable it.';
    usedProvider = 'none';
  }

  return { answer, provider: usedProvider, lang, mode: 'free', refused: false, latencyMs: Date.now() - started, error };
}

export { REFUSAL };
