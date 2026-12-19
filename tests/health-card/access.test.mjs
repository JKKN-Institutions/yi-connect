// Access rules (access.ts), Director 19 Dec 2026. Run: node --test tests/health-card/
// 1. only people Yi Connect knows may file; 2. a chapter's memory goes only to its own
// filers; 3. Chair AND Co-Chair may correct / remove, and every change says who and why.
// Plus: Howrah and Srinagar are on the form's chapter list.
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

const A = await import('../../lib/health-card-national/access.ts')
const { nationalQuestion } = await import('../../lib/health-card-national/smart-form.ts')
const { buildChapterOptions } = await import('../../lib/health-card-national/chapters.ts')

const LABELS = nationalQuestion(6).choices
const role = (r, chapter, extra = {}) => ({ app: 'yi', role: r, yi_chapter: chapter, is_active: true, ...extra })
const person = (...roles) => ({ personId: 'p1', name: 'Asha', roles })

// ── Rule 1: who files ──
test('no directory person = not known', () => {
  assert.equal(A.isKnownFiler(null, LABELS), false)
  assert.deepEqual(A.filerChapters(null, LABELS), [])
})

test('a person with no role, or only roles without a chapter, is not known', () => {
  assert.equal(A.isKnownFiler(person(), LABELS), false)
  assert.equal(A.isKnownFiler(person(role('platform_super_admin', null)), LABELS), false)
  assert.equal(A.isKnownFiler(person(role('chapter_chair', '   ')), LABELS), false)
})

test('an inactive or out-of-date role does not count', () => {
  assert.equal(A.isKnownFiler(person(role('chapter_chair', 'Erode', { is_active: false })), LABELS), false)
})

test('a chapter we cannot match to National does not count', () => {
  assert.equal(A.isKnownFiler(person(role('chapter_chair', 'Atlantis')), LABELS), false)
})

test('Chair, Co-Chair and vertical chapter roles (any Yi app) are known, for their chapter', () => {
  assert.deepEqual(A.filerChapters(person(role('chapter_chair', 'Erode')), LABELS), ['Erode'])
  assert.deepEqual(A.filerChapters(person(role('chapter_co_chair', 'Salem')), LABELS), ['Salem'])
  assert.deepEqual(A.filerChapters(person({ app: 'yip', role: 'chapter_organizer', yi_chapter: 'Erode', is_active: true }), LABELS), ['Erode'])
  assert.deepEqual(A.filerChapters(person({ app: 'rural', role: 'ri_member', yi_chapter: 'Madurai', is_active: true }), LABELS), ['Madurai'])
})

test("yi_directory spellings map to National's label", () => {
  assert.deepEqual(A.filerChapters(person(role('chapter_chair', 'Tirupur')), LABELS), ['Tiruppur'])
})

test('the refusal says exactly what the Director asked for', () => {
  assert.equal(A.NOT_KNOWN_MESSAGE, "We couldn't find you in Yi Connect. Ask your Chapter Chair to add you.")
})

test('email fallback: only an unlinked (or own) row, and two rows = fail closed', () => {
  assert.equal(A.pickPersonByEmail([], 'u1'), null)
  assert.deepEqual(A.pickPersonByEmail([{ id: 'a', user_id: null }], 'u1'), { id: 'a', user_id: null })
  assert.deepEqual(A.pickPersonByEmail([{ id: 'a', user_id: 'u1' }], 'u1'), { id: 'a', user_id: 'u1' })
  assert.equal(A.pickPersonByEmail([{ id: 'a', user_id: 'someone-else' }], 'u1'), null)
  assert.equal(A.pickPersonByEmail([{ id: 'a', user_id: null }, { id: 'b', user_id: null }], 'u1'), null)
})

// ── Rule 2: chapter memory ──
test("a chapter's memory goes only to its own filers", () => {
  const mine = A.filerChapters(person(role('chapter_chair', 'Erode')), LABELS)
  assert.equal(A.memoryAllowed(mine, 'Erode'), true)
  assert.equal(A.memoryAllowed(mine, 'Salem'), false)
  assert.equal(A.memoryAllowed([], 'Erode'), false)
  assert.equal(A.memoryAllowed(mine, ''), false)
})

test('a person in two chapters sees both, nothing else', () => {
  const mine = A.filerChapters(person(role('chapter_chair', 'Erode'), { app: 'yip', role: 'chapter_admin', yi_chapter: 'Salem', is_active: true }), LABELS)
  assert.deepEqual(mine.sort(), ['Erode', 'Salem'])
  assert.equal(A.memoryAllowed(mine, 'Madurai'), false)
})

// ── Rule 3: Chair and Co-Chair ──
test('both Chair and Co-Chair may correct / remove; other roles may not', () => {
  assert.deepEqual(A.chairChapters(person(role('chapter_chair', 'Erode')), LABELS), ['Erode'])
  assert.deepEqual(A.chairChapters(person(role('chapter_co_chair', 'Erode')), LABELS), ['Erode'])
  assert.deepEqual(A.chairChapters(person({ app: 'future', role: 'chapter_chair', yi_chapter: 'Erode', is_active: true }), LABELS), ['Erode'])
  assert.deepEqual(A.chairChapters(person({ app: 'yip', role: 'chapter_admin', yi_chapter: 'Erode', is_active: true }), LABELS), [])
  assert.deepEqual(A.chairChapters(person(role('chapter_co_chair', 'Erode', { is_active: false })), LABELS), [])
  assert.deepEqual(A.chairChapters(null, LABELS), [])
})

test('correct and remove need a reason; put back does not', () => {
  assert.equal(A.reasonRequired('corrected'), true)
  assert.equal(A.reasonRequired('removed'), true)
  assert.equal(A.reasonRequired('put_back'), false)
  assert.equal(A.cleanReason('   '), '')
  assert.equal(A.cleanReason(42), '')
  assert.equal(A.cleanReason('  wrong   date '), 'wrong date')
  assert.equal(A.cleanReason('x'.repeat(900)).length, 500)
})

test('every change is kept, in order, with who and why', () => {
  let log = A.appendChange(null, { at: 't1', action: 'removed', by: 'u-chair', by_email: 'chair@x.in', reason: 'Filed twice' })
  log = A.appendChange(log, { at: 't2', action: 'put_back', by: 'u-co', by_email: 'co@x.in', reason: '' })
  log = A.appendChange(log, { at: 't3', action: 'corrected', by: 'u-co', by_email: 'co@x.in', reason: 'Wrong date' })
  assert.deepEqual(log.map((e) => [e.action, e.by_email, e.reason]), [
    ['removed', 'chair@x.in', 'Filed twice'],
    ['put_back', 'co@x.in', 'Put back'],
    ['corrected', 'co@x.in', 'Wrong date'],
  ])
  assert.equal(A.appendChange('not an array', { at: 't', action: 'removed', by: 'u', by_email: 'e', reason: 'r' }).length, 1)
})

// ── Howrah and Srinagar ──
test("Howrah and Srinagar are on the form's chapter list, with their regions", () => {
  for (const c of ['Howrah', 'Srinagar']) assert.ok(LABELS.includes(c), `${c} is a choice`)
  const opts = buildChapterOptions(LABELS, [])
  assert.equal(opts.find((o) => o.label === 'Howrah').region, 'Eastern Region')
  assert.equal(opts.find((o) => o.label === 'Srinagar').region, 'Northern Region')
  assert.equal(opts.find((o) => o.label === 'Howrah').chapterId, null)
})

test('a Howrah or Srinagar role-holder is known and may file', () => {
  assert.deepEqual(A.filerChapters(person(role('chapter_chair', 'Howrah')), LABELS), ['Howrah'])
  assert.deepEqual(A.chairChapters(person(role('chapter_co_chair', 'Srinagar')), LABELS), ['Srinagar'])
})

// ── "known" leaves out people outside Yi, and reads Yi Connect's own chapter roles ──
test("a college's Yuva coordinator or a Yuva mentor is not a filer", () => {
  assert.deepEqual(A.filerChapters(person({ app: 'yuva', role: 'institution_coordinator', yi_chapter: 'Erode', is_active: true }), LABELS), [])
  assert.deepEqual(A.filerChapters(person({ app: 'yuva', role: 'mentor', yi_chapter: 'Erode', is_active: true }), LABELS), [])
  assert.deepEqual(A.filerChapters(person({ app: 'yuva', role: 'chapter_admin', yi_chapter: 'Erode', is_active: true }), LABELS), ['Erode'])
})

test("Yi Connect's Chair, Co-Chair, EC Member and Executive Member make a filer; a plain Member does not", () => {
  const m = { membership_status: 'active', chapterName: 'Erode' }
  for (const r of ['Chair', 'Co-Chair', 'EC Member', 'Executive Member']) {
    assert.deepEqual(A.filerChapters(person(...A.rolesFromYiConnect(m, [r])), LABELS), ['Erode'], r)
  }
  assert.deepEqual(A.rolesFromYiConnect(m, ['Member']), [])
  assert.deepEqual(A.rolesFromYiConnect(m, ['Super Admin']), [])
})

test('Yi Connect roles need an active membership with a chapter', () => {
  assert.deepEqual(A.rolesFromYiConnect(null, ['Chair']), [])
  assert.deepEqual(A.rolesFromYiConnect({ membership_status: 'alumni', chapterName: 'Erode' }, ['Chair']), [])
  assert.deepEqual(A.rolesFromYiConnect({ membership_status: 'active', chapterName: null }, ['Chair']), [])
})

test("Yi Connect's Chair and Co-Chair may correct / remove; EC Member may not", () => {
  const m = { membership_status: 'active', chapterName: 'Erode' }
  assert.deepEqual(A.chairChapters(person(...A.rolesFromYiConnect(m, ['Co-Chair'])), LABELS), ['Erode'])
  assert.deepEqual(A.chairChapters(person(...A.rolesFromYiConnect(m, ['EC Member'])), LABELS), [])
})
