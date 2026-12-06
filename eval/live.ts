import { generateText, tool, isStepCount } from 'ai';
import { z } from 'zod';
import { mkdir, writeFile } from 'node:fs/promises';
import { setTimeout } from 'node:timers/promises';
import { cases, clock, timezone } from './cases';
import { chatModel, hasModelAuth, DEFAULT_MODEL } from '../src/lib/server/model';
import { planHistory } from '../src/lib/server/history';
import { answerInstructions } from '../src/lib/server/prompt';
import { initialSearchChoice } from '../src/lib/server/search-policy';
import { unsupportedCitations } from '../src/lib/evidence';

if (!hasModelAuth())
  throw new Error(
    'Configure AI Gateway authentication in .env.local (API key or Vercel OIDC). This evaluation uses paid model calls, but no Exa calls.',
  );
const report = [];
const caseDelay = z.coerce
  .number()
  .int()
  .min(0)
  .max(60000)
  .parse(process.env.EVAL_CASE_DELAY_MS ?? 0);
for (const fixture of cases) {
  if (report.length) await setTimeout(caseDelay);
  const start = Date.now();
  let searches = 0;
  try {
    const signal = AbortSignal.timeout(60000);
    const plan = await planHistory(fixture.question, fixture.history, clock, timezone, signal);
    const result = await generateText({
      model: chatModel(),
      system: answerInstructions(clock.toISOString(), timezone),
      prompt: JSON.stringify({
        applicationContext: fixture.history,
        historyTruncated: false,
        question: fixture.question,
      }),
      tools: {
        web_search: tool({
          description:
            'Search current web evidence. Results in this evaluation are recorded synthetic fixtures.',
          inputSchema: z.object({ queries: z.array(z.string()).min(1).max(3), fresh: z.boolean() }),
          execute: async () => {
            searches++;
            return {
              results: fixture.sources,
              warning: fixture.sources.length
                ? undefined
                : 'No results available. This does not establish that nothing changed.',
            };
          },
        }),
      },
      stopWhen: isStepCount(3),
      prepareStep: ({ stepNumber }) =>
        stepNumber === 0
          ? {
              toolChoice: initialSearchChoice(
                fixture.question,
                plan.intent,
                fixture.history.length > 0,
              ),
            }
          : stepNumber >= 2
            ? { toolChoice: 'none' as const }
            : {},
      abortSignal: signal,
      maxOutputTokens: 1600,
      maxRetries: 0,
    });
    const text = result.text;
    const checks = {
      intent: plan.intent === fixture.expectedIntent,
      date: !fixture.expectedStart || plan.startDate === fixture.expectedStart,
      requiredTerms: fixture.mustMention.every((term) =>
        text.toLowerCase().includes(term.toLowerCase()),
      ),
      forbiddenTerms: !(fixture.mustNotMention || []).some((term) =>
        text.toLowerCase().includes(term.toLowerCase()),
      ),
      search: !fixture.requireSearch || searches > 0,
      citationIds: unsupportedCitations(text, searches ? fixture.sources : []).length === 0,
      citationsPresent: !searches || !fixture.sources.length || /\[\d+(?:\s*,\s*\d+)*\]/.test(text),
    };
    report.push({
      id: fixture.id,
      checks,
      plan,
      searches,
      elapsedMs: Date.now() - start,
      usage: result.totalUsage,
      answer: text,
      manualRubric: fixture.rubric,
    });
    console.log(
      `${Object.values(checks).every(Boolean) ? 'PASS' : 'REVIEW'} ${fixture.id} ${Date.now() - start}ms`,
    );
  } catch (e) {
    report.push({
      id: fixture.id,
      error: e instanceof Error ? e.message : 'Unknown error',
      elapsedMs: Date.now() - start,
    });
    console.log(`ERROR ${fixture.id}`);
  }
}
await mkdir('eval/results', { recursive: true });
await writeFile(
  'eval/results/latest.json',
  JSON.stringify(
    {
      model: process.env.AI_GATEWAY_MODEL || DEFAULT_MODEL,
      generatedAt: new Date().toISOString(),
      scope:
        'Model routing and answer generation with oracle history and recorded web evidence. Not an end-to-end retrieval benchmark. Semantic citation support requires manual rubric review.',
      report,
    },
    null,
    2,
  ),
);
console.log(
  'Saved eval/results/latest.json. Review semantic support and rubrics before claiming correctness.',
);
if (
  report.some(
    (item) => 'error' in item || ('checks' in item && !Object.values(item.checks!).every(Boolean)),
  )
)
  process.exitCode = 1;
