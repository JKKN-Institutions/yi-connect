// Faster filing (prefill.ts): rule tests. Run: node --test tests/health-card/
// Proof that copies and suggestions never touch the date, a count or the description, only
// follow National's own path, and never bring back "NA"-style filler.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'

registerHooks({
  resolve(specifier, context, next) {
    if (specifier.startsWith('.') && !/\.[a-z]+$/.test(specifier) && context.parentURL?.endsWith('.ts')) {
      return next(specifier + '.ts', context)
    }
    return next(specifier, context)
  },
})

const { NATIONAL_QUESTIONS } = await import('../../lib/health-card-national/national-form-2026.ts')
const { visibleQuestions, validateAnswers } = await import('../../lib/health-card-national/smart-form.ts')
const { PEOPLE_COUNT_QUESTIONS } = await import('../../lib/health-card-national/checks.ts')
const P = await import('../../lib/health-card-national/prefill.ts')

const Q = new Map(NATIONAL_QUESTIONS.map(q => [q.no, q]))
const C = (no, words) => {
  const hit = Q.get(no).choices.find(c => c.replace(/\s+/g, ' ').trim() === words)
  assert.ok(hit, `question ${no} has the choice "${words}"`)
  return hit
}
const today = '2026-12-19'
const me = { 1: 'Asha', 2: C(2, 'Chapter Vertical Head'), 4: 'asha@example.com', 6: 'Erode', 7: C(7, 'Southern Region (Tamil Nadu )') }

// a full Health card filed earlier
const health = {
  ...me, 5: '2026-12-07', 9: 'Erode Government Hospital', 10: C(10, 'Health'),
  69: Q.get(69).choices[0], 70: C(70, 'Action'), 12: C(12, 'Membership'),
  26: '18', 51: '2', 52: C(52, 'No'), 25: 'Wellness session for members.', 31: 'https://instagram.com/p/abc', 32: 'https://drive.google.com/x',
}

test('never copied: date, every people count, description, links, honorary, MOU', () => {
  const never = [5, 25, 78, 31, 32, 52, 53, 40, 41, 42, 19, 21, 22, 46, ...PEOPLE_COUNT_QUESTIONS]
  for (const no of never) assert.ok(!P.COPY_QUESTIONS.includes(no), `question ${no} must not be copied`)
})

test('"File like last time" copies type, CMP, stakeholder and partner; leaves date, counts and description', () => {
  const base = { ...me, 5: today }
  const out = P.likeLastTime(health, { ...base, 10: health[10] })
  assert.equal(out[5], today, 'date stays the new card\'s own')
  assert.equal(out[9], 'Erode Government Hospital')
  assert.equal(out[69], health[69])
  assert.equal(out[70], health[70])
  assert.equal(out[12], health[12])
  for (const no of [26, 51, 52, 25, 31, 32]) assert.equal(out[no], undefined, `question ${no} stays blank`)
  // the copy lands on National's own path for Health, up to the first question the filer must answer
  assert.deepEqual(visibleQuestions(out), [1, 2, 4, 5, 6, 7, 9, 10, 69, 70, 12, 26, 51, 52])
  // and the card still needs its own answers before it can be filed
  assert.ok(Object.keys(validateAnswers(out, today)).length > 0)
})

test('an answer off the new card\'s path is not carried over', () => {
  // previous card: Thalir acquisitions with a school name; new card: Health (no school question on its path)
  const thalir = { ...me, 5: '2026-12-01', 10: C(10, 'Thalir'), 39: C(39, 'Acquisitions'), 34: 'GHSS Bhavani' }
  const out = P.likeLastTime(thalir, { ...me, 5: today, 10: C(10, 'Health') })
  assert.equal(out[10], C(10, 'Health'), 'the vertical the filer picked is kept')
  assert.equal(out[34], undefined)
  assert.equal(out[39], undefined)
})

test('what the filer already typed is never overwritten', () => {
  const out = P.likeLastTime(health, { ...me, 5: today, 9: 'Lions Club', 10: health[10] })
  assert.equal(out[9], 'Lions Club')
})

test('last card per vertical: the newest one wins, filler partner is dropped', () => {
  const older = { answers: { ...health, 5: '2026-11-01', 9: 'Old Partner' }, date: '2026-11-01' }
  const newer = { answers: { ...health, 9: 'NA' }, date: '2026-12-07' }
  const last = P.lastByVertical([older, newer])
  assert.equal(Object.keys(last).length, 1)
  assert.equal(last[health[10]].date, '2026-12-07')
  assert.equal(last[health[10]].answers[9], undefined, '"NA" is not a partner')
  assert.equal(last[health[10]].answers[26], undefined, 'counts are not kept')
})

test('chapter memory: one spelling per name, most used first, no filler', () => {
  const card = (date, a) => ({ date, answers: a })
  const m = P.chapterMemory([
    card('2026-12-01', { 9: 'Rotary Club of Erode', 73: 'GHSS Bhavani', 47: 'Dr. Kumar', 48: 'District Collector' }),
    card('2026-12-02', { 9: 'rotary club  of erode', 34: 'GHSS Bhavani', 47: 'Dr. Kumar', 48: 'NA' }),
    card('2026-12-03', { 9: 'Lions Club', 35: 'Kongu College', 60: 'Chennimalai', 47: 'nil' }),
    card('2026-12-04', { 9: 'NA', 72: 'N/A', 36: '-' }),
  ])
  assert.deepEqual(m.partners, ['Rotary Club of Erode', 'Lions Club'])
  assert.deepEqual(m.schools, ['GHSS Bhavani'])
  assert.deepEqual(m.colleges, ['Kongu College'])
  assert.deepEqual(m.rural, ['Chennimalai'])
  assert.deepEqual(m.guests, [{ name: 'Dr. Kumar', designation: 'District Collector' }])
  assert.deepEqual(P.chipsFor(9, m), m.partners)
  assert.deepEqual(P.chipsFor(73, m), m.schools)
  assert.deepEqual(P.chipsFor(47, m), ['Dr. Kumar'])
  assert.deepEqual(P.chipsFor(25, m), [], 'no suggestions for the description')
  assert.equal(P.designationFor('dr. kumar', m), 'District Collector')
  assert.equal(P.chapterMemory(Array.from({ length: 20 }, (_, i) => card('2026-12-01', { 9: `Partner ${i}` }))).partners.length, 6)
})

test('Yi Connect event: fills the date and a vertical only when it can be told', () => {
  const choices = Q.get(10).choices
  const ev = { id: 'e1', kind: 'event', title: 'Road Safety helmet rally', date: '2026-12-18', venue: 'Erode', verticalName: null, category: 'community_service', checkedIn: 42 }
  const out = P.eventToAnswers(ev, { ...me, 5: today }, choices, today)
  assert.equal(out[5], '2026-12-18')
  assert.equal(out[10], C(10, 'Road Safety'))
  assert.equal(out[26], undefined, 'the check-in count is offered as a chip, never typed in for the filer')
  assert.equal(out[25], undefined, 'no description is written')
  // planned activity: Yi Connect's own vertical name wins
  assert.equal(P.verticalChoiceFor({ title: 'Monthly meet', verticalName: 'Climate Change', category: null }, choices), C(10, 'Climate Change'))
  // nothing to go on: no vertical is guessed
  assert.equal(P.verticalChoiceFor({ title: 'Annual Day', verticalName: null, category: 'social' }, choices), null)
  assert.equal(P.verticalChoiceFor({ title: 'Box cricket', verticalName: null, category: 'sports' }, choices), C(10, 'Sports'))
  // an event later than today never sets a future activity date
  assert.equal(P.eventToAnswers({ ...ev, date: '2026-12-25' }, { ...me, 5: today }, choices, today)[5], today)
})

test('check-in count goes to the member-count question on the path, only while it is blank', () => {
  const a = P.likeLastTime(health, { ...me, 5: today, 10: health[10] })
  assert.equal(P.checkInTarget(a), 26)
  assert.equal(P.checkInTarget({ ...a, 26: '20' }), null)
  assert.equal(P.checkInTarget({ ...me, 5: today }), null, 'no count question yet')
})

test('this phone remembers the filer\'s details and last vertical; the server\'s details win', () => {
  const mem = new Map()
  const store = { getItem: k => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, v) }
  const key = P.phoneLastKey('demo')
  assert.deepEqual(P.readLast(store, key), { vertical: undefined, me: {} })
  P.writeLast(store, key, health)
  const last = P.readLast(store, key)
  assert.equal(last.vertical, health[10])
  assert.deepEqual(Object.keys(last.me).sort(), ['1', '2', '6', '7'])
  assert.ok(!JSON.stringify([...mem.values()]).includes('asha@example.com'), 'the email is not kept')
  const filled = P.withRemembered({ 1: 'Asha K', 4: 'asha@example.com', 5: today }, last)
  assert.equal(filled[1], 'Asha K', 'a name the server knows is not replaced')
  assert.equal(filled[2], me[2])
  assert.equal(filled[6], 'Erode')
  mem.set(key, 'not json')
  assert.deepEqual(P.readLast(store, key), {})
})
