import test from 'node:test'
import assert from 'node:assert/strict'
import { emptyLedger } from '../src/domain/finance.ts'
import { confirmZeroDay, saveEntry } from '../src/domain/bookkeeping.ts'
import { buildAnnualReport, monthHeatmap } from '../src/domain/reports.ts'
import { recordRepayment, saveDebt } from '../src/domain/debts.ts'
import { ensureMonthlySnapshot, saveAccount } from '../src/domain/accounts.ts'

const today = '2026-11-28'

test('消费热力图与年度财务报告', () => {
  const data = emptyLedger()
  saveAccount(data, { id: 'a1', name: '储蓄卡', kind: 'debit', icon: 'assets', order: 1, openingCents: 500000, openingDate: '2026-01-01', archived: false })
  saveEntry(data, { id: 'e1', date: '2026-11-22', cents: 3000, flow: 'expense', category: '午餐', note: '' }, today)
  saveEntry(data, { id: 'e2', date: '2026-11-24', cents: 15000, flow: 'expense', category: '网购', note: '' }, today)
  saveEntry(data, { id: 'e3', date: '2026-11-26', cents: 800000, flow: 'salary', category: '工资', note: '' }, today)
  confirmZeroDay(data, '2026-11-25')

  data.wishes.push({ id: 'w1', name: '耳机', target: 100000, initial: 100000, share: 0, image: 'headphones', status: 'completed', completedDate: '2026-11-20', allocations: [] })
  saveDebt(data, { id: 'd1', name: '分期', institution: '银行', kind: 'installment', totalCents: 100000, remainingCents: 100000, monthlyCents: 50000, totalPeriods: 2, paidPeriods: 0, dueDay: 28, apr: 0, note: '', active: true, records: [] })
  recordRepayment(data, 'd1', { id: 'rep1', date: today, amount: 50000, entryId: 'r-ent-1' }, today)

  data.snapshots = [
    { id: '2026-01', date: '2026-01-31', accountsCents: 300000, holdingsCents: 0, debtsCents: 100000, netWorthCents: 200000 },
  ]
  ensureMonthlySnapshot(data, today)

  // Heatmap
  const heat = monthHeatmap(data, '2026-11', today)
  assert.equal(heat.length, 30)
  const day24 = heat.find(h => h.date === '2026-11-24')
  assert.ok(day24 && day24.level >= 2 && day24.spentCents === 15000)
  const day25 = heat.find(h => h.date === '2026-11-25')
  assert.equal(day25?.zeroDay, true)

  // Annual report
  const annual = buildAnnualReport(data, '2026', today)
  assert.equal(annual.income, 800000)
  assert.equal(annual.wishesCompleted, 1)
  assert.equal(annual.debtsRepaidCents, 50000)
  assert.ok(annual.netWorthDeltaCents !== null)
})

test('多账本档案创建、切换与本机存储数据完全隔离', async () => {
  const storage = new Map()
  globalThis.uni = {
    getStorageSync: key => storage.get(key),
    setStorageSync: (key, value) => storage.set(key, value),
    removeStorageSync: key => storage.delete(key),
  }
  const store = await import('../src/domain/store.ts')
  store.edit(d => {
    saveEntry(d, { id: 'def-1', date: today, cents: 4200, flow: 'expense', category: '咖啡', note: '默认账本' }, today)
  })
  assert.equal(store.activeProfileId.value, 'default')
  assert.ok(storage.get('morebit.ledger.v1'))

  const created = await store.createLedgerProfile('家庭专项')
  assert.notEqual(created.id, 'default')
  assert.equal(store.activeProfileId.value, created.id)
  assert.equal(store.ledger.value.entries.length, 0)

  store.edit(d => {
    saveEntry(d, { id: 'fam-1', date: today, cents: 12000, flow: 'expense', category: '房租', note: '家庭账本' }, today)
  })
  assert.equal(store.ledger.value.entries.length, 1)

  await store.switchLedgerProfile('default')
  assert.equal(store.ledger.value.entries.some(e => e.id === 'def-1'), true)
  assert.equal(store.ledger.value.entries.some(e => e.id === 'fam-1'), false)

  await store.deleteLedgerProfile(created.id)
  assert.equal(store.ledgerProfiles.value.some(p => p.id === created.id), false)
})
