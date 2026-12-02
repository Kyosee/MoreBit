import test from 'node:test'
import assert from 'node:assert/strict'
import { emptyLedger } from '../src/domain/finance.ts'
import { cashflow, saveEntry, saveMonthlyPlan } from '../src/domain/bookkeeping.ts'
import { accountsSummary, saveAccount } from '../src/domain/accounts.ts'
import { recordRepayment, saveDebt } from '../src/domain/debts.ts'
import { ASSET_PRESETS, rememberedAssetRate, settleMaturedHolding } from '../src/domain/holdings.ts'
import {
  convertToBaseCents,
  renameOrMergeCategory,
  rolloverMonthSurplus,
  saveCategoryBudget,
  saveTemplate,
} from '../src/domain/convenience.ts'
import { rangeReport, tagTotals } from '../src/domain/reports.ts'

const today = '2026-11-28'

test('月末结余结转、分类合并重命名、资产利率记忆、多币种与区间/标签统计', () => {
  const data = emptyLedger()
  saveEntry(data, { id: 'oct-inc', date: '2026-10-10', cents: 500000, flow: 'salary', category: '工资', note: '' }, today)
  saveEntry(data, { id: 'oct-exp', date: '2026-10-15', cents: 200000, flow: 'expense', category: '老外卖', note: '#出差', tags: ['日本旅行'] }, today)
  saveEntry(data, { id: 'nov-exp', date: '2026-11-05', cents: 30000, flow: 'expense', category: '老外卖', note: '午餐', tags: ['日本旅行'] }, today)
  saveTemplate(data, { id: 't1', name: '点外卖', flow: 'expense', cents: 3000, category: '老外卖', note: '', pinned: true })
  saveCategoryBudget(data, { id: 'cb1', month: '2026-11', category: '老外卖', limitCents: 100000 })

  // Surplus rollover into next_month + idempotency
  const roll1 = rolloverMonthSurplus(data, '2026-10', '2026-11', 'next_month', today)
  assert.equal(roll1.rolledCents, 300000)
  assert.equal(roll1.alreadyRolled, false)
  assert.equal(data.plans.find(p => p.id === '2026-11')?.opening, 300000)
  const roll2 = rolloverMonthSurplus(data, '2026-10', '2026-11', 'next_month', today)
  assert.equal(roll2.alreadyRolled, true)

  // Category rename / merge
  const merged = renameOrMergeCategory(data, '老外卖', '外卖')
  assert.equal(merged.updatedCount, 4)
  assert.equal(data.entries.some(e => e.category === '老外卖'), false)
  assert.equal(data.templates[0].category, '外卖')

  // Asset presets & remembered rate
  assert.ok(ASSET_PRESETS.length >= 6)
  data.holdings.push({
    id: 'h1', type: 'term', name: '招商三年存单', institution: '招商银行', principal: 1000000, rate: 2.35,
    basis: 2, start: '2025-11-28', end: '2028-11-28', renew: 0, certificate: '存单',
    reminder: 7, include: true, method: 'reference', face: 0, units: 0, price: 0, previous: null,
    priceDate: '2025-11-28', receipts: [],
  })
  assert.equal(rememberedAssetRate(data, '招商银行', 36), 2.35)

  // Multi-currency conversion
  const converted = convertToBaseCents(10000, 'USD', { currency: 'CNY', exchangeRates: { USD: 7.2 } })
  assert.equal(converted, 72000)

  // Custom range + tag/project breakdown
  const range = rangeReport(data, '2026-10-01', '2026-11-30')
  assert.equal(range.totals.income, 500000)
  assert.equal(range.totals.expense, 230000)
  const tags = tagTotals(data, '2026-10-01', '2026-11-30')
  assert.equal(tags[0].tag, '日本旅行')
  assert.equal(tags[0].cents, 230000)
})

test('随机属性不变量校验（100 次迭代）：复式/轻账户余额守恒、现金流恒等', () => {
  let seed = 2026
  const rng = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296)
  const data = emptyLedger()
  saveAccount(data, { id: 'bank', name: '银行卡', kind: 'debit', icon: 'assets', order: 1, openingCents: 1000000, openingDate: '2026-01-01', archived: false })
  saveAccount(data, { id: 'wx', name: '微信', kind: 'ewallet', icon: 'wallet', order: 2, openingCents: 200000, openingDate: '2026-01-01', archived: false })
  saveMonthlyPlan(data, { id: '2026-11', opening: 100000, fixed: 0, reserve: 0, salary: 1000000, payday: 10, saving: 200000 }, today)
  saveDebt(data, { id: 'd-rand', name: '分期', institution: '行', kind: 'installment', totalCents: 500000, remainingCents: 500000, monthlyCents: 50000, totalPeriods: 10, paidPeriods: 0, dueDay: 28, apr: 12, note: '', active: true, records: [] })

  let expectedTotalNet = 1200000
  for (let i = 0; i < 100; i++) {
    const dayStr = `2026-11-${String(1 + (i % 28)).padStart(2, '0')}`
    const amount = 500 + Math.floor(rng() * 5000)
    const r = rng()
    if (r < 0.5) {
      saveEntry(data, { id: `rnd-${i}`, date: dayStr, cents: amount, flow: 'expense', category: '午餐', note: '', accountId: i % 2 === 0 ? 'bank' : 'wx' }, today)
      expectedTotalNet -= amount
    } else if (r < 0.7) {
      saveEntry(data, { id: `rnd-${i}`, date: dayStr, cents: amount, flow: 'income', category: '兼职', note: '', accountId: 'bank' }, today)
      expectedTotalNet += amount
    } else if (r < 0.85) {
      saveEntry(data, { id: `rnd-${i}`, date: dayStr, cents: amount, flow: 'transfer', category: '转账', note: '', accountId: 'bank', toAccountId: 'wx' }, today)
      // Internal transfer preserves total net across accounts
    } else {
      saveEntry(data, { id: `rnd-${i}`, date: dayStr, cents: amount, flow: 'refund', category: '退款', note: '', accountId: 'wx' }, today)
      expectedTotalNet += amount
    }
    if (i === 50) {
      recordRepayment(data, 'd-rand', { id: 'rep-50', date: dayStr, amount: 50000, entryId: 'rep-e-50' }, today)
    }
  }

  // Account balance conservation (no non-zero adjustment or unlinked repayment shifts net cash across bank+wx)
  const acctSum = accountsSummary(data, today)
  assert.equal(acctSum.totalNet, expectedTotalNet)

  // Cashflow invariant
  const cf = cashflow(data.entries.map(e => ({ ...e, key: e.id, name: e.category })))
  assert.equal(cf.net, cf.income - cf.expense)
  assert.equal(cf.expense, cf.grossExpense - cf.refunds)

})
