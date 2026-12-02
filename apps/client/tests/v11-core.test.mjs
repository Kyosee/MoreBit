import test from 'node:test'
import assert from 'node:assert/strict'
import { budget, day, emptyLedger, forecast, planFor, saved, valuation } from '../src/domain/finance.ts'
import { cashflow, saveEntry, selectTransactions } from '../src/domain/bookkeeping.ts'
import {
  accountBalance,
  accountsSummary,
  convertCreditDebtToAccount,
  creditCardStatement,
  defaultCreditAccount,
  ensureMonthlySnapshot,
  presetAccounts,
  receivableSummary,
  reconcileAccount,
  saveAccount,
} from '../src/domain/accounts.ts'
import {
  calculateInstallmentIrr,
  calculateMonthlyPayment,
  convertLegacyCreditRepayments,
  debtInsights,
  debtSummary,
  deleteRepayment,
  estimatePeriodSplit,
  recordRepayment,
  saveDebt,
} from '../src/domain/debts.ts'
import { settleMaturedHolding } from '../src/domain/holdings.ts'
import { achieveWish } from '../src/domain/wishes.ts'
import { saveRecurring } from '../src/domain/recurring.ts'
import { createShardedUniDriver } from '../src/domain/storage.ts'
import { collectDueReminders } from '../src/domain/notifications.ts'
import { exportLedgerJson, parseLedgerBackup } from '../src/domain/backup.ts'
import { emptyDav, mergeDav, parseDav } from '../src/domain/webdav.ts'
import { applyRow, flatten } from '../src/domain/ledger-sync.ts'
import { utf8Bytes } from '../src/domain/webdav.ts'

const today = '2026-11-28'

test('轻账户多流向余额计算、余额核对与待收借款统计', () => {
  const data = emptyLedger()
  for (const acct of presetAccounts('2026-11-01')) saveAccount(data, acct)
  saveAccount(data, defaultCreditAccount('2026-11-01'))
  data.accounts.find(a => a.id === 'acct-debit').openingCents = 500000

  saveEntry(data, { id: 'e1', date: '2026-11-02', cents: 12000, flow: 'expense', category: '午餐', note: '', accountId: 'acct-wx' }, today)
  saveEntry(data, { id: 'e2', date: '2026-11-03', cents: 2000, flow: 'refund', category: '退款', note: '', accountId: 'acct-wx' }, today)
  saveEntry(data, { id: 'e3', date: '2026-11-04', cents: 100000, flow: 'transfer', category: '账户转账', note: '', accountId: 'acct-debit', toAccountId: 'acct-wx' }, today)
  saveEntry(data, { id: 'e4', date: '2026-11-05', cents: 50000, flow: 'lend', category: '借出周转', note: '小李', accountId: 'acct-ali' }, today)
  saveEntry(data, { id: 'e5', date: '2026-11-06', cents: 20000, flow: 'collect', category: '收回借款', note: '小李', accountId: 'acct-ali' }, today)
  saveEntry(data, { id: 'e6', date: '2026-11-07', cents: 30000, flow: 'borrow', category: '亲友借款', note: '老张', accountId: 'acct-cash' }, today)

  assert.equal(accountBalance(data, data.accounts.find(a => a.id === 'acct-wx'), today), 90000)
  assert.equal(accountBalance(data, data.accounts.find(a => a.id === 'acct-debit'), today), 400000)
  assert.equal(accountBalance(data, data.accounts.find(a => a.id === 'acct-ali'), today), -30000)
  assert.equal(accountBalance(data, data.accounts.find(a => a.id === 'acct-cash'), today), 30000)

  const rec = receivableSummary(data, today)
  assert.equal(rec.lent, 50000)
  assert.equal(rec.collected, 20000)
  assert.equal(rec.outstanding, 30000)

  const recResult = reconcileAccount(data, 'acct-wx', 88500, today, 'adj-1')
  assert.equal(recResult.adjusted, true)
  assert.equal(recResult.diff, -1500)
  assert.equal(accountBalance(data, data.accounts.find(a => a.id === 'acct-wx'), today), 88500)
  assert.equal(data.accounts.find(a => a.id === 'acct-wx').lastReconciledDate, today)

  const cf = cashflow(selectTransactions(data, '2026-11', { through: today }))
  assert.equal(cf.grossExpense, 12000)
  assert.equal(cf.refunds, 2000)
  assert.equal(cf.expense, 10000)
  assert.equal(cf.income, 0)
  assert.equal(cf.transfers, 100000)
  assert.equal(cf.adjustments, -1500)
})

test('信用卡账户账单周期、跨月还款日夹紧与转账还款不重复计支出', () => {
  const data = emptyLedger()
  saveAccount(data, { id: 'debit', name: '储蓄卡', kind: 'debit', icon: 'assets', order: 1, openingCents: 1000000, openingDate: '2026-09-01', archived: false })
  saveAccount(data, { id: 'cc', name: '招行卡', kind: 'credit', icon: 'wallet', order: 2, openingCents: 0, openingDate: '2026-09-01', creditLimit: 2000000, billDay: 20, dueDay: 10, archived: false })

  saveEntry(data, { id: 's1', date: '2026-11-10', cents: 150000, flow: 'expense', category: '数码产品', note: '耳机', accountId: 'cc' }, today)
  saveEntry(data, { id: 's2', date: '2026-11-22', cents: 40000, flow: 'expense', category: '餐饮', note: '聚餐', accountId: 'cc' }, today)

  const stmtBefore = creditCardStatement(data, data.accounts[1], today)
  assert.equal(stmtBefore.billDate, '2026-11-20')
  assert.equal(stmtBefore.dueDate, '2026-12-10')
  assert.equal(stmtBefore.daysUntilDue, 12)
  assert.equal(stmtBefore.statementSpend, 150000)
  assert.equal(stmtBefore.statementRemaining, 150000)
  assert.equal(stmtBefore.unbilledSpend, 40000)
  assert.equal(stmtBefore.currentDebt, 190000)
  assert.equal(stmtBefore.availableCredit, 1810000)

  saveEntry(data, { id: 'repay-cc', date: today, cents: 150000, flow: 'transfer', category: '信用卡还款', note: '招行卡还款', accountId: 'debit', toAccountId: 'cc' }, today)
  const stmtAfter = creditCardStatement(data, data.accounts[1], today)
  assert.equal(stmtAfter.statementPaid, 150000)
  assert.equal(stmtAfter.statementRemaining, 0)
  assert.equal(stmtAfter.currentDebt, 40000)

  // Cashflow expense stays 150000 + 40000 = 190000, NEVER 340000!
  const cf = cashflow(selectTransactions(data, '2026-11', { through: today }))
  assert.equal(cf.expense, 190000)

  // Short-month clamping on billDay=31 / dueDay=31 in Feb
  saveAccount(data, { id: 'cc-feb', name: '月末卡', kind: 'credit', icon: 'wallet', order: 3, openingCents: 0, openingDate: '2026-01-01', billDay: 31, dueDay: 31, archived: false })
  const febStmt = creditCardStatement(data, data.accounts[2], '2026-02-15')
  assert.equal(febStmt.billDate, '2026-01-31')
  assert.equal(febStmt.dueDate, '2026-02-28')

  const snap = ensureMonthlySnapshot(data, today)
  assert.equal(snap.accountsCents, 850000)
  assert.equal(snap.debtsCents, 40000)
  assert.equal(snap.netWorthCents, 810000)
})

test('房贷月供计算、本息拆分还款（含末期放行）、预算自动预留与撤销回滚', () => {
  const data = emptyLedger()
  data.plans.push({ id: '2026-11', opening: 1000000, fixed: 0, reserve: 0, salary: 0, payday: 10, saving: 0 })
  saveRecurring(data, { id: 'net-rec', name: '宽带', flow: 'fixed', cents: 10000, category: '宽带话费', dayOfMonth: 29, note: '', enabled: true })

  const pmtEq = calculateMonthlyPayment(10000000, 120, 3.6, 'equal_payment')
  assert.ok(pmtEq > 99000 && pmtEq < 100000)
  const pmtPrinc = calculateMonthlyPayment(10000000, 120, 3.6, 'equal_principal')
  assert.equal(pmtPrinc, Math.round(10000000 / 120 + 10000000 * 0.036 / 12))

  saveDebt(data, {
    id: 'loan-1',
    name: '装修贷',
    institution: '建行',
    kind: 'loan',
    repayMethod: 'equal_payment',
    totalCents: 1200000,
    remainingCents: 600000,
    monthlyCents: 205000,
    totalPeriods: 6,
    paidPeriods: 3,
    dueDay: 25,
    apr: 6,
    note: '',
    active: true,
    records: [],
  })

  // Auto reserved before paying: 10000 (recurring) + 205000 (unpaid debt) = 215000
  const bBefore = budget(data, today)
  assert.equal(bBefore.unbookedRecurring, 10000)
  assert.equal(bBefore.unpaidDebts, 205000)
  assert.equal(bBefore.autoReserved, 215000)
  assert.equal(bBefore.cash, 1000000 - 215000)

  const split = estimatePeriodSplit(data.debts[0], 205000)
  assert.deepEqual(split, { principalCents: 202000, interestCents: 3000 })

  const rep = recordRepayment(data, 'loan-1', { id: 'r-1', date: today, amount: 205000, bookMode: 'split' }, today)
  assert.equal(rep.record.principalCents, 202000)
  assert.equal(rep.record.interestCents, 3000)
  assert.equal(data.debts[0].remainingCents, 398000)
  assert.equal(data.entries.length, 2)

  // Only interest (3000) counts as consumer expense; principal transfer (202000) does not inflate cashflow.expense!
  const cf = cashflow(selectTransactions(data, '2026-11', { through: today }))
  assert.equal(cf.expense, 3000)
  // Budget cash stays exactly 785000 (fixedPaid=3000 + debtTransferPaid=202000 + unbookedRecurring=10000 = 215000)
  const bAfter = budget(data, today)
  assert.equal(bAfter.cash, 1000000 - 215000)
  assert.equal(bAfter.debtTransferPaid, 202000)

  // Final payoff where principal + interest > remainingCents must succeed cleanly!
  data.debts[0].remainingCents = 100000
  const finalPay = recordRepayment(data, 'loan-1', {
    id: 'r-final',
    date: today,
    amount: 100500,
    bookMode: 'split',
    principalCents: 100000,
    interestCents: 500,
  }, today)
  assert.equal(finalPay.settled, true)
  assert.equal(data.debts[0].remainingCents, 0)

  // Rollback restores both linked entries and principal
  deleteRepayment(data, 'loan-1', 'r-final')
  assert.equal(data.debts[0].remainingCents, 100000)
  assert.equal(data.debts[0].active, true)
  assert.equal(data.entries.length, 2)
})

test('分期 IRR 真实年化测算、债务雪崩建议与旧信用卡记录一键转转账', () => {
  const irr = calculateInstallmentIrr(1200000, 7200, 12)
  assert.ok(irr.apr > 12.9 && irr.apr < 13.2, `unexpected IRR ${irr.apr}`)
  assert.equal(irr.totalFeeCents, 86400)
  assert.equal(irr.monthlyPaymentCents, 107200)

  const data = emptyLedger()
  data.holdings.push({
    id: 'h-low', type: 'demand', name: '零钱通', institution: '微信', principal: 500000,
    start: '2026-01-01', end: '', rate: 1.5, basis: 0, certificate: '银行卡 / 电子账户',
    renew: 0, reminder: null, include: false, method: 'reference', face: 0, units: 0, price: 0,
    previous: null, priceDate: today, receipts: [],
  })
  saveDebt(data, {
    id: 'd-cc', name: '招行信用卡', institution: '招行', kind: 'credit',
    totalCents: 300000, remainingCents: 300000, monthlyCents: 300000, totalPeriods: 0, paidPeriods: 0,
    dueDay: 15, apr: 0, note: '', active: true, records: [],
  })
  saveDebt(data, {
    id: 'd-high', name: '高息分期', institution: '某平台', kind: 'installment',
    totalCents: 1000000, remainingCents: 800000, monthlyCents: 100000, totalPeriods: 10, paidPeriods: 2,
    dueDay: 20, apr: 15, note: '', active: true, records: [],
  })

  // Record legacy fixed repayment on credit card, then convert it
  recordRepayment(data, 'd-cc', { id: 'rep-old', date: today, amount: 100000, bookMode: 'fixed' }, today)
  assert.equal(data.entries[0].flow, 'fixed')
  const fixedCount = convertLegacyCreditRepayments(data)
  assert.equal(fixedCount, 1)
  assert.equal(data.entries[0].flow, 'transfer')
  assert.equal(data.entries[0].category, '信用卡还款')

  const insight = debtInsights(data, today)
  assert.equal(insight.avalancheOrder[0].id, 'd-high')
  assert.equal(insight.suggestions.length, 1)
  assert.equal(insight.suggestions[0].annualSpreadSavingsCents, Math.round(500000 * 13.5 / 100))

  // Convert legacy credit debt to real credit account
  const ccAcct = convertCreditDebtToAccount(data, 'd-cc', today, 'acct-cc-conv', 5)
  assert.equal(ccAcct.kind, 'credit')
  assert.equal(ccAcct.openingCents, -200000)
  assert.equal(data.debts.find(d => d.id === 'd-cc').active, false)
})

test('待报销挂账隔离、心愿关联生息、加权预测与一步实现心愿', () => {
  const data = emptyLedger()
  data.plans.push({ id: '2026-11', opening: 500000, fixed: 0, reserve: 0, salary: 800000, payday: 10, saving: 150000 })
  saveAccount(data, { id: 'wx', name: '微信', kind: 'ewallet', icon: 'wallet', order: 1, openingCents: 500000, openingDate: '2026-11-01', archived: false })

  // Pending reimbursement deducts from account cash, NOT personal budget/expense!
  saveEntry(data, { id: 'reimb-1', date: today, cents: 80000, flow: 'expense', category: '打车', note: '出差垫付', accountId: 'wx', reimburse: 'pending' }, today)
  assert.equal(accountBalance(data, data.accounts[0], today), 420000)
  assert.equal(budget(data, today).spent, 0)
  assert.equal(cashflow(selectTransactions(data, '2026-11', { through: today })).reimbursePending, 80000)

  // Wish linked to holding yields
  data.holdings.push({
    id: 'yeb', type: 'demand', name: '余额宝', institution: '蚂蚁', principal: 2000000,
    start: '2026-10-01', end: '', rate: 2.0, basis: 0, certificate: '银行卡 / 电子账户',
    renew: 0, reminder: null, include: false, method: 'reference', face: 0, units: 0, price: 0,
    previous: null, priceDate: today,
    receipts: [
      { id: 'r-old', amount: 1500, date: '2026-10-31', period: '2026-10-01', settled: true },
      { id: 'r-new', amount: 2500, date: '2026-11-20', period: '2026-11-01', settled: true },
    ],
  })
  data.wishes.push({
    id: 'wish-1', name: '新相机', target: 100000, initial: 40000, share: 100, image: 'computer',
    allocations: [{ id: 'al-1', cents: 30000, date: '2026-11-05' }],
    linkedHoldingId: 'yeb', linkedSince: '2026-11-01', deadline: '2026-12-28',
  })
  assert.equal(saved(data.wishes[0], data, today), 72500)

  // Add 10 covered days (between 7 and 29) -> weighted forecast uses actual + plan
  for (let i = 0; i < 10; i++) {
    const d = `2026-11-${String(10 + i).padStart(2, '0')}`
    saveEntry(data, { id: 'd-' + i, date: d, cents: 2000, flow: 'expense', category: '午餐', note: '' }, today)
  }
  const fc = forecast(data, data.wishes[0], today)
  assert.equal(fc.covered, 11)
  assert.equal(fc.daysToDeadline, 30)
  assert.equal(fc.requiredDaily, Math.ceil(27500 / 30))

  // Achieve wish in one step: releases reserved allocations so current-month budget doesn't get double-hit!
  const budgetBefore = budget(data, today).cash
  const res = achieveWish(data, 'wish-1', {
    date: today, actualCostCents: 72500, category: '数码产品', accountId: 'wx', entryId: 'e-wish', releaseAllocId: 'rel-1',
  }, today)
  assert.equal(res.wish.status, 'completed')
  assert.equal(res.surplusCents, 0)
  // Saved allocation in Nov was 30000, released 72500, spent 72500 -> net budget change = +30000? Wait:
  // Initial (40000) + linkedYield (2500) were outside Nov allocations; releasing 72500 offset the 72500 expense -> cash goes up by 0 relative to total, actually +42500 vs before!
  // Let's verify exact math: before = opening(500k) - spent(20k) + receipts(2.5k) - reserved(30k) = 452500;
  // after = opening(500k) - spent(92.5k) + receipts(2.5k) - reserved(30k - 72.5k = -42.5k) = 452500! Exact invariance!
  assert.equal(budget(data, today).cash, budgetBefore)
})

test('定期存款到期处理：本息转存与到期转出账户', () => {
  const data = emptyLedger()
  saveAccount(data, { id: 'bank', name: '银行卡', kind: 'debit', icon: 'assets', order: 1, openingCents: 100000, openingDate: '2025-11-01', archived: false })
  data.holdings.push({
    id: 'cd-1', type: 'term', name: '一年定期', institution: '工行', principal: 10000000,
    start: '2025-11-20', end: '2026-11-20', rate: 2.5, basis: 0, certificate: '存单',
    renew: 2, reminder: 7, include: true, method: 'reference', face: 0, units: 0, price: 0,
    previous: null, priceDate: '2025-11-20', receipts: [], payment: { every: 0, first: '2026-11-20' },
  })
  data.holdings.push({
    id: 'cd-2', type: 'term', name: '半年定期', institution: '招行', principal: 5000000,
    start: '2026-05-20', end: '2026-11-20', rate: 2.0, basis: 0, certificate: '存单',
    renew: 0, reminder: 7, include: true, method: 'reference', face: 0, units: 0, price: 0,
    previous: null, priceDate: '2026-05-20', receipts: [],
  })

  // Principal + interest rollover
  const rolled = settleMaturedHolding(data, 'cd-1', {
    mode: 2, date: '2026-11-20', interestCents: 250000, newRate: 2.1, newHoldingId: 'cd-1-next', receiptId: 'rc-1',
  }, today)
  assert.equal(rolled.settledHolding.status, 'matured')
  assert.equal(valuation(rolled.settledHolding, today).value, 0)
  assert.equal(valuation(rolled.settledHolding, today).cash, 250000)
  assert.equal(rolled.newHolding.principal, 10250000)
  assert.equal(rolled.newHolding.start, '2026-11-20')
  assert.equal(rolled.newHolding.end, '2027-11-20')
  assert.equal(rolled.newHolding.rate, 2.1)

  // Matured cash-out into debit account
  settleMaturedHolding(data, 'cd-2', {
    mode: 0, date: '2026-11-20', interestCents: 50000, targetAccountId: 'bank', newHoldingId: 'unused', receiptId: 'rc-2', transferEntryId: 'tr-cd2',
  }, today)
  assert.equal(accountBalance(data, data.accounts[0], today), 100000 + 5000000 + 50000)
})

test('分片存储驱动：写入超 1.2MB 跨年度账本数据不超单片 512KB 上限且完整读回', async () => {
  const backing = new Map()
  const mockUni = {
    getStorageSync: key => backing.get(key),
    setStorageSync: (key, val) => {
      assert.ok(utf8Bytes(String(val)) <= 512 * 1024, `shard ${key} exceeded 512KB`)
      backing.set(key, val)
    },
    removeStorageSync: key => backing.delete(key),
    getStorageInfoSync: () => ({ currentSize: 800, limitSize: 10240 }),
  }
  const driver = createShardedUniDriver(mockUni, 256 * 1024)
  const changes = []
  for (let i = 0; i < 9000; i++) {
    const year = i % 2 === 0 ? '2025' : '2026'
    changes.push({
      key: `entries/e-${i}`,
      value: { id: `e-${i}`, date: `${year}-11-15`, cents: 2500 + i, flow: 'expense', category: '午餐', note: '这是一段用于测试超过1MB账本数据自动分片存储的备注文本内容-' + i },
    })
  }
  const totalBytes = utf8Bytes(JSON.stringify(changes.map(c => c.value)))
  assert.ok(totalBytes > 1.2 * 1024 * 1024)

  await driver.putRows(changes)
  await driver.putMeta({ cursor: 12, schema: 2 })
  const shardKeys = [...backing.keys()].filter(k => k.startsWith('mb.r.'))
  assert.ok(shardKeys.length >= 5)

  // Reload from a fresh driver instance backed by the same storage map
  const driver2 = createShardedUniDriver(mockUni, 256 * 1024)
  const loaded = await driver2.loadAll()
  assert.equal(loaded.rows.size, 9000)
  assert.equal(loaded.meta.cursor, 12)
  assert.equal(loaded.meta.schema, 2)
  const u = await driver2.usage()
  assert.equal(u.used, 800 * 1024)
})

test('新模型经备份校验与 WebDAV 同步协议完整往返，且兼容提醒收集', () => {
  const data = emptyLedger()
  saveAccount(data, { id: 'a1', name: '零钱', kind: 'ewallet', icon: 'wallet', order: 1, openingCents: 10000, openingDate: '2026-11-01', archived: false })
  saveAccount(data, { id: 'c1', name: '招行卡', kind: 'credit', icon: 'wallet', order: 2, openingCents: 0, openingDate: '2026-10-01', billDay: 5, dueDay: 30, archived: false })
  saveEntry(data, { id: 'e1', date: '2026-11-02', cents: 5000, flow: 'expense', category: '咖啡', note: '', accountId: 'c1', reimburse: 'pending', tags: ['出差'] }, today)
  ensureMonthlySnapshot(data, today)

  const reminders = collectDueReminders(data, today)
  assert.ok(reminders.some(r => r.kind === 'credit' && r.id === 'credit:c1'))

  const backupJson = exportLedgerJson(data)
  const restored = parseLedgerBackup(backupJson)
  assert.deepEqual(restored.accounts, data.accounts)
  assert.deepEqual(restored.snapshots, data.snapshots)
  assert.deepEqual(restored.entries, data.entries)

  const changes = [...flatten(data)].map(([key, value], idx) => ({ key, value, base: 0, opId: 'op-' + idx }))
  const merged = mergeDav(emptyDav(), changes)
  const synced = emptyLedger()
  for (const row of parseDav(JSON.stringify(merged.document)).records) applyRow(synced, row)
  assert.deepEqual(synced.accounts, data.accounts)
  assert.deepEqual(synced.snapshots, data.snapshots)
  assert.deepEqual(synced.entries, data.entries)
})
