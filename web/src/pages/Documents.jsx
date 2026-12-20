import React, { useEffect, useRef, useState } from 'react';
import { api } from '../api.js';

const STATUS_LABEL = {
  ready: { text: 'مفهرس', className: 'chip ok' },
  processing: { text: 'جاري الفهرسة', className: 'chip warn' },
  failed: { text: 'فشل', className: 'chip bad' },
};

export default function Documents({ health, onChanged }) {
  const [data, setData] = useState({ documents: [], totals: {} });
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [dragOver, setDragOver] = useState(false);
  const inputRef = useRef(null);

  const load = async () => {
    try {
      setData(await api.documents());
      setError('');
    } catch (cause) {
      setError(cause.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, []);

  const uploadFiles = async (files) => {
    const pdfs = [...files].filter((file) => file.name.toLowerCase().endsWith('.pdf'));
    if (!pdfs.length) {
      setError('اختار ملفات PDF بس.');
      return;
    }
    for (const file of pdfs) {
      setBusy(`بفهرس: ${file.name}`);
      try {
        await api.upload(file);
      } catch (cause) {
        setError(cause.message);
      }
    }
    setBusy('');
    await load();
    onChanged?.();
  };

  const seed = async () => {
    setBusy('بنزّل المستندات التجريبية وبنفهرسها على Pinecone...');
    try {
      await api.seed();
      await load();
      onChanged?.();
    } catch (cause) {
      setError(cause.message);
    } finally {
      setBusy('');
    }
  };

  const remove = async (document) => {
    if (!window.confirm(`حذف "${document.name}" من القاعدة ومن Pinecone؟`)) return;
    setBusy('بنحذف المستند...');
    try {
      await api.removeDocument(document._id);
      await load();
      onChanged?.();
    } catch (cause) {
      setError(cause.message);
    } finally {
      setBusy('');
    }
  };

  const totals = data.totals || {};

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h2>المستندات</h2>
          <p className="muted">
            ارفع PDF عربي أو إنجليزي. النص بيتقسم لمقاطع ~800 توكن مع تداخل، وكل مقطع بيتخزن في MongoDB
            وبيتبعت لـPinecone مع رقم الصفحة عشان الإجابة تجيب المصدر.
          </p>
        </div>
        <button className="btn ghost" onClick={seed} disabled={Boolean(busy)}>
          تحميل المستندات التجريبية (7 ملفات)
        </button>
      </div>

      <div className="stats">
        <div className="stat"><span>المستندات</span><strong>{totals.documents ?? 0}</strong></div>
        <div className="stat"><span>الصفحات</span><strong>{totals.pages ?? 0}</strong></div>
        <div className="stat"><span>المقاطع المفهرسة</span><strong>{totals.chunks ?? 0}</strong></div>
        <div className="stat">
          <span>حالة Pinecone</span>
          <strong className={health?.pineconeConfigured ? 'ok-text' : 'bad-text'}>
            {health?.pineconeConfigured ? 'جاهز' : 'ناقص المفتاح'}
          </strong>
        </div>
      </div>

      <div
        className={`dropzone ${dragOver ? 'over' : ''}`}
        onDragOver={(event) => { event.preventDefault(); setDragOver(true); }}
        onDragLeave={() => setDragOver(false)}
        onDrop={(event) => {
          event.preventDefault();
          setDragOver(false);
          uploadFiles(event.dataTransfer.files);
        }}
        onClick={() => inputRef.current?.click()}
      >
        <input
          ref={inputRef}
          type="file"
          accept="application/pdf"
          multiple
          hidden
          onChange={(event) => uploadFiles(event.target.files)}
        />
        <div className="dropzone-icon">⬆️</div>
        <strong>اسحب ملفات PDF هنا أو اضغط للاختيار</strong>
        <span className="muted">حتى 25 ميجا للملف — عربي أو إنجليزي</span>
      </div>

      {busy && <div className="notice">{busy}</div>}
      {error && <div className="notice error">{error}</div>}

      <div className="card">
        {loading ? (
          <div className="empty">بنجهّز القائمة...</div>
        ) : data.documents.length === 0 ? (
          <div className="empty">مفيش مستندات لسه. ارفع ملف أو نزّل المستندات التجريبية.</div>
        ) : (
          <table className="table">
            <thead>
              <tr>
                <th>المستند</th>
                <th>الصفحات</th>
                <th>المقاطع</th>
                <th>الحالة</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {data.documents.map((document) => {
                const status = STATUS_LABEL[document.status] || STATUS_LABEL.processing;
                return (
                  <tr key={document._id}>
                    <td className="doc-name">{document.name}</td>
                    <td>{document.pages}</td>
                    <td>{document.chunkCount}</td>
                    <td><span className={status.className}>{status.text}</span></td>
                    <td className="actions">
                      <button className="btn tiny ghost" onClick={() => remove(document)}>حذف</button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
