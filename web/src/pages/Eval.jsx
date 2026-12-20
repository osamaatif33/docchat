import React, { useEffect, useState } from 'react';
import { api } from '../api.js';

const METRICS = [
  { key: 'retrievalHitRate', label: 'Retrieval hit rate', hint: 'نسبة الأسئلة اللي اتجاب فيها المقطع الصحيح' },
  { key: 'retrievalHitRateAt1', label: 'Hit@1', hint: 'المقطع الصحيح كان الأول' },
  { key: 'answerAccuracy', label: 'Answer accuracy', hint: 'الإجابة فيها المعلومات المطلوبة' },
  { key: 'citationAccuracy', label: 'Citation accuracy', hint: 'المرجع المذكور صح' },
  { key: 'refusalAccuracy', label: 'Refusal accuracy', hint: 'امتنع عن الأسئلة اللي مش في المستندات' },
];

const pct = (value) => (value == null ? '—' : `${(value * 100).toFixed(1)}%`);

export default function Eval({ health }) {
  const [questions, setQuestions] = useState([]);
  const [run, setRun] = useState(null);
  const [runs, setRuns] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    api.evalQuestions().then((data) => setQuestions(data.questions)).catch(() => {});
    api.evalRuns()
      .then((data) => {
        setRuns(data.runs);
        // Show the last finished run on load, so the numbers survive a page refresh.
        const last = (data.runs || []).find((item) => item.status === 'done' && item.metrics);
        if (last) setRun((current) => current || last);
      })
      .catch(() => {});
  }, []);

  const start = async () => {
    setLoading(true);
    setError('');
    try {
      const data = await api.runEval();
      setRun(data.run);
      const refreshed = await api.evalRuns();
      setRuns(refreshed.runs);
    } catch (cause) {
      setError(cause.message);
    } finally {
      setLoading(false);
    }
  };

  const metrics = run?.metrics;
  const arabic = questions.filter((question) => question.lang === 'ar').length;
  const english = questions.filter((question) => question.lang === 'en').length;

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h2>التقييم</h2>
          <p className="muted">
            {questions.length} سؤال ({arabic} عربي / {english} إنجليزي) على المستندات التجريبية. التقييم
            بيقيس الاسترجاع والإجابة والمرجع والامتناع — نفس الأرقام اللي بتظهر هنا هي اللي بتتكتب في الـREADME.
          </p>
        </div>
        <button className="btn primary" onClick={start} disabled={loading}>
          {loading ? 'بشغّل التقييم...' : 'شغّل التقييم'}
        </button>
      </div>

      {error && <div className="notice error">{error}</div>}

      <div className="metrics">
        {METRICS.map((metric) => (
          <div className="metric" key={metric.key}>
            <span>{metric.label}</span>
            <strong>{metrics ? pct(metrics[metric.key]) : '—'}</strong>
            <small>{metric.hint}</small>
          </div>
        ))}
        <div className="metric">
          <span>متوسط الزمن</span>
          <strong>{metrics?.avgLatencyMs != null ? `${metrics.avgLatencyMs} ms` : '—'}</strong>
          <small>لكل سؤال (استرجاع + إجابة)</small>
        </div>
      </div>

      {run && run.results?.length > 0 && (
        <div className="card">
          <div className="card-head">
            <h3>نتيجة آخر تشغيل</h3>
            <span className="muted">
              provider: {run.provider || health?.provider} · topK: {run.topK} · {run.total} سؤال
            </span>
          </div>
          <table className="table">
            <thead>
              <tr>
                <th>#</th>
                <th>السؤال</th>
                <th>الاسترجاع</th>
                <th>الإجابة</th>
                <th>المرجع</th>
                <th>امتنع</th>
              </tr>
            </thead>
            <tbody>
              {run.results.map((result) => (
                <tr key={result.qid}>
                  <td className="mono">{result.qid}</td>
                  <td className="question-cell">
                    <div>{result.question}</div>
                    <div className="answer-preview">{result.answer}</div>
                  </td>
                  <td>{result.retrievalHit ? <span className="chip ok">✓ {result.hitRank}</span> : <span className="chip bad">✗</span>}</td>
                  <td>{result.answerCorrect ? <span className="chip ok">✓</span> : <span className="chip bad">✗</span>}</td>
                  <td>{result.citationCorrect ? <span className="chip ok">✓</span> : <span className="chip bad">✗</span>}</td>
                  <td>{result.refused ? <span className="chip warn">امتنع</span> : <span className="muted">—</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <div className="card">
        <div className="card-head">
          <h3>أسئلة التقييم</h3>
          <span className="muted">الملف: seed/questions.json</span>
        </div>
        <table className="table compact">
          <thead>
            <tr>
              <th>#</th>
              <th>اللغة</th>
              <th>السؤال</th>
              <th>المستند المتوقع</th>
              <th>الصفحة</th>
            </tr>
          </thead>
          <tbody>
            {questions.map((question) => (
              <tr key={question.qid}>
                <td className="mono">{question.qid}</td>
                <td>{question.lang === 'ar' ? 'عربي' : 'EN'}</td>
                <td>{question.question}</td>
                <td className="muted">{question.expectedDocument || '— (غير موجودة)'}</td>
                <td>{question.expectedPage || '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {runs.length > 1 && (
        <div className="card">
          <div className="card-head"><h3>تشغيلات سابقة</h3></div>
          <table className="table compact">
            <thead>
              <tr><th>التاريخ</th><th>Provider</th><th>Hit rate</th><th>Answer acc.</th><th>عدد الأسئلة</th></tr>
            </thead>
            <tbody>
              {runs.map((item) => (
                <tr key={item._id}>
                  <td className="mono">{new Date(item.createdAt).toLocaleString('ar-EG')}</td>
                  <td>{item.provider}</td>
                  <td>{pct(item.metrics?.retrievalHitRate)}</td>
                  <td>{pct(item.metrics?.answerAccuracy)}</td>
                  <td>{item.total}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
