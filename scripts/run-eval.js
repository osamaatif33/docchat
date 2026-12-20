import { connectDb, disconnectDb } from '../server/db.js';
import { runEvaluation } from '../server/services/evalRunner.js';
import { answerProvider, config } from '../server/config.js';

async function main() {
  await connectDb();
  console.log('[eval] provider:', answerProvider(), '| topK:', config.retrieval.topK);
  const started = Date.now();
  const run = await runEvaluation({ topK: config.retrieval.topK });
  const { metrics } = run;
  console.log('');
  console.log('=================================================');
  console.log(' DocChat AR — retrieval + answer evaluation');
  console.log('=================================================');
  console.log(` questions          : ${run.total}`);
  console.log(` provider           : ${run.provider}`);
  console.log(` retrieval hit rate : ${(metrics.retrievalHitRate * 100).toFixed(1)}%`);
  console.log(` hit@1              : ${(metrics.retrievalHitRateAt1 * 100).toFixed(1)}%`);
  console.log(` answer accuracy    : ${(metrics.answerAccuracy * 100).toFixed(1)}%`);
  console.log(` citation accuracy  : ${(metrics.citationAccuracy * 100).toFixed(1)}%`);
  console.log(` refusal accuracy   : ${(metrics.refusalAccuracy * 100).toFixed(1)}%`);
  console.log(` avg latency        : ${metrics.avgLatencyMs} ms`);
  console.log('-------------------------------------------------');
  for (const result of run.results) {
    const flags = [
      result.retrievalHit ? 'R' : '-',
      result.answerCorrect ? 'A' : '-',
      result.refused ? 'X' : ' ',
    ].join('');
    console.log(` ${result.qid.padEnd(6)} ${flags}  ${result.question.slice(0, 60)}`);
  }
  console.log(`\n[eval] finished in ${Date.now() - started}ms | run id ${run._id}`);
  await disconnectDb();
}

main().catch(async (error) => {
  console.error('[eval] fatal:', error.message);
  await disconnectDb().catch(() => {});
  process.exit(1);
});
