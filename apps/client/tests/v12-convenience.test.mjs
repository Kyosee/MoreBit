import test from 'node:test'
import assert from 'node:assert/strict'
import { emptyLedger } from '../src/domain/finance.ts'
import { saveEntry } from '../src/domain/bookkeeping.ts'
import { saveAccount } from '../src/domain/accounts.ts'
import {
  applyOnboarding,
  applyTemplate,
  categoryBudgetStatus,
  confirmAllInbox,
  confirmInboxDraft,
  detectRecurringCandidates,
  detectTemplateSuggestions,
  enqueueInboxDraft,
  frequentAmounts,
  learnMerchantRule,
  parseQuickSentence,
  saveCategoryBudget,
  saveTemplate,
  suggestCategoryBudgetsFromLastMonth,
  suggestDefaultCategory,
} from '../src/domain/convenience.ts'
import { parseBillCsv } from '../src/domain/backup.ts'
import { autoBookDueRecurring, saveRecurring } from '../src/domain/recurring.ts'
import { decryptDavPayload, encryptDavPayload, isEncryptedDav } from '../src/domain/webdav-crypto.ts'
import { emptyDav, exchangeDav } from '../src/domain/webdav.ts'
import { applyRow, flatten } from '../src/domain/ledger-sync.ts'
import { exportLedgerJson, parseLedgerBackup } from '../src/domain/backup.ts'

const today = '2026-11-28'

test('时段推荐分类、常用金额统计与一句话本地记账解析', () => {
  const data = emptyLedger()
  saveAccount(data, { id: 'wx', name: '微信零钱', kind: 'ewallet', icon: 'wallet', order: 1, openingCents: 100000, openingDate: '2026-10-01', archived: false })
  saveAccount(data, { id: 'card', name: '储蓄卡', kind: 'debit', icon: 'assets', order: 2, openingCents: 200000, openingDate: '2026-10-01', archived: false })

  assert.equal(suggestDefaultCategory(data, 'expense', new Date('2026-11-28T08:00:00')), '早餐')
  assert.equal(suggestDefaultCategory(data, 'expense', new Date('2026-11-28T12:30:00')), '午餐')
  assert.equal(suggestDefaultCategory(data, 'expense', new Date('2026-11-28T15:00:00')), '咖啡')
  assert.equal(suggestDefaultCategory(data, 'expense', new Date('2026-11-28T19:00:00')), '晚餐')
  assert.equal(suggestDefaultCategory(data, 'expense', new Date('2026-11-28T23:00:00')), '夜宵')

  saveEntry(data, { id: 'm1', date: '2026-11-10', cents: 400, flow: 'expense', category: '地铁公交', note: '' }, today)
  saveEntry(data, { id: 'm2', date: '2026-11-11', cents: 400, flow: 'expense', category: '地铁公交', note: '' }, today)
  saveEntry(data, { id: 'm3', date: '2026-11-12', cents: 600, flow: 'expense', category: '地铁公交', note: '' }, today)
  saveEntry(data, { id: 'm4', date: '2026-11-13', cents: 400, flow: 'expense', category: '地铁公交', note: '' }, today)
  saveEntry(data, { id: 'm5', date: '2026-11-14', cents: 500, flow: 'expense', category: '地铁公交', note: '' }, today)
  assert.deepEqual(frequentAmounts(data, '地铁公交', today, 3), [400, 500, 600])

  const p1 = parseQuickSentence('昨天打车32.5微信零钱', data, today)
  assert.equal(p1.flow, 'expense')
  assert.equal(p1.date, '2026-11-27')
  assert.equal(p1.cents, 3250)
  assert.equal(p1.category, '打车')
  assert.equal(p1.accountId, 'wx')

  const p2 = parseQuickSentence('工资到账 8000 储蓄卡', data, today)
  assert.equal(p2.flow, 'salary')
  assert.equal(p2.cents, 800000)
  assert.equal(p2.accountId, 'card')

  const p3 = parseQuickSentence('前天 午饭 25+8', data, today)
  assert.equal(p3.date, '2026-11-26')
  assert.equal(p3.cents, 3300)
})

test('模板建议、商户规则学习、CSV 规则优先与待确认收件箱', () => {
  const data = emptyLedger()
  for (let i = 1; i <= 3; i++) {
    saveEntry(data, { id: 'c-' + i, date: `2026-11-0${i}`, cents: 1800, flow: 'expense', category: '咖啡', note: '瑞幸生椰拿铁' }, today)
  }
  const tplSugg = detectTemplateSuggestions(data)
  assert.equal(tplSugg.length, 1)
  assert.equal(tplSugg[0].cents, 1800)

  saveTemplate(data, { id: 'tpl-1', name: '早八瑞幸', flow: 'expense', cents: 1800, category: '咖啡', note: '瑞幸', pinned: true })
  const created = applyTemplate(data, 'tpl-1', today, 'e-from-tpl')
  assert.equal(created.cents, 1800)
  assert.equal(created.category, '咖啡')

  learnMerchantRule(data, '盒马鲜生', 'expense', '买菜生鲜', 'rule-1')
  const wechatCsv = [
    '微信支付账单明细',
    '交易时间,交易类型,交易对方,商品,收/支,金额(元),支付方式,当前状态,交易单号,商户单号,备注',
    '2026-11-20 12:03:11,商户消费,盒马鲜生,"晚饭食材",支出,¥68.00,零钱,支付成功,1,2,/',
  ].join('\n')
  const parsedCsv = parseBillCsv(wechatCsv, today, data.rules)
  assert.equal(parsedCsv.rows[0].category, '买菜生鲜')

  enqueueInboxDraft(data, { id: 'd1', date: today, cents: 2900, flow: 'expense', category: '午餐', note: '面馆', source: 'quick', createdAt: today })
  enqueueInboxDraft(data, { id: 'd2', date: today, cents: 1500, flow: 'expense', category: '咖啡', note: '美式', source: 'shortcut', createdAt: today })
  confirmInboxDraft(data, 'd1', today, 'inb-1')
  assert.equal(data.inbox.length, 1)
  confirmAllInbox(data, today, () => 'inb-2')
  assert.equal(data.inbox.length, 0)
  assert.ok(data.entries.some(e => e.id === 'inb-1'))
  assert.ok(data.entries.some(e => e.id === 'inb-2'))
})

test('分类预算预警、周期识别、自动入账与新手引导', () => {
  const data = emptyLedger()
  applyOnboarding(data, {
    personaIds: ['renter'],
    salaryCents: 1000000,
    payday: 10,
    fixedCents: 300000,
    savingCents: 200000,
    createAccounts: true,
    recurringIds: ['房租', '宽带与话费'],
  }, today, (() => { let n = 0; return () => 'ob-' + ++n })())

  assert.equal(data.preferences.onboarded, true)
  assert.equal(data.accounts.length, 4)
  assert.equal(data.recurring.length, 2)

  // Add 3-month repeating pattern for 健身卡
  saveEntry(data, { id: 'g1', date: '2026-09-05', cents: 20000, flow: 'expense', category: '运动健身', note: '月卡' }, today)
  saveEntry(data, { id: 'g2', date: '2026-10-06', cents: 20500, flow: 'expense', category: '运动健身', note: '月卡' }, today)
  saveEntry(data, { id: 'g3', date: '2026-11-05', cents: 20000, flow: 'expense', category: '运动健身', note: '月卡' }, today)
  const candidates = detectRecurringCandidates(data)
  assert.ok(candidates.some(c => c.category === '运动健身'))

  // Category budgets & last month suggestions
  const lastMonthSugg = suggestCategoryBudgetsFromLastMonth(data, '2026-11')
  assert.equal(lastMonthSugg[0].category, '运动健身')
  saveCategoryBudget(data, { id: 'cb1', month: '2026-11', category: '餐饮', limitCents: 10000 })
  saveEntry(data, { id: 'f1', date: today, cents: 8500, flow: 'expense', category: '餐饮', note: '' }, today)
  let status = categoryBudgetStatus(data, '2026-11', today)
  assert.equal(status[0].status, 'warn80')
  saveEntry(data, { id: 'f2', date: today, cents: 2000, flow: 'expense', category: '餐饮', note: '' }, today)
  status = categoryBudgetStatus(data, '2026-11', today)
  assert.equal(status[0].status, 'over100')

  // Auto-book recurring
  saveRecurring(data, { id: 'auto-1', name: '会员', flow: 'fixed', cents: 2500, category: '会员订阅', dayOfMonth: 20, note: '', enabled: true, autoBook: true })
  const booked = autoBookDueRecurring(data, today, () => 'auto-entry-1')
  assert.equal(booked.length, 1)
  assert.equal(autoBookDueRecurring(data, today, () => 'auto-entry-2').length, 0)

  saveTemplate(data, { id: 'tpl-ob', name: '早餐豆浆', flow: 'expense', cents: 600, category: '早餐', note: '楼下早餐', count: 1, lastUsedDate: today })

  // Backup and WebDAV sync roundtrip for new collections
  const restored = parseLedgerBackup(exportLedgerJson(data))
  assert.deepEqual(restored.templates, data.templates)
  assert.deepEqual(restored.categoryBudgets, data.categoryBudgets)
  assert.deepEqual(restored.preferences, data.preferences)

  const changes = [...flatten(data)].map(([key, value], idx) => ({ key, value, base: 0, opId: 'sync-' + idx }))
  assert.ok(changes.some(c => c.key === 'prefs/onboarded'))
  const target = emptyLedger()
  for (const ch of changes) applyRow(target, { key: ch.key, version: 1, value: ch.value })
  assert.equal(target.preferences.onboarded, true)
  assert.equal(target.categoryBudgets.length, 1)
})

test('WebDAV 可选端到端加密：AES-256-GCM 密文上传、正确口令解密、错误口令拒绝', async () => {
  const payload = JSON.stringify({ hello: '余点', cents: 12345 })
  const encrypted = await encryptDavPayload(payload, 'my-secret-pass', 10000)
  assert.equal(isEncryptedDav(encrypted), true)
  assert.equal(encrypted.includes('12345'), false)
  assert.equal(await decryptDavPayload(encrypted, 'my-secret-pass'), payload)
  await assert.rejects(decryptDavPayload(encrypted, 'wrong-pass'), /口令不正确/)

  // Full exchangeDav E2E roundtrip
  let remoteBody = null, etag = 0
  const transport = async req => {
    if (req.method === 'GET') return { status: remoteBody ? 200 : 404, body: remoteBody ?? '', etag: remoteBody ? `"${etag}"` : null }
    remoteBody = req.body; etag++
    return { status: 201, body: '', etag: `"${etag}"` }
  }
  const res = await exchangeDav(
    transport,
    [{ key: 'entries/e1', base: 0, opId: 'op1', value: { id: 'e1', date: today, cents: 4200, flow: 'expense', category: '午餐', note: '保密内容' } }],
    0,
    {},
    { encrypted: true, passphrase: 'vault-password', iterations: 10000 },
  )
  assert.equal(res.changed, true)
  assert.equal(isEncryptedDav(remoteBody), true)
  assert.equal(remoteBody.includes('保密内容'), false)

  // Missing or wrong passphrase cannot read encrypted remote
  await assert.rejects(exchangeDav(transport, [], 0, {}, { encrypted: true, passphrase: 'bad' }), /口令不正确/)

  // Second device with right passphrase pulls decrypted records cleanly
  const pulled = await exchangeDav(transport, [], 0, {}, { encrypted: true, passphrase: 'vault-password', iterations: 10000 })
  assert.equal(pulled.document.records[0].value.note, '保密内容')
})
