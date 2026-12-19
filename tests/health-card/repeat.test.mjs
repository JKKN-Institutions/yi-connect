// Repeat check for copied cards (Director, 19 Dec 2026): a MASOOM team visits a different
// school every week. Filing must be fast, and a copied card must still be noticed.
// Run: node --test tests/health-card/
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
const { visibleQuestions, toNationalAnswers, fromNationalAnswers } = await import('../../lib/health-card-national/smart-form.ts')
const { qualityChecks, repeatHits, placesNamed, PEOPLE_COUNT_QUESTIONS, LINK_QUESTIONS } = await import('../../lib/health-card-national/checks.ts')
const P = await import('../../lib/health-card-national/prefill.ts')

const Q = new Map(NATIONAL_QUESTIONS.map(q => [q.no, q]))
const C = (no, words) => {
  const hit = Q.get(no).choices.find(c => c.replace(/\s+/g, ' ').trim() === words)
  assert.ok(hit, `question ${no} has the choice "${words}"`)
  return hit
}
const me = { 1: 'Shalini', 2: 'Chapter Vertical Head', 4: 's@example.com', 6: 'Erode', 7: 'SRTN' }
const WORDS = 'Good touch and bad touch session for classes 3 to 5 with the school counsellor.'
// a MASOOM school session: the school is question 73, the description 25
const masoom = (extra = {}) => ({
  ...me, 5: '2026-12-19', 10: C(10, 'Masoom'), 62: Q.get(62).choices[2], 70: C(70, 'Awareness'), 12: C(12, 'Thalir'),
  73: 'GHSS Bhavani', 27: '120', 25: WORDS, 31: 'https://instagram.com/p/week3', ...extra,
})
const earlier = (date, extra = {}, name = 'Shalini') => ({ answers: masoom({ 5: date, ...extra }), name, date })

test('the MASOOM card used here really asks for the school and the description', () => {
  const shown = visibleQuestions(masoom())
  assert.ok(shown.includes(73) && shown.includes(25) && shown.includes(27))
  assert.deepEqual(placesNamed(masoom()), ['GHSS Bhavani'])
})

test('1. "like last time" copies vertical, kind and stakeholder; never date, counts, description, links or the school', () => {
  const last = masoom({ 5: '2026-12-12' })
  const out = P.likeLastTime(last, { ...me, 5: '2026-12-19', 10: last[10] })
  assert.equal(out[10], last[10]); assert.equal(out[62], last[62]); assert.equal(out[12], last[12]); assert.equal(out[70], last[70])
  assert.equal(out[5], '2026-12-19', 'the date stays the new one')
  for (const n of [...PEOPLE_COUNT_QUESTIONS, ...LINK_QUESTIONS, 25, 78, 73, 34, 35, 72, 36, 60, 74]) {
    assert.ok(!P.COPY_QUESTIONS.includes(n), `question ${n} is never copied`)
    assert.equal(out[n], undefined, `question ${n} is left blank`)
  }
})

test('1. the chapter\'s past schools come back as tap chips', () => {
  const m = P.chapterMemory([earlier('2026-12-05', { 73: 'GHSS Bhavani' }), earlier('2026-12-12', { 73: 'Municipal School, Gobi' })])
  assert.deepEqual(P.chipsFor(73, m).sort(), ['GHSS Bhavani', 'Municipal School, Gobi'])
})

test('2. the same description on a DIFFERENT date: "word-for-word the same as the 12 Dec card"', () => {
  const card = masoom({ 73: 'Municipal School, Gobi', 31: '' })
  const hits = repeatHits(card, [earlier('2026-12-12', { 31: '' })])
  assert.deepEqual(hits.map(h => h.kind), ['copied'])
  const w = qualityChecks(card, {}, hits)
  assert.deepEqual(w.map(x => x.id), ['repeat'], 'a warning (the checks never block a card)')
  assert.match(w[0].text, /^This is word-for-word the same as the 12 Dec card \(filed by Shalini\)\. Please say what happened at this school\.$/)
  assert.equal(w[0].anchor, 25, 'the note sits under the description')
})

test('2. ignoring case and punctuation still counts as the same words; new words clear the note', () => {
  const copied = masoom({ 73: 'Municipal School, Gobi', 31: '', 25: WORDS.toUpperCase().replace(/\./g, ' !') })
  assert.equal(repeatHits(copied, [earlier('2026-12-12', { 31: '' })])[0]?.kind, 'copied')
  const own = masoom({ 73: 'Municipal School, Gobi', 31: '', 25: 'At Gobi the class 4 children acted out safe and unsafe touch; two teachers asked for a follow-up.' })
  assert.deepEqual(repeatHits(own, [earlier('2026-12-12', { 31: '' })]), [])
})

test('2. a very short description ("Session") and another chapter\'s card are not flagged as copied', () => {
  assert.deepEqual(repeatHits(masoom({ 25: 'Session', 31: '', 73: 'X School' }), [earlier('2026-12-12', { 25: 'Session', 31: '' })]), [])
  const other = { answers: masoom({ 5: '2026-12-12', 6: 'Salem', 31: '' }), name: 'Ravi', date: '2026-12-12' }
  assert.deepEqual(repeatHits(masoom({ 31: '', 73: 'X School' }), [other]), [])
})

test('2. the reused post / photo link warning is kept (another date, any chapter)', () => {
  const card = masoom({ 25: 'Different words about this week at the Gobi school, classes 3 to 5.', 73: 'Municipal School, Gobi' })
  const hits = repeatHits(card, [{ answers: masoom({ 5: '2026-12-12', 6: 'Salem' }), name: 'Ravi', date: '2026-12-12' }])
  assert.deepEqual(hits.map(h => h.kind), ['link'])
  assert.match(qualityChecks(card, {}, hits)[0].text, /^Filed already\? This post or photo link was used before \(by Ravi on 2026-12-12\)/)
})

test('3. same school + same date already filed: "Filed already?"', () => {
  const card = masoom({ 73: 'ghss  bhavani', 25: 'Second batch, classes 6 to 8, with the same counsellor.', 31: '' })
  const hits = repeatHits(card, [earlier('2026-12-19', { 31: '' }, 'Asha')])
  assert.deepEqual(hits.map(h => h.kind), ['place'])
  const w = qualityChecks(card, {}, hits)
  assert.match(w[0].text, /^Filed already\? ghss bhavani already has a card for this date \(by Asha on 2026-12-19\)\. If this is a different activity, say so and go on\.$/)
  assert.equal(w[0].anchor, 73, 'the note sits under the school')
  // the same school on another date is the normal weekly visit: no note
  assert.deepEqual(repeatHits(card, [earlier('2026-12-12', { 31: '' })]), [])
})

test('the strongest reason comes first: same date beats a copied description', () => {
  const card = masoom({ 31: '' })
  const hits = repeatHits(card, [earlier('2026-12-12', { 31: '' }), earlier('2026-12-19', { 31: '' }, 'Asha')])
  assert.deepEqual(hits.map(h => h.kind), ['description', 'copied'])
  assert.match(qualityChecks(card, {}, hits)[0].text, /^Filed already\? Same chapter, date and description/)
})

test('cards are stored under National\'s field ids: read back, they still match', () => {
  const stored = (date, extra) => ({ answers: { ...fromNationalAnswers(toNationalAnswers(masoom({ 5: date, ...extra }))), 5: date, 6: 'Erode' }, name: 'Asha', date })
  assert.equal(repeatHits(masoom({ 31: '' }), [stored('2026-12-19', { 31: '' })])[0]?.kind, 'description')
  assert.equal(repeatHits(masoom({ 31: '', 25: 'Second batch, classes 6 to 8, same counsellor.' }), [stored('2026-12-19', { 31: '' })])[0]?.kind, 'place')
  assert.equal(repeatHits(masoom({ 31: '', 73: 'Another School' }), [stored('2026-12-12', { 31: '' })])[0]?.kind, 'copied')
  assert.equal(repeatHits(masoom({ 25: 'New words for this week at another school in Gobi.', 73: 'Another School' }), [stored('2026-12-12', {})])[0]?.kind, 'link')
})
