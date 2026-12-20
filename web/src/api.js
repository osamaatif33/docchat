const json = async (response) => {
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || `HTTP ${response.status}`);
  return data;
};

export const api = {
  health: () => fetch('/api/health').then(json),
  documents: () => fetch('/api/documents').then(json),
  upload: (file) => {
    const form = new FormData();
    form.append('file', file);
    return fetch('/api/documents', { method: 'POST', body: form }).then(json);
  },
  seed: () => fetch('/api/documents/seed', { method: 'POST' }).then(json),
  removeDocument: (id) => fetch(`/api/documents/${id}`, { method: 'DELETE' }).then(json),
  ask: (question, conversationId, mode = 'docs') =>
    fetch('/api/chat', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ question, conversationId, mode }),
    }).then(json),
  evalQuestions: () => fetch('/api/eval/questions').then(json),
  evalRuns: () => fetch('/api/eval/runs').then(json),
  runEval: () => fetch('/api/eval/run', { method: 'POST' }).then(json),
};
