import test from 'node:test'
import assert from 'node:assert/strict'
import { budget, displayMoney, emptyLedger, money, saved } from '../src/domain/finance.ts'
import { extractTagsFromNote, saveEntry, saveMonthlyPlan } from '../src/domain/bookkeeping.ts'
import { accountBalance, accountsSummary, ensureMonthlySnapshot, saveAccount } from '../src/domain/accounts.ts'
import { debtSummary } from '../src/domain/debts.ts'
import { createHoldingWithFunding, recordHoldingNav, settleMaturedHolding } from '../src/domain/holdings.ts'
import { wishIcon, wishIconTone } from '../src/domain/finance-art.ts'
import { payments } from '../src/domain/payments.ts'
import { bookRecurring, dueRecurring, isBookedInCurrentCycle, recurringCycleLabel, saveRecurring } from '../src/domain/recurring.ts'
import {
  applyOnboarding,
  learnMerchantRule,
  parseQuickSentence,
  renameOrMergeCategory,
  rolloverMonthSurplus,
  saveCategoryBudget,
} from '../src/domain/convenience.ts'
import { tagTotals } from '../src/domain/reports.ts'
import { exportLedgerJson, exportTransactionsCsv, importBillRows, parseBillCsv, parseLedgerBackup } from '../src/domain/backup.ts'
import { exchangeDavV2, v2IndexFile } from '../src/domain/webdav-v2.ts'
import { clearShardedUniStorage, createShardedUniDriver } from '../src/domain/storage.ts'
import { collectDueReminders } from '../src/domain/notifications.ts'

const today = '2026-11-28'

test('按年与按周周期账单：目标月份触发、跨月不重复预留、周状态准确', () => {
  const data = emptyLedger()
  data.plans.push({ id: '2026-03', opening: 500000, fixed: 0, reserve: 0, salary: 0, payday: 10, saving: 0 })
  data.plans.push({ id: '2026-11', opening: 500000, fixed: 0, reserve: 0, salary: 0, payday: 10, saving: 0 })
  saveAccount(data, { id: 'debit-1', name: '工资卡', kind: 'debit', icon: 'assets', order: 1, openingCents: 1000000, openingDate: '2026-01-01', archived: false })

  saveRecurring(data, {
    id: 'heat', name: '供暖费', flow: 'fixed', cents: 240000, category: '供暖费',
    dayOfMonth: 15, monthOfYear: 11, interval: 'yearly', note: '年度采暖', enabled: true, accountId: 'debit-1',
  })
  assert.equal(recurringCycleLabel(data.recurring[0]), '每年 11 月 15 日')

  // In March (not target month 11), yearly bill is neither due nor reserved in budget!
  assert.equal(dueRecurring(data, '2026-03-20').items.length, 0)
  assert.equal(budget(data, '2026-03-20').unbookedRecurring, 0)

  // In Nov before 15th: not due yet, but reserved in Nov budget
  assert.equal(dueRecurring(data, '2026-11-10').items.length, 0)
  assert.equal(budget(data, '2026-11-10').unbookedRecurring, 240000)

  // On Nov 15th: due; once booked, account is debited and Dec no longer reserves it
  assert.equal(dueRecurring(data, '2026-11-15').items.length, 1)
  const booked = bookRecurring(data, 'heat', '2026-11-15', 'rec-heat-2026')
  assert.equal(booked.accountId, 'debit-1')
  assert.equal(isBookedInCurrentCycle(data.recurring[0], '2026-11-20'), true)
  assert.equal(budget(data, '2026-11-20').unbookedRecurring, 0)
  assert.equal(budget(data, '2026-12-15').unbookedRecurring, 0)

  // Weekly recurring booked status and cycle label
  saveRecurring(data, {
    id: 'milk', name: '鲜奶配送', flow: 'expense', cents: 5000, category: '买菜生鲜',
    dayOfMonth: 3, interval: 'weekly', note: '', enabled: true,
  })
  assert.equal(recurringCycleLabel(data.recurring[1]), '每周三')
  assert.equal(isBookedInCurrentCycle(data.recurring[1], '2026-11-04'), false)
  bookRecurring(data, 'milk', '2026-11-04', 'rec-milk-1')
  assert.equal(isBookedInCurrentCycle(data.recurring[1], '2026-11-05'), true)
  assert.equal(isBookedInCurrentCycle(data.recurring[1], '2026-11-11'), false)
  // Remaining Wednesdays in Nov 2026 after Nov 4: Nov 11, 18, 25 (3 occurrences = 15000)
  assert.equal(budget(data, '2026-11-05').unbookedRecurring, 15000)

  // Validation & backup roundtrip with monthOfYear & accountId
  const restored = parseLedgerBackup(exportLedgerJson(data))
  assert.equal(restored.recurring[0].monthOfYear, 11)
  assert.equal(restored.recurring[0].accountId, 'debit-1')
})

test('定期到期转心愿不打爆本月预算、仅本金转存利息入账户、已结清资产不再催付息', () => {
  const data = emptyLedger()
  data.plans.push({ id: '2026-11', opening: 300000, fixed: 0, reserve: 0, salary: 0, payday: 10, saving: 0 })
  saveAccount(data, { id: 'card', name: '储蓄卡', kind: 'debit', icon: 'assets', order: 1, openingCents: 100000, openingDate: '2025-11-01', archived: false })
  data.wishes.push({ id: 'w-house', name: '首付基金', target: 50000000, initial: 0, share: 50, image: 'heart', allocations: [] })
  data.holdings.push(
    {
      id: 'cd-wish', type: 'term', name: '到期转心愿存单', institution: '工行', principal: 10000000,
      start: '2025-11-20', end: '2026-11-20', rate: 2.5, basis: 0, certificate: '存单',
      renew: 0, reminder: 7, include: false, method: 'reference', face: 0, units: 0, price: 0,
      previous: null, priceDate: '2025-11-20', receipts: [], payment: { every: 0, first: '2026-11-20' },
    },
    {
      id: 'cd-p-only', type: 'term', name: '仅本金转存存单', institution: '招行', principal: 5000000,
      start: '2025-11-20', end: '2026-11-20', rate: 2.0, basis: 0, certificate: '存单',
      renew: 1, reminder: 7, include: false, method: 'reference', face: 0, units: 0, price: 0,
      previous: null, priceDate: '2025-11-20', receipts: [], payment: { every: 0, first: '2026-11-20' },
    },
  )

  const cashBefore = budget(data, today).cash
  assert.equal(cashBefore, 300000)

  // Settle cd-wish -> transfer principal + interest to wish; monthly spendable cash stays 300000 (not -9700000!)
  settleMaturedHolding(data, 'cd-wish', {
    mode: 0, date: '2026-11-20', interestCents: 250000, targetWishId: 'w-house',
    newHoldingId: 'unused', receiptId: 'rc-w1', allocId: 'al-w1',
  }, today)
  assert.equal(saved(data.wishes[0], data, today), 10250000)
  assert.equal(budget(data, today).cash, cashBefore)

  // Settle cd-p-only (mode 1: principal only renewed, interest paid into debit card)
  const renewed = settleMaturedHolding(data, 'cd-p-only', {
    mode: 1, date: '2026-11-20', interestCents: 100000, targetAccountId: 'card',
    newHoldingId: 'cd-p-next', receiptId: 'rc-p1',
  }, today)
  assert.equal(renewed.newHolding.principal, 5000000)
  assert.equal(accountBalance(data, data.accounts[0], today), 100000 + 100000)

  // Matured holdings must not generate overdue payment periods or reminders!
  assert.equal(payments(data, today, today).filter(p => p.asset.id === 'cd-wish' || p.asset.id === 'cd-p-only').length, 0)
  assert.equal(collectDueReminders(data, today).some(r => r.kind === 'payment' && r.id.includes('cd-wish')), false)

  // Backup validation roundtrip preserves excludeBudget on wish allocations
  const restored = parseLedgerBackup(exportLedgerJson(data))
  assert.equal(restored.wishes[0].allocations[0].excludeBudget, true)
})

test('上月结余滚存含资产收益、投入心愿不扣本月预算且继承计划参数', () => {
  const data = emptyLedger()
  data.plans.push({ id: '2026-10', opening: 50000, fixed: 100000, reserve: 0, salary: 800000, payday: 10, saving: 200000 })
  saveEntry(data, { id: 's-oct', date: '2026-10-10', cents: 800000, flow: 'salary', category: '工资', note: '' }, today)
  saveEntry(data, { id: 'e-oct', date: '2026-10-15', cents: 300000, flow: 'expense', category: '餐饮', note: '' }, today)
  data.holdings.push({
    id: 'h-oct', type: 'demand', name: '活期', institution: '银行', principal: 1000000,
    start: '2026-01-01', end: '', rate: 2, basis: 0, certificate: '银行卡 / 电子账户',
    renew: 0, reminder: null, include: false, method: 'reference', face: 0, units: 0, price: 0,
    previous: null, priceDate: '2026-01-01',
    receipts: [{ id: 'r-oct', amount: 10000, date: '2026-10-25', period: '2026-10-01', settled: true }],
  })
  data.wishes.push(
    { id: 'w1', name: '心愿一', target: 500000, initial: 0, share: 50, image: 'heart', allocations: [] },
    { id: 'w2', name: '心愿二', target: 500000, initial: 0, share: 50, image: 'travel', allocations: [] },
  )

  // Oct surplus = opening(50000) + salary(800000) + receipts(10000) - expense(300000) = 560000
  const novCashBefore = budget(data, today).cash
  const resWish = rolloverMonthSurplus(data, '2026-10', '2026-11', 'wish', today, { wishId: 'w2' })
  assert.equal(resWish.rolledCents, 560000)
  assert.equal(saved(data.wishes[1], data, today), 560000)
  // Nov spendable budget must NOT drop by 560000!
  assert.equal(budget(data, today).cash, novCashBefore)

  // Reset history and verify rolling over to next_month inherits Oct salary/fixed/saving
  data.preferences.monthRolloverHistory = []
  const resNext = rolloverMonthSurplus(data, '2026-10', '2026-11', 'next_month', today)
  assert.equal(resNext.rolledCents, 560000)
  const novPlan = data.plans.find(p => p.id === '2026-11')
  assert.equal(novPlan?.opening, 560000)
  assert.equal(novPlan?.salary, 800000)
  assert.equal(novPlan?.fixed, 100000)
  assert.equal(novPlan?.saving, 200000)
})

test('非信用账户负余额计入净资产、工资确认自动入账账户、新手引导隐藏组与分类预算合并去重', () => {
  const data = emptyLedger()
  saveAccount(data, { id: 'wx', name: '微信', kind: 'ewallet', icon: 'wallet', order: 1, openingCents: 0, openingDate: '2026-11-01', archived: false })
  saveAccount(data, { id: 'bank', name: '招行储蓄卡', kind: 'debit', icon: 'assets', order: 2, openingCents: 200000, openingDate: '2026-11-01', archived: false })
  saveEntry(data, { id: 'over', date: '2026-11-05', cents: 30000, flow: 'expense', category: '午餐', note: '', accountId: 'wx' }, today)

  const sum = accountsSummary(data, today)
  assert.equal(sum.accountDeficit, 30000)
  assert.equal(sum.totalNet, 170000)
  assert.equal(debtSummary(data, today).netWorth, 170000)
  assert.equal(ensureMonthlySnapshot(data, today).netWorthCents, 170000)

  // Salary confirmation credits debit card automatically
  saveMonthlyPlan(data, { id: '2026-11', opening: 0, fixed: 0, reserve: 0, salary: 1000000, payday: 10, saving: 0 }, today, true)
  assert.equal(accountBalance(data, data.accounts[1], today), 1200000)

  // Onboarding writes hiddenGroups intersection
  const obData = emptyLedger()
  applyOnboarding(obData, {
    personaIds: ['student'],
    salaryCents: 300000, payday: 1, fixedCents: 50000, savingCents: 50000, createAccounts: false,
  }, today, () => 'id-ob')
  assert.deepEqual(obData.preferences.hiddenGroups, ['养宠', '家庭', '居家'])

  // Category merge deduplicates same-month budgets
  saveCategoryBudget(data, { id: 'b1', month: '2026-11', category: '老外卖', limitCents: 50000 })
  saveCategoryBudget(data, { id: 'b2', month: '2026-11', category: '外卖', limitCents: 80000 })
  renameOrMergeCategory(data, '老外卖', '外卖')
  assert.equal(data.categoryBudgets.length, 1)
  assert.equal(data.categoryBudgets[0].limitCents, 130000)
})

test('标签提取与统计、多币种符号、增强 CSV 往返与商户规则自动填账户', () => {
  const data = emptyLedger()
  saveAccount(data, { id: 'wx', name: '微信零钱', kind: 'ewallet', icon: 'wallet', order: 1, openingCents: 100000, openingDate: '2026-11-01', archived: false })

  assert.deepEqual(extractTagsFromNote('大阪机票 #日本旅行 #出差 #日本旅行'), ['日本旅行', '出差'])
  const parsed = parseQuickSentence('昨天 午饭 45 #团建 微信零钱', data, today)
  assert.deepEqual(parsed?.tags, ['团建'])
  assert.equal(parsed?.accountId, 'wx')

  saveEntry(data, {
    id: 't1', date: today, cents: 72500, flow: 'expense', category: '餐饮',
    note: '东京拉面 #日本旅行', accountId: 'wx', currency: 'USD', originalCents: 10000, reimburse: 'pending',
  }, today)
  saveEntry(data, {
    id: 't2', date: today, cents: 20000, flow: 'expense', category: '出行',
    note: '地铁', tags: ['日本旅行'], accountId: 'wx',
  }, today)

  // Inline #标签 works in tagTotals (excluding reimburse=pending as expected)
  const tags = tagTotals(data, '2026-11-01', '2026-11-30')
  assert.equal(tags[0].tag, '日本旅行')
  assert.equal(tags[0].cents, 20000)

  // Currency formatting respects currency code & privacy mask
  assert.equal(money(12345, 'USD'), '$123.45')
  assert.equal(displayMoney(12345, true, 'USD'), '$••••')
  assert.equal(money(50000, 'EUR'), '€500.00')

  // CSV export/import roundtrip preserves account, tags, foreign currency, reimburse
  const csv = exportTransactionsCsv(data, '2026-11')
  assert.ok(csv.startsWith('\uFEFF日期,类型,分类,金额(元),备注,账户,标签,原币种,原金额,报销状态'))
  const reParsed = parseBillCsv(csv, today, [], data.accounts)
  const target = emptyLedger()
  saveAccount(target, data.accounts[0])
  let seq = 0
  importBillRows(target, reParsed.rows, today, () => 'imp-' + ++seq)
  const impT1 = target.entries.find(e => e.cents === 72500)
  const impT2 = target.entries.find(e => e.cents === 20000)
  assert.equal(impT1?.accountId, 'wx')
  assert.equal(impT1?.currency, 'USD')
  assert.equal(impT1?.originalCents, 10000)
  assert.equal(impT1?.reimburse, 'pending')
  assert.deepEqual(impT2?.tags, ['日本旅行'])

  // WeChat CSV import applies matched rule's accountId
  learnMerchantRule(data, '瑞幸咖啡', 'expense', '咖啡', 'r-luckin', 'wx')
  const wxCsv = [
    '微信支付账单明细',
    '交易时间,交易类型,交易对方,商品,收/支,金额(元),支付方式,当前状态,交易单号,商户单号,备注',
    '2026-11-20 09:00:00,商户消费,瑞幸咖啡,拿铁,支出,¥18.00,零钱,支付成功,1,2,/',
  ].join('\n')
  const wxParsed = parseBillCsv(wxCsv, today, data.rules, data.accounts)
  assert.equal(wxParsed.rows[0].accountId, 'wx')
})

test('WebDAV v2 跨年修改流水日期清理旧年份分片，且删除多账本清理分片存储', async () => {
  const files = new Map()
  let etagCounter = 0
  const transport = async req => {
    const name = req.file || 'morebit-ledger-v1.json'
    if (req.method === 'GET') {
      const item = files.get(name)
      return item ? { status: 200, body: item.body, etag: item.etag } : { status: 404, body: '', etag: null }
    }
    const existing = files.get(name)
    if (req.create && existing) return { status: 412, body: '', etag: null }
    if (!req.create && (!existing || existing.etag !== req.etag)) return { status: 412, body: '', etag: null }
    const etag = `"v-${++etagCounter}"`
    files.set(name, { body: req.body, etag })
    return { status: 201, body: '', etag }
  }

  // Create entry in 2025
  const r1 = await exchangeDavV2(transport, [
    { key: 'entries/move1', value: { id: 'move1', date: '2025-12-31', cents: 5000, flow: 'expense', category: '晚餐', note: '' }, base: 0, opId: 'op1' },
  ], 0, {})
  const v1 = r1.accepted[0].version
  assert.equal(JSON.parse(files.get('morebit-v2-2025.json').body).records.length, 1)

  // Move same entry's date to 2026-01-01
  const r2 = await exchangeDavV2(transport, [
    { key: 'entries/move1', value: { id: 'move1', date: '2026-01-01', cents: 5000, flow: 'expense', category: '晚餐', note: '跨年修正' }, base: v1, opId: 'op2' },
  ], r1.document.revision, { 'entries/move1': v1 })
  assert.equal(r2.accepted.length, 1)
  assert.ok(r2.accepted[0].version > v1)
  // Old 2025 shard must no longer contain move1; 2026 shard must contain it
  const shard2025 = JSON.parse(files.get('morebit-v2-2025.json').body)
  const shard2026 = JSON.parse(files.get('morebit-v2-2026.json').body)
  assert.equal(shard2025.records.some(r => r.key === 'entries/move1'), false)
  assert.equal(shard2026.records.some(r => r.key === 'entries/move1' && r.value.date === '2026-01-01'), true)
  assert.ok(files.has(v2IndexFile))

  // Stale base on cross-year move must produce conflict instead of overwriting
  const r3 = await exchangeDavV2(transport, [
    { key: 'entries/move1', value: { id: 'move1', date: '2025-12-30', cents: 9999, flow: 'expense', category: '晚餐', note: '' }, base: v1, opId: 'op-stale' },
  ], r2.document.revision, { 'entries/move1': r2.accepted[0].version })
  assert.equal(r3.conflicts.length, 1)

  // Sharded uni storage cleanup on profile deletion
  const backing = new Map()
  const mockUni = {
    getStorageSync: k => backing.get(k),
    setStorageSync: (k, v) => backing.set(k, v),
    removeStorageSync: k => backing.delete(k),
  }
  const driver = createShardedUniDriver(mockUni, 4096, 'mb.p_extra')
  await driver.putRows([{ key: 'entries/x1', value: { id: 'x1', date: '2026-11-28', cents: 100, flow: 'expense', category: '餐饮', note: '' } }])
  await driver.putMeta({ cursor: 1, schema: 2 })
  assert.ok([...backing.keys()].some(k => k.startsWith('mb.p_extra.')))
  clearShardedUniStorage(mockUni, 'mb.p_extra')
  assert.equal([...backing.keys()].some(k => k.startsWith('mb.p_extra.')), false)
})

test('净值历史走势记录、新建持仓联动来源账户守恒与 8 种心愿图标校验往返', () => {
  const data = emptyLedger()
  saveAccount(data, { id: 'bank', name: '储蓄卡', kind: 'debit', icon: 'assets', order: 1, openingCents: 1000000, openingDate: '2026-01-01', archived: false })

  // Create floating fund holding funded from bank account -> total net worth conserved (no double counting!)
  const beforeWorth = debtSummary(data, today).netWorth
  const { holding, transferEntry } = createHoldingWithFunding(data, {
    id: 'fund-1', type: 'fund', name: '沪深300ETF', institution: '天天基金', principal: 400000,
    start: '2026-11-01', end: '', rate: 0, basis: 0, certificate: '银行卡 / 电子账户',
    renew: 0, reminder: null, include: false, method: 'nav', face: 0, units: 2000, price: 2.0,
    previous: null, priceDate: '2026-11-01', priceHistory: [{ date: '2026-11-01', price: 2.0 }], receipts: [],
  }, today, { sourceAccountId: 'bank', transferEntryId: 'fund-tr-1' })

  assert.equal(transferEntry?.flow, 'transfer')
  assert.equal(accountBalance(data, data.accounts[0], today), 600000)
  assert.equal(debtSummary(data, today).netWorth, beforeWorth)

  // Record NAV updates across dates and same-day overwrite
  recordHoldingNav(holding, 2.15, '2026-11-10')
  recordHoldingNav(holding, 2.25, '2026-11-20')
  recordHoldingNav(holding, 2.3, '2026-11-20')
  assert.equal(holding.previous, 2.25)
  assert.equal(holding.price, 2.3)
  assert.deepEqual(holding.priceHistory, [
    { date: '2026-11-01', price: 2.0 },
    { date: '2026-11-10', price: 2.15 },
    { date: '2026-11-20', price: 2.3 },
  ])

  // Expanded 4 new wish icons pass validation & resolve icon paths
  for (const img of ['home', 'study', 'gift', 'emergency']) {
    assert.ok(wishIcon(img).endsWith('.svg'))
    assert.ok(wishIconTone(img))
    data.wishes.push({ id: 'w-' + img, name: '心愿-' + img, target: 100000, initial: 0, share: 10, image: img, allocations: [] })
  }

  const restored = parseLedgerBackup(exportLedgerJson(data))
  assert.deepEqual(restored.holdings[0].priceHistory, holding.priceHistory)
  assert.equal(restored.wishes.length, 4)
})
