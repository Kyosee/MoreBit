import test from 'node:test'
import assert from 'node:assert/strict'
import { emptyLedger } from '../src/domain/finance.ts'
import { categoryTotals, saveEntry, selectTransactions } from '../src/domain/bookkeeping.ts'
import { accountForCategory, presetAccounts } from '../src/domain/accounts.ts'
import { parseQuickSentence, suggestDefaultCategory } from '../src/domain/convenience.ts'
import { autoBookDueRecurring, dueRecurring, markRecurringBooked, saveRecurring } from '../src/domain/recurring.ts'

const today = '2026-12-05'
function ledgerWith(entries) {
  const data = emptyLedger()
  data.accounts = presetAccounts('2026-09-01')
  for (const entry of entries) saveEntry(data, { note: '', ...entry }, today)
  return data
}

test('已手动记过的房租：待办改为确认，自动入账也不会重复记', () => {
  const data = ledgerWith([{ id: 'rent-12', date: '2026-12-01', cents: 350000, flow: 'expense', category: '房租', note: '' }])
  saveRecurring(data, { id: 'r1', name: '房租', flow: 'fixed', category: '房租', cents: 210000, dayOfMonth: 1, note: '月付房租', enabled: true, interval: 'monthly', autoBook: true })
  saveRecurring(data, { id: 'r2', name: '宽带与话费', flow: 'fixed', category: '宽带话费', cents: 9900, dayOfMonth: 1, note: '', enabled: true, interval: 'monthly', autoBook: false })
  const due = dueRecurring(data, today)
  assert.equal(due.items.find(item => item.id === 'r1').recorded.id, 'rent-12')
  assert.equal(due.items.find(item => item.id === 'r2').recorded, undefined)
  assert.deepEqual(autoBookDueRecurring(data, today, () => 'auto-1'), [])
  assert.equal(data.entries.filter(entry => entry.category === '房租').length, 1)
  assert.equal(data.recurring.find(item => item.id === 'r1').lastBookedMonth, '2026-12')
  markRecurringBooked(data, 'r2', today)
  assert.equal(dueRecurring(data, today).items.length, 0)
})

test('收入默认分类把工资类型算进去；账户跟着分类最近一次用过的账户', () => {
  const data = ledgerWith([
    { id: 's1', date: '2026-10-10', cents: 1500000, flow: 'salary', category: '工资', accountId: 'acct-debit' },
    { id: 's2', date: '2026-11-10', cents: 1500000, flow: 'salary', category: '工资', accountId: 'acct-debit' },
    { id: 'p1', date: '2026-11-20', cents: 30000, flow: 'income', category: '兼职', accountId: 'acct-wx' },
    { id: 'l1', date: '2026-12-01', cents: 3000, flow: 'expense', category: '午餐', accountId: 'acct-wx' },
    { id: 'c1', date: '2026-12-02', cents: 1800, flow: 'expense', category: '咖啡', accountId: 'acct-ali' },
  ])
  assert.equal(suggestDefaultCategory(data, 'income'), '工资')
  assert.equal(accountForCategory(data, '午餐', 'expense'), 'acct-wx')
  assert.equal(accountForCategory(data, '咖啡', 'expense'), 'acct-ali')
  assert.equal(accountForCategory(data, '打车', 'expense'), undefined)
  data.accounts.find(item => item.id === 'acct-ali').archived = true
  assert.equal(accountForCategory(data, '咖啡', 'expense'), undefined)
})

test('一句话记账：“微信”找到微信零钱，备注沿用历史上最常用的分类', () => {
  const data = ledgerWith([
    { id: 'n1', date: '2026-11-20', cents: 2100, flow: 'expense', category: '咖啡', note: '拿铁' },
    { id: 'n2', date: '2026-11-27', cents: 2100, flow: 'expense', category: '咖啡', note: '拿铁' },
  ])
  const taxi = parseQuickSentence('昨天打车32.5微信', data, today)
  assert.deepEqual([taxi.category, taxi.accountId, taxi.note, taxi.date], ['打车', 'acct-wx', '打车', '2026-12-04'])
  assert.equal(parseQuickSentence('午饭 30 银行卡', data, today).accountId, 'acct-debit')
  assert.equal(parseQuickSentence('星巴克 拿铁 32', data, today).category, '咖啡')
})

test('关联原支出的退款冲减该分类；搜索可以跨月份并限定最近天数', () => {
  const data = ledgerWith([
    { id: 'coat', date: '2026-11-28', cents: 15900, flow: 'expense', category: '网购', note: '冬季外套' },
    { id: 'tea', date: '2026-12-01', cents: 1500, flow: 'expense', category: '奶茶', note: '' },
    { id: 'back', date: '2026-12-03', cents: 15900, flow: 'refund', category: '网购', note: '退款：冬季外套', refundOf: 'coat' },
    { id: 'loose', date: '2026-12-03', cents: 500, flow: 'refund', category: '退款', note: '' },
  ])
  const all = selectTransactions(data, '', { through: today })
  assert.equal(all.length, 4)
  assert.deepEqual(categoryTotals(all, 'expense').map(item => [item.name, item.cents]), [['奶茶', 1500], ['网购', 0]])
  assert.equal(selectTransactions(data, '', { query: '外套', through: today }).length, 2)
  assert.equal(selectTransactions(data, '', { query: '外套', through: today, since: '2026-12-01' }).length, 1)
  assert.equal(selectTransactions(data, '2026-12', { query: '外套', through: today }).length, 1)
})
