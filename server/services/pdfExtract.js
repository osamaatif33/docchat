import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
let pdfjsPromise = null;

async function loadPdfjs() {
  if (!pdfjsPromise) {
    pdfjsPromise = (async () => {
      const candidates = ['pdfjs-dist/legacy/build/pdf.mjs', 'pdfjs-dist/build/pdf.mjs'];
      let lastError;
      for (const candidate of candidates) {
        try {
          const resolved = require.resolve(candidate);
          return await import(resolved);
        } catch (error) {
          lastError = error;
        }
      }
      throw lastError;
    })();
  }
  return pdfjsPromise;
}

function joinItems(items) {
  let out = '';
  for (const item of items) {
    if (typeof item.str !== 'string') continue;
    out += item.str;
    if (item.hasEOL) out += '\n';
    else out += ' ';
  }
  return out
    .replace(/[ \t]+/g, ' ')
    // Some PDF generators split a base letter and its combining mark into two runs.
    .replace(/ ([\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED])/g, '$1')
    .replace(/ *\n */g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/**
 * Extract text page by page from a PDF buffer.
 * @returns {Promise<{numPages:number, pages:{page:number,text:string}[], characters:number}>}
 */
export async function extractPdf(buffer) {
  const pdfjs = await loadPdfjs();
  const data = new Uint8Array(buffer);
  const loadingTask = pdfjs.getDocument({
    data,
    useSystemFonts: true,
    isEvalSupported: false,
    disableFontFace: true,
    useWorkerFetch: false,
  });
  const doc = await loadingTask.promise;

  const pages = [];
  let characters = 0;
  const numPages = doc.numPages;
  for (let pageNumber = 1; pageNumber <= numPages; pageNumber += 1) {
    const page = await doc.getPage(pageNumber);
    const content = await page.getTextContent();
    const text = joinItems(content.items);
    characters += text.length;
    pages.push({ page: pageNumber, text });
    page.cleanup();
  }
  await loadingTask.destroy();
  return { numPages, pages, characters };
}
