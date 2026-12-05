import assert from 'node:assert/strict';
import { cases, clock, timezone } from './cases';
import { dateBounds, localDay } from '../src/lib/time';
import { safeUrl } from '../src/lib/evidence';

assert.equal(localDay(clock, timezone), '2026-11-06');
assert.equal(new Set(cases.map((c) => c.id)).size, cases.length);
for (const fixture of cases) {
  assert(fixture.question && fixture.rubric, `${fixture.id}: missing question or rubric`);
  if (fixture.expectedStart) {
    const next = new Date(`${fixture.expectedStart}T00:00:00Z`);
    next.setUTCDate(next.getUTCDate() + 1);
    const range = dateBounds(fixture.expectedStart, next.toISOString().slice(0, 10), timezone);
    assert(Date.parse(range.start) < Date.parse(range.end));
  }
  for (const source of fixture.sources) assert(safeUrl(source.url));
  console.log(`VALID ${fixture.id}`);
}
console.log(`\n${cases.length} synthetic fixtures validated. This does not measure model quality.`);
console.log(
  'Run npm run eval:live with a model key to evaluate routing and answers against recorded search evidence.',
);
