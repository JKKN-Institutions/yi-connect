// National Health Card smart form: rule tests. Run: node --test tests/health-card/
// Proof that the short form shows EXACTLY the questions National's own form shows on every
// path, and that every answer lands on National's own field.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'

// The app's TypeScript imports leave off ".ts" (Next resolves them); add it for plain Node.
registerHooks({
  resolve(specifier, context, next) {
    if (specifier.startsWith('.') && !/\.[a-z]+$/.test(specifier) && context.parentURL?.endsWith('.ts')) {
      return next(specifier + '.ts', context)
    }
    return next(specifier, context)
  },
})

const { NATIONAL_QUESTIONS } = await import('../../lib/health-card-national/national-form-2026.ts')
const {
  SMART, visibleQuestions, validateAnswers, toNationalAnswers, fromNationalAnswers, duplicateKey, cardTitle,
} = await import('../../lib/health-card-national/smart-form.ts')
const { buildChapterOptions, nationalLabelForYiName, NATIONAL_ONLY_CHAPTERS } = await import('../../lib/health-card-national/chapters.ts')

const Q = new Map(NATIONAL_QUESTIONS.map(q => [q.no, q]))
// National's exact choice string (many end in tabs or non-breaking spaces), found by its words
const C = (no, words) => {
  const hit = Q.get(no).choices.find(c => c.replace(/\s+/g, ' ').trim() === words)
  assert.ok(hit, `question ${no} has the choice "${words}"`)
  return hit
}
const today = '2026-12-19'

// Independent walker over National's raw "go to" rules (no overrides): enumerates every path.
function nationalPaths() {
  const paths = []
  function walk(no, path, answers) {
    if (no === 'end' || no === null || no > 78) return paths.push({ path, answers, loop: false })
    if (path.includes(no)) return paths.push({ path, answers, loop: true })
    const q = Q.get(no)
    const steering = Object.keys(q.branches).length > 0
    const fallback = q.next ?? no + 1
    if (!steering) return walk(fallback, [...path, no], answers)
    const seenTargets = new Set()
    for (const c of q.choices) {
      const t = q.branches[c] ?? fallback
      if (seenTargets.has(t)) continue
      seenTargets.add(t)
      walk(t, [...path, no], { ...answers, [no]: c })
    }
  }
  walk(1, [], {})
  return paths
}

const PATHS = nationalPaths()

test('National form has 78 questions and the generated catalog kept exact strings', () => {
  assert.equal(NATIONAL_QUESTIONS.length, 78)
  assert.ok(Q.get(10).choices.includes('Health\t\t\t\t'), 'vertical choice keeps its tabs')
  assert.equal(Q.get(12).choices[3].replace(/\s+/g, ' '), 'Rural Initiative ')
  assert.equal(Q.get(55).choices[3], 'Rural Initiatives')
})

test('every National path: the short form shows exactly National\'s questions (minus matrix rows)', () => {
  assert.ok(PATHS.length >= 70, `found ${PATHS.length} paths`)
  for (const p of PATHS) {
    // fill every question on the path with a plausible answer so the walk goes to the end
    const answers = {}
    for (const no of p.path) answers[no] = p.answers[no] ?? (Q.get(no).choices[0] ?? 'x')
    let expected = p.path.filter(n => n !== 3 && n !== 8)
    if (p.loop) {
      // National's YIP branch jumps from 50 back to 10; we finish with the photo questions
      assert.equal(expected[expected.length - 1], 50, 'only the YIP path loops')
      expected = [...expected, 31, 32]
    }
    assert.deepEqual(visibleQuestions(answers), expected, JSON.stringify(p.answers))
  }
})

test('every question the short form can show has a plain-English label, and nothing else is shown', () => {
  const reachable = new Set()
  for (const p of PATHS) for (const n of p.path) reachable.add(n)
  reachable.add(31); reachable.add(32)
  for (const n of reachable) if (n !== 3 && n !== 8) assert.ok(SMART[n], `question ${n} needs a label`)
  const neverShown = NATIONAL_QUESTIONS.map(q => q.no).filter(n => !reachable.has(n))
  assert.deepEqual(neverShown, [11, 13, 14, 15, 16, 17, 18, 20, 23, 24, 30, 33, 61])
})

const base = { 1: 'Asha', 2: 'Chapter Vertical Head', 4: 'asha@example.com', 5: today, 6: 'Erode', 7: C(7, 'Southern Region (Tamil Nadu )') }

test('Health path: about a dozen questions, and the right ones', () => {
  const a = { ...base, 10: C(10, 'Health'), 69: Q.get(69).choices[0], 70: C(70, 'Action'), 12: 'Membership', 52: 'No' }
  const v = visibleQuestions(a)
  assert.deepEqual(v, [1, 2, 4, 5, 6, 7, 9, 10, 69, 70, 12, 26, 51, 52, 25, 31, 32])
  assert.ok(!v.includes(67) && !v.includes(39) && !v.includes(56), 'no Climate, Thalir or Sports questions')
  const toType = v.filter(n => ![1, 2, 4, 6, 7].includes(n))
  assert.ok(toType.length <= 13, `${toType.length} to type`)
})

test('a steering question hides what follows until it is answered', () => {
  assert.deepEqual(visibleQuestions({ ...base }), [1, 2, 4, 5, 6, 7, 9, 10])
  const a = { ...base, 10: 'Climate Change' }
  assert.deepEqual(visibleQuestions(a), [1, 2, 4, 5, 6, 7, 9, 10, 67])
})

test('Climate Change water path: one water number fills both of National\'s water fields', () => {
  const water = Q.get(67).choices.find(c => c.startsWith('Water Warriors'))
  const a = { ...base, 10: 'Climate Change', 67: water, 38: 'https://maps.app/x', 21: '120.5', 70: C(70, 'Action'), 12: 'Thalir', 73: 'GHS Erode', 25: 'Desilted the pond', 32: '' }
  assert.deepEqual(visibleQuestions(a), [1, 2, 4, 5, 6, 7, 9, 10, 67, 38, 21, 70, 12, 73, 27, 25, 31, 32])
  assert.deepEqual(validateAnswers(a, today), {})
  const n = toNationalAnswers(a)
  assert.equal(n[Q.get(20).id], '120.5')
  assert.equal(n[Q.get(21).id], '120.5')
  assert.equal(n[Q.get(27).id], '0', 'blank count becomes 0 for National')
  assert.equal(n[Q.get(32).id], 'NA', 'blank photos becomes NA for National')
  assert.equal(n[Q.get(9).id], 'NA', 'blank partner becomes NA for National')
  assert.equal(n[Q.get(3).id], 'Chapter Vertical Head', 'matrix row gets the role')
  assert.equal(n[Q.get(8).id], C(7, 'Southern Region (Tamil Nadu )'), 'matrix row gets the region')
})

test('stakeholder: one answer fills 12, 55 and 61 with each list\'s own wording', () => {
  const a = { ...base, 10: C(10, 'Sports'), 55: 'Rural Initiatives', 60: 'Kavundapadi', 56: 'Kabaddi', 57: 'Sports Event', 58: 'Road Safety', 52: 'No', 25: 'Village kabaddi day' }
  assert.deepEqual(visibleQuestions(a), [1, 2, 4, 5, 6, 7, 9, 10, 55, 60, 56, 57, 58, 26, 51, 52, 25, 31, 32])
  const n = toNationalAnswers(a)
  assert.equal(n[Q.get(55).id], 'Rural Initiatives')
  assert.equal(n[Q.get(12).id], C(12, 'Rural Initiative'))
  assert.equal(n[Q.get(61).id], Q.get(61).choices[3])
})

test('Thalir YIP path ends with photos instead of National\'s loop back to the vertical', () => {
  const a = { ...base, 10: C(10, 'Thalir'), 39: C(39, 'Young Indians Parliament'), 43: 'City' }
  const v = visibleQuestions(a)
  assert.deepEqual(v, [1, 2, 4, 5, 6, 7, 9, 10, 39, 43, 78, 44, 45, 46, 47, 48, 49, 50, 31, 32])
})

test('validation: required, numbers, future date; optional NA fields may stay blank', () => {
  const a = { ...base, 5: '2026-12-25', 10: 'Membership Engagement', 26: 'ten', 52: 'Yes' }
  const e = validateAnswers(a, today)
  assert.match(e[5], /future/)
  assert.match(e[26], /Whole numbers/)
  assert.match(e[53], /fill this in/)
  assert.match(e[25], /fill this in/)
  assert.equal(e[9], undefined, 'partner is optional')
  assert.equal(e[32], undefined, 'photos are optional')
})

test('a wrong choice string is refused (data must match National exactly)', () => {
  const a = { ...base, 10: 'Health' } // missing National's tabs
  const e = validateAnswers({ ...a, 69: 'x' }, today)
  assert.ok(e[10] || e[69])
})

test('stored answers come back to the same form answers (for the Chair\'s correction)', () => {
  const a = { ...base, 9: '', 10: C(10, 'Masoom'), 62: Q.get(62).choices[2], 70: C(70, 'Awareness'), 12: 'Yuva', 72: 'KSR College', 28: '', 25: 'CSA session', 31: '', 32: 'https://drive.google.com/x' }
  const back = fromNationalAnswers(toNationalAnswers(a))
  const clean = Object.fromEntries(Object.entries(a).filter(([, v]) => v !== ''))
  assert.deepEqual(back, clean)
})

test('duplicate key and card title', () => {
  assert.equal(duplicateKey({ 6: 'Erode', 5: today }), null)
  assert.deepEqual(duplicateKey({ 6: 'Erode', 5: today, 10: 'Health\t\t\t\t' }), { chapter: 'Erode', date: today, vertical: 'Health\t\t\t\t' })
  assert.equal(cardTitle({ 10: 'Health\t\t\t\t', 69: 'Yi Health Round Table( Action CMP)' }), 'Health · Yi Health Round Table( Action CMP)')
})

test('chapters: National labels join yi.chapters, different spellings included', () => {
  const labels = Q.get(6).choices
  const yi = [
    { id: 'e', name: 'Erode', region: 'SRTN' },
    { id: 'g', name: 'Gurgaon', region: 'NR' },
    { id: 'v', name: 'Visakhapatnam', region: 'SRTKKA' },
  ]
  const opts = buildChapterOptions(labels, yi)
  assert.equal(opts.length, labels.length)
  assert.deepEqual(opts.find(o => o.label === 'Erode'), { label: 'Erode', chapterId: 'e', region: 'Southern Region (Tamil Nadu )' })
  assert.equal(opts.find(o => o.label === 'Gurugram').chapterId, 'g')
  assert.equal(opts.find(o => o.label === 'Vizag').region, 'Southern Region ( Telangana, Karnataka, Kerala, Andhra Pradesh )')
  for (const n of NATIONAL_ONLY_CHAPTERS) assert.ok(labels.some(l => l.trim() === n), `${n} is on National's list`)
  assert.equal(nationalLabelForYiName('Gurgaon', labels), 'Gurugram')
  assert.equal(nationalLabelForYiName('erode', labels), 'Erode')
  assert.equal(nationalLabelForYiName('Patna', labels), 'Patna\u00a0')
})

const { enqueue, dequeue, readQueue, readDraft, writeDraft, classifyReply, storageKeys } = await import('../../lib/health-card-national/queue.ts')

function memStore() {
  const m = new Map()
  return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k), m }
}

test('offline queue: a card stays on the phone until it is sent, and a resend replaces, never doubles', () => {
  const s = memStore(), k = storageKeys('live').queue
  enqueue(s, k, { client_id: 'a', answers: { 1: 'x' }, client_saved_at: 't', last_error: 'offline' })
  enqueue(s, k, { client_id: 'b', answers: { 1: 'y' }, client_saved_at: 't' })
  enqueue(s, k, { client_id: 'a', answers: { 1: 'x2' }, client_saved_at: 't', last_error: 'server' })
  assert.deepEqual(readQueue(s, k).map(c => c.client_id), ['b', 'a'])
  assert.equal(readQueue(s, k)[1].answers[1], 'x2')
  dequeue(s, k, 'b'); dequeue(s, k, 'a')
  assert.deepEqual(readQueue(s, k), [])
  assert.equal(s.m.has(k), false)
  s.setItem(k, 'not json')
  assert.deepEqual(readQueue(s, k), [], 'a broken store never crashes the form')
})

test('draft: half-filled answers are kept and cleared', () => {
  const s = memStore(), k = storageKeys('demo').draft
  assert.equal(readDraft(s, k), null)
  writeDraft(s, k, { 1: 'Asha', 10: 'SIG' })
  assert.deepEqual(readDraft(s, k), { 1: 'Asha', 10: 'SIG' })
  writeDraft(s, k, null)
  assert.equal(readDraft(s, k), null)
  assert.notEqual(storageKeys('demo').queue, storageKeys('live').queue, 'the demo never touches real queued cards')
})

test('send outcomes: offline and signed-out cards are kept, bad answers are shown, success is filed', () => {
  assert.deepEqual(classifyReply('network', null), { kind: 'queued', reason: 'offline' })
  assert.equal(classifyReply(401, { error: 'sign in' }).reason, 'signin')
  assert.equal(classifyReply(500, null).reason, 'server')
  assert.equal(classifyReply(422, { errors: { 25: 'x' }, error: 'fix' }).kind, 'invalid')
  assert.deepEqual(classifyReply(200, { ok: true, id: 'z' }), { kind: 'filed', id: 'z' })
  assert.equal(classifyReply(200, { ok: false }).kind, 'queued')
})

const { qualityChecks, describedHeadcounts, isFolderLink, specificLinks, cleanExtras, severalInstitutions } = await import('../../lib/health-card-national/checks.ts')
const healthCard = (extra = {}) => ({ ...base, 10: C(10, 'Health'), 69: Q.get(69).choices[0], 70: C(70, 'Action'), 12: 'Membership', 52: 'No', 25: 'Wellness session', ...extra })
const ids = ws => ws.map(w => w.id).sort()

test('check 1, big number: 1,000+ or 10x typical asks how it was counted, a separate reach box and a specific link', () => {
  assert.deepEqual(ids(qualityChecks(healthCard({ 26: '120' }))), [], 'a normal card raises nothing')
  const w = qualityChecks(healthCard({ 26: '1200' })).find(x => x.id === 'big_number')
  assert.ok(w, '1,200 fires'); assert.equal(w.anchor, 26)
  assert.match(w.text, /Please explain/); assert.doesNotMatch(w.text, /error/i)
  assert.match(w.text, /how was it counted/); assert.match(w.text, /specific post or photo/)
  // 10x the vertical's typical (Health ~75) without reaching 1,000
  assert.ok(qualityChecks(healthCard({ 26: '800' })).some(x => x.id === 'big_number'), '800 is >10x Health typical')
  const sports = { ...base, 10: C(10, 'Sports'), 55: 'Membership', 56: 'Cricket', 57: 'Sports Event', 58: 'Health', 52: 'No', 25: 'Match', 26: '320' }
  assert.ok(qualityChecks(sports).some(x => x.id === 'big_number'), '320 is >10x Sports typical (30)')
  const reachNoBox = qualityChecks(healthCard({ 26: '5000', 31: 'https://instagram.com/p/abc' }), { count_method: 'reach' }).find(x => x.id === 'big_number')
  assert.match(reachNoBox.text, /reach box/)
  const done = qualityChecks(healthCard({ 26: '0', 31: 'https://instagram.com/p/abc' }), { count_method: 'reach', reach_count: '5000' })
  assert.deepEqual(ids(done), [], 'reach moved to its own box: nothing left to explain')
  const stillAsk = qualityChecks(healthCard({ 26: '1500', 31: 'https://instagram.com/p/abc' }), { count_method: 'headcount' }).find(x => x.id === 'big_number')
  assert.ok(stillAsk, 'a big headcount still shows the note box (warning, never blocking)')
  assert.doesNotMatch(stillAsk.text, /how was it counted|specific post/)
})

test('check 2, repeat: earlier same description or reused post link; newsletters ask new or same readers', () => {
  const w = qualityChecks(healthCard({ 26: '40' }), {}, [{ kind: 'description', name: 'Asha', date: '2026-12-18' }])
  assert.deepEqual(ids(w), ['repeat']); assert.match(w[0].text, /Filed already\? .*by Asha on 2026-12-18/)
  const nl = qualityChecks(healthCard({ 26: '40', 25: 'Our monthly newsletter went to 40 members' }), {}, [{ kind: 'link', name: 'Ravi', date: '2026-11-01' }])
  assert.match(nl[0].text, /new readers or the same readers/)
  const answered = qualityChecks(healthCard({ 26: '40', 25: 'Our monthly newsletter went to 40 members' }), { readers: 'same' }, [{ kind: 'link', name: 'Ravi', date: '2026-11-01' }])
  assert.doesNotMatch(answered[0].text, /new readers/)
  assert.ok(isFolderLink('https://drive.google.com/drive/folders/1AbC'), 'Drive folders are shared on purpose')
  assert.deepEqual(specificLinks({ 10: 'SIG', 31: 'https://instagram.com/p/xyz/?igsh=1', 32: 'https://drive.google.com/drive/folders/1' }), ['https://instagram.com/p/xyz'], 'the folder link is left out')
  assert.deepEqual(specificLinks(healthCard({ 26: '1', 31: 'https://Instagram.com/p/XYZ/?igsh=1' })), ['https://instagram.com/p/xyz'])
})

test('check 3, wrong box: members > 300, students > 2,000 from one institution, or 5x the described headcount', () => {
  assert.ok(qualityChecks(healthCard({ 26: '350' })).some(x => x.id === 'wrong_box' && /members/.test(x.text)))
  const thalir = { ...base, 10: C(10, 'Health'), 69: Q.get(69).choices[0], 70: C(70, 'Action'), 12: 'Thalir', 73: 'GHS Erode', 25: 'Session', 27: '2500' }
  assert.ok(qualityChecks(thalir).some(x => x.id === 'wrong_box' && /school students/.test(x.text)))
  assert.ok(!qualityChecks({ ...thalir, 25: 'Session across 12 schools in the block' }).some(x => x.id === 'wrong_box'), 'several schools named: fine')
  assert.ok(severalInstitutions({ 73: 'GHS Erode, PUMS Modakurichi' }))
  const said = qualityChecks(healthCard({ 26: '250', 25: 'Over 40 members took part in the session' }))
  assert.ok(said.some(x => x.id === 'wrong_box' && /description says 40/.test(x.text)))
  assert.deepEqual(describedHeadcounts('Grade 10 students and 145 students, 2026 people? no: 12 Yi members'), [145, 12])
  assert.ok(!qualityChecks(healthCard({ 26: '45', 25: '45 members took part' })).some(x => x.id === 'wrong_box'), 'matching numbers: fine')
})

test('check extras from a phone are cleaned', () => {
  assert.deepEqual(cleanExtras({ count_method: 'reach', reach_count: '5000', mou_strength: 'lots', readers: 'x', notes: { big_number: ' billboard ', bogus: 'y' } }),
    { count_method: 'reach', reach_count: '5000', mou_strength: null, readers: null, notes: { big_number: 'billboard' } })
  assert.deepEqual(cleanExtras(null), {})
})
