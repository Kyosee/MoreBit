import test from 'node:test'
import assert from 'node:assert/strict'
import { budget, emptyLedger, saved } from '../src/domain/finance.ts'
import { achieveWish } from '../src/domain/wishes.ts'
import { recordHoldingNav } from '../src/domain/holdings.ts'
import { accountBalance, creditCardStatement, defaultCreditAccount, reconcileAccount } from '../src/domain/accounts.ts'
import { confirmZeroDay, evaluateAmountExpression, saveEntry, selectTransactions, spentOn } from '../src/domain/bookkeeping.ts'
import { debtDueDate, debtSummary, deleteDebt, deleteRepayment, recordRepayment, saveDebt } from '../src/domain/debts.ts'
import { bookRecurring, dueRecurring, saveRecurring, toggleRecurring } from '../src/domain/recurring.ts'
import { exportLedgerJson, exportTransactionsCsv, importBillRows, parseBillCsv, parseLedgerBackup } from '../src/domain/backup.ts'
import { emptyDav, mergeDav, parseDav } from '../src/domain/webdav.ts'
import { applyRow, flatten } from '../src/domain/ledger-sync.ts'

const today = '2026-11-28'
let counter = 0
const newId = () => 'id' + ++counter

test('算式只接受数字与加减，结果按分计算', () => {
  assert.equal(evaluateAmountExpression('28+15.5'), 4350)
  assert.equal(evaluateAmountExpression('100-15.25'), 8475)
  assert.equal(evaluateAmountExpression(' 1,000 + 2 '), 100200)
  for (const bad of ['', '-5', '5-', '1++2', '1.234', '2*3', 'alert(1)', '1+a', '5-5', '0']) assert.equal(evaluateAmountExpression(bad), null, bad)
})

test('周期账单：月末夹紧、每月只入账一次、停用后不再提醒', () => {
  const data = emptyLedger()
  saveRecurring(data, { id: 'rent', name: '房租', flow: 'fixed', cents: 300000, category: '房租', dayOfMonth: 31, note: '', enabled: true })
  assert.deepEqual(dueRecurring(data, '2026-02-27').items, [])
  assert.equal(dueRecurring(data, '2026-02-28').items.length, 1)
  assert.equal(dueRecurring(data, '2026-11-29').items.length, 0)
  assert.equal(dueRecurring(data, '2026-11-30').items.length, 1)
  data.recurring[0].dayOfMonth = 5
  const entry = bookRecurring(data, 'rent', today, 'rent-1')
  assert.deepEqual([entry.date, entry.cents, entry.flow], ['2026-11-05', 300000, 'fixed'])
  assert.throws(() => bookRecurring(data, 'rent', today, 'rent-2'), /已入账/)
  assert.equal(data.entries.length, 1)
  assert.equal(dueRecurring(data, today).items.length, 0)
  assert.equal(dueRecurring(data, '2026-12-05').items.length, 1)
  toggleRecurring(data, 'rent')
  assert.equal(dueRecurring(data, '2026-12-05').items.length, 0)
  assert.throws(() => saveRecurring(data, { ...data.recurring[0], dayOfMonth: 32 }), /扣款日/)
})

test('发薪日已到且未入账时提醒工资', () => {
  const data = emptyLedger()
  data.plans = [{ id: '2026-11', opening: 0, fixed: 0, reserve: 0, salary: 800000, payday: 15, saving: 0 }]
  assert.equal(dueRecurring(data, '2026-11-14').salary, null)
  assert.equal(dueRecurring(data, '2026-11-15').salary.cents, 800000)
  data.entries.push({ id: 'w', date: '2026-11-15', cents: 800000, flow: 'salary', category: '工资', note: '' })
  assert.equal(dueRecurring(data, '2026-11-16').salary, null)
})

test('备份往返保持一致，篡改或缺失数据被拒绝', () => {
  const data = emptyLedger()
  data.entries.push({ id: 'a', date: today, cents: 2800, flow: 'expense', category: '午餐', note: '面' })
  const restored = parseLedgerBackup(exportLedgerJson(data))
  assert.deepEqual(restored.entries, data.entries)
  assert.deepEqual(restored.preferences, data.preferences)
  const text = JSON.parse(exportLedgerJson(data))
  text.ledger.entries[0].cents = -5
  assert.throws(() => parseLedgerBackup(JSON.stringify(text)), /无效记录/)
  text.ledger.entries[0].cents = 100; text.ledger.entries.push(text.ledger.entries[0])
  assert.throws(() => parseLedgerBackup(JSON.stringify(text)), /重复/)
  assert.throws(() => parseLedgerBackup('{bad'), /JSON/)
  assert.throws(() => parseLedgerBackup(JSON.stringify({ format: 'other' })), /备份文件/)
  const missing = JSON.parse(exportLedgerJson(data)); delete missing.ledger.entries
  assert.throws(() => parseLedgerBackup(JSON.stringify(missing)))
})

test('CSV 导出带 BOM、转义引号逗号并防公式注入', () => {
  const data = emptyLedger()
  data.entries.push({ id: 'a', date: today, cents: 1250, flow: 'expense', category: '午餐', note: '和"朋友",吃饭' }, { id: 'b', date: today, cents: 100, flow: 'expense', category: '其他', note: '=SUM(A1)' })
  const csv = exportTransactionsCsv(data, '2026-11')
  assert.ok(csv.startsWith('\uFEFF日期,类型,分类,金额(元),备注'))
  assert.ok(csv.includes('"和""朋友"",吃饭"'))
  assert.ok(csv.includes("'=SUM(A1)"))
  assert.ok(csv.includes('12.50'))
})

const wechat = [
  '微信支付账单明细', '微信昵称：[测试]', '----------------------微信支付账单明细列表--------------------',
  '交易时间,交易类型,交易对方,商品,收/支,金额(元),支付方式,当前状态,交易单号,商户单号,备注',
  '2026-11-20 12:03:11,商户消费,美团外卖,"麻辣烫外卖",支出,¥38.50,零钱,支付成功,1,2,/',
  '2026-11-21 09:00:00,转账,小王,转账备注,收入,¥200.00,零钱,已收钱,3,4,/',
  '2026-11-22 10:00:00,商户消费,某店,退款商品,支出,¥10.00,零钱,已全额退款,5,6,/',
  '2026-11-23 10:00:00,零钱提现,银行,提现,/,¥50.00,零钱,提现已到账,7,8,/',
  '2027-01-01 10:00:00,商户消费,未来店,未来,支出,¥5.00,零钱,支付成功,9,10,/',
].join('\r\n')
const alipay = [
  '支付宝交易记录明细查询', '账号:test',
  '交易号,商家订单号,交易创建时间,付款时间,最近修改时间,交易来源地,类型,交易对方,商品名称,金额（元）,收/支,交易状态,服务费（元）,成功退款（元）,备注,资金状态',
  '1\t,2\t,2026-11-24 08:00:00,2026-11-24 08:00:05,2026-11-24 08:00:05,其他,即时到账交易,滴滴出行,滴滴快车,23.40,支出,交易成功,0.00,0.00,,已支出',
  '3\t,4\t,2026-11-25 08:00:00,2026-11-25 08:00:05,2026-11-25 08:00:05,其他,即时到账交易,某商家,订单,9.90,支出,交易关闭,0.00,0.00,,',
].join('\n')

test('识别微信与支付宝账单，跳过退款/未来/不计收支，并按名称归类', () => {
  const wx = parseBillCsv(wechat, today)
  assert.equal(wx.source, 'wechat')
  assert.deepEqual(wx.rows.map(row => [row.date, row.cents, row.flow, row.category]), [['2026-11-20', 3850, 'expense', '外卖'], ['2026-11-21', 20000, 'income', '其他收入']])
  assert.equal(wx.skipped, 3)
  const ali = parseBillCsv(alipay, today)
  assert.equal(ali.source, 'alipay')
  assert.deepEqual(ali.rows.map(row => [row.date, row.cents, row.category]), [['2026-11-24', 2340, '打车']])
  assert.equal(ali.skipped, 1)
  assert.throws(() => parseBillCsv('a,b\n1,2', today), /无法识别/)
})

test('重复导入同一账单不会重复记账，也不会误删同日同额的两笔真实消费', () => {
  const data = emptyLedger()
  const rows = parseBillCsv(wechat, today).rows
  assert.deepEqual(importBillRows(data, rows, today, newId), { added: 2, duplicates: 0, invalid: 0 })
  assert.deepEqual(importBillRows(data, rows, today, newId), { added: 0, duplicates: 2, invalid: 0 })
  const twin = [rows[0], rows[0]]
  assert.deepEqual(importBillRows(data, twin, today, newId), { added: 1, duplicates: 1, invalid: 0 })
  assert.equal(selectTransactions(data, '2026-11').length, 3)
  const own = parseBillCsv(exportTransactionsCsv(data, '2026-11'), today)
  assert.equal(own.source, 'generic')
  assert.equal(own.rows.length, 3)
})

test('周期账单经同步协议完整往返', () => {
  const data = emptyLedger()
  data.recurring = [{ id: 'rent', name: '房租', flow: 'fixed', cents: 300000, category: '房租', dayOfMonth: 1, note: '', enabled: true }]
  const changes = [...flatten(data)].map(([key, value], index) => ({ key, value, base: 0, opId: 'op' + index }))
  const merged = mergeDav(emptyDav(), changes)
  const target = emptyLedger()
  for (const row of parseDav(JSON.stringify(merged.document)).records) applyRow(target, row)
  assert.deepEqual(target.recurring, data.recurring)
})

test('零支出确认只记一次，已有支出时拒绝，补录支出时自动撤销', () => {
  const data = emptyLedger()
  confirmZeroDay(data, today)
  confirmZeroDay(data, today)
  assert.deepEqual(data.zeroDays, [today])
  assert.equal(spentOn(data, today), false, '没有支出时账本页提供零支出确认')
  saveEntry(data, { id: 'lunch', date: today, cents: 2800, flow: 'expense', category: '午餐', note: '' }, today)
  assert.deepEqual(data.zeroDays, [])
  assert.equal(spentOn(data, today), true, '已有支出时账本页隐藏零支出提示')
  assert.throws(() => confirmZeroDay(data, today), /已有支出/)
  assert.throws(() => confirmZeroDay(emptyLedger(), '2026-02-30'), /日期/)
})

test('还款计划创建与校验：支持信用卡与贷款分期，拦截越界还款日与待还超额', () => {
  const data = emptyLedger()
  saveDebt(data, {
    id: 'cmb-credit',
    name: ' 招行信用卡 ',
    institution: ' 招商银行 ',
    kind: 'credit',
    totalCents: 450000,
    remainingCents: 450000,
    monthlyCents: 450000,
    totalPeriods: 0,
    paidPeriods: 0,
    dueDay: 25,
    apr: 0,
    note: ' 账单日 7 日 ',
    active: true,
    records: [],
  })
  saveDebt(data, {
    id: 'car-loan',
    name: '新能源车贷',
    institution: '建设银行',
    kind: 'loan',
    totalCents: 1200000,
    remainingCents: 800000,
    monthlyCents: 200000,
    totalPeriods: 6,
    paidPeriods: 2,
    dueDay: 15,
    apr: 3.45,
    note: '',
    active: true,
    records: [],
  })
  assert.equal(data.debts.length, 2)
  assert.equal(data.debts[0].name, '招行信用卡')
  assert.equal(data.debts[0].institution, '招商银行')
  assert.equal(data.debts[1].kind, 'loan')

  const base = data.debts[1]
  assert.throws(() => saveDebt(data, { ...base, id: 'bad-day-0', dueDay: 0 }), /还款日/)
  assert.throws(() => saveDebt(data, { ...base, id: 'bad-day-32', dueDay: 32 }), /还款日/)
  assert.throws(() => saveDebt(data, { ...base, id: 'bad-rem', remainingCents: 1200001 }), /剩余待还/)
  assert.throws(() => saveDebt(data, { ...base, id: 'bad-period', paidPeriods: 7 }), /期数/)
  assert.throws(() => saveDebt(data, { ...base, id: 'bad-apr', apr: 120 }), /年化利率/)
  assert.throws(() => saveDebt(data, { ...base, id: 'bad-name', name: '   ' }), /还款名称/)
})

test('分期还款联动预算流水、结清状态及撤销回滚', () => {
  const data = emptyLedger()
  data.plans.push({ id: '2026-11', opening: 1000000, fixed: 100000, reserve: 0, salary: 0, payday: 10, saving: 0 })
  saveDebt(data, {
    id: 'phone-inst',
    name: '手机免息分期',
    institution: '花呗分期',
    kind: 'installment',
    totalCents: 600000,
    remainingCents: 400000,
    monthlyCents: 200000,
    totalPeriods: 3,
    paidPeriods: 1,
    dueDay: 20,
    apr: 0,
    note: '',
    active: true,
    records: [],
  })
  // Unpaid non-credit installment (200000) is auto-reserved in budget before payment and stays consistent once paid.
  assert.equal(budget(data, today).cash, 800000)

  const first = recordRepayment(data, 'phone-inst', {
    id: 'rep-2',
    date: '2026-11-20',
    amount: 200000,
    note: '第二期',
    bookEntry: true,
  }, today)
  assert.equal(first.settled, false)
  assert.equal(first.record.period, 2)
  assert.equal(first.record.entryId, 'repay-rep-2')
  assert.equal(data.entries.length, 1)
  assert.deepEqual(
    [data.entries[0].flow, data.entries[0].category, data.entries[0].cents, data.entries[0].note],
    ['fixed', '还款', 200000, '手机免息分期']
  )
  assert.equal(budget(data, today).fixedPaid, 200000)
  assert.equal(budget(data, today).cash, 800000)
  assert.equal(data.debts[0].remainingCents, 200000)
  assert.equal(data.debts[0].paidPeriods, 2)
  assert.equal(data.debts[0].active, true)

  const finalPay = recordRepayment(data, 'phone-inst', {
    id: 'rep-3',
    date: today,
    amount: 200000,
    note: '最后一期结清',
    bookEntry: true,
  }, today)
  assert.equal(finalPay.settled, true)
  assert.equal(data.debts[0].remainingCents, 0)
  assert.equal(data.debts[0].paidPeriods, 3)
  assert.equal(data.debts[0].active, false)
  assert.equal(budget(data, today).cash, 600000)
  assert.throws(() => recordRepayment(data, 'phone-inst', { id: 'rep-4', date: today, amount: 100 }, today), /结清/)

  deleteRepayment(data, 'phone-inst', 'rep-3')
  assert.equal(data.debts[0].remainingCents, 200000)
  assert.equal(data.debts[0].paidPeriods, 2)
  assert.equal(data.debts[0].active, true)
  assert.equal(data.entries.length, 1)
  assert.equal(budget(data, today).cash, 800000)

  deleteDebt(data, 'phone-inst')
  assert.equal(data.debts.length, 0)
  assert.equal(data.entries.length, 0)
})

test('撤销较早的还款只减少对应一期，保留期初进度和后续还款', () => {
  const data = emptyLedger()
  saveDebt(data, {
    id: 'loan', name: '分期', institution: '银行', kind: 'installment',
    totalCents: 60000, remainingCents: 50000, monthlyCents: 10000,
    totalPeriods: 6, paidPeriods: 1, dueDay: 1, apr: 0, note: '', active: true, records: [],
  })
  const debt = data.debts[0]
  for (const id of ['r2', 'r3', 'r4']) recordRepayment(data, debt.id, { id, date: today, amount: 10000 }, today)
  deleteRepayment(data, debt.id, 'r2')
  assert.equal(debt.paidPeriods, 3)
  assert.equal(debt.remainingCents, 30000)
  assert.deepEqual(debt.records.map(r => [r.id, r.period]), [['r3', 2], ['r4', 3]])
  assert.deepEqual(data.entries.map(e => e.id), ['repay-r3', 'repay-r4'])
  recordRepayment(data, debt.id, { id: 'payoff', date: today, amount: 30000 }, today)
  assert.equal(debt.paidPeriods, 6)
  deleteRepayment(data, debt.id, 'r3')
  assert.equal(debt.active, true)
  assert.equal(debt.paidPeriods, 3)
  deleteRepayment(data, debt.id, 'payoff')
  assert.equal(debt.paidPeriods, 2)
  assert.equal(debt.remainingCents, 40000)
})

test('补录或更正旧净值保留当前估值和最新变动，兼容无历史的持仓', () => {
  const holding = { units: 1000, priceDate: '2026-11-20', price: 2.3, previous: 2.2 }
  recordHoldingNav(holding, 2.0, '2026-11-01')
  recordHoldingNav(holding, 2.1, '2026-11-01')
  assert.deepEqual([holding.priceDate, holding.price, holding.previous], ['2026-11-20', 2.3, 2.2])
  assert.deepEqual(holding.priceHistory, [
    { date: '2026-11-01', price: 2.1 }, { date: '2026-11-20', price: 2.3 },
  ])
  recordHoldingNav(holding, 2.4, '2026-11-21')
  assert.deepEqual([holding.priceDate, holding.price, holding.previous], ['2026-11-21', 2.4, 2.3])
})

test('期初余额从期初日生效，开户前的账单与核对不会产生欠款', () => {
  const data = emptyLedger()
  const card = { ...defaultCreditAccount('2026-11-21'), openingCents: -80000, billDay: 20 }
  data.accounts = [card]
  assert.equal(accountBalance(data, card, '2026-11-20'), 0)
  assert.equal(accountBalance(data, card, '2026-11-21'), -80000)
  const statement = creditCardStatement(data, card, '2026-11-22')
  assert.equal(statement.billDate, '2026-11-20')
  assert.equal(statement.statementRemaining, 0)
  assert.equal(statement.currentDebt, 80000)
  assert.equal(creditCardStatement(data, card, '2026-12-20').statementRemaining, 80000)
  assert.throws(() => reconcileAccount(data, card.id, -90000, '2026-11-20', 'adjust'), /期初/)
  assert.equal(data.entries.length, 0)
  assert.equal(card.lastReconciledDate, undefined)
})

test('回看心愿存款按实际日期计入，补记购买不会提前释放之后存入的钱', () => {
  const data = emptyLedger()
  const wish = {
    id: 'bike', name: '自行车', target: 30000, initial: 10000, share: 30, image: 'travel',
    allocations: [{ id: 'deposit', cents: 15000, date: '2026-11-05' }, { id: 'withdraw', cents: -1000, date: '2026-11-15' }],
  }
  data.wishes.push(wish)
  assert.equal(saved(wish, data, '2026-10-31'), 10000)
  assert.equal(saved(wish, data, '2026-11-05'), 25000)
  const options = { date: '2026-10-31', actualCostCents: 24000, entryId: 'buy', releaseAllocId: 'release' }
  const before = structuredClone(data)
  assert.throws(() => achieveWish(data, wish.id, options, today), /存取/)
  assert.deepEqual(data, before)
  achieveWish(data, wish.id, { ...options, date: '2026-11-15' }, today)
  assert.equal(wish.completedSavedCents, 24000)
  assert.equal(saved(wish, data, '2026-10-31'), 10000)
  assert.equal(saved(wish, data, '2026-11-15'), 24000)
  assert.equal(wish.allocations.at(-1).cents, -24000)
  assert.equal(data.entries.length, 1)
})

test('debtSummary 汇总待还、逾期、本月应还与净资产参考', () => {
  assert.equal(debtDueDate('2026-02', 31), '2026-02-28')
  assert.equal(debtDueDate('2026-11', 31), '2026-11-30')

  const data = emptyLedger()
  data.holdings.push({
    id: 'saving-1',
    type: 'demand',
    name: '招行朝朝宝',
    institution: '招商银行',
    principal: 1000000,
    start: '2026-01-01',
    end: '',
    rate: 1.8,
    basis: 0,
    certificate: '银行卡 / 电子账户',
    renew: 0,
    reminder: null,
    include: false,
    method: 'reference',
    face: 0,
    units: 0,
    price: 0,
    previous: null,
    priceDate: '2026-01-01',
    receipts: [],
  })
  saveDebt(data, {
    id: 'd-overdue',
    name: '信用卡账单',
    institution: '招商银行',
    kind: 'credit',
    totalCents: 300000,
    remainingCents: 300000,
    monthlyCents: 100000,
    totalPeriods: 3,
    paidPeriods: 0,
    dueDay: 20,
    apr: 0,
    note: '',
    active: true,
    records: [],
  })
  saveDebt(data, {
    id: 'd-soon',
    name: '亲友周转',
    institution: '老张',
    kind: 'personal',
    totalCents: 500000,
    remainingCents: 250000,
    monthlyCents: 150000,
    totalPeriods: 0,
    paidPeriods: 0,
    dueDay: 30,
    apr: 0,
    note: '',
    active: true,
    records: [],
  })

  const before = debtSummary(data, today)
  assert.equal(before.assets, 1000000)
  assert.equal(before.totalRemaining, 550000)
  assert.equal(before.netWorth, 450000)
  assert.equal(before.activeCount, 2)
  assert.equal(before.monthDue, 250000)
  assert.equal(before.monthPaid, 0)
  assert.deepEqual(before.dueList.map(row => [row.debt.id, row.due, row.daysLeft, row.remaining]), [
    ['d-overdue', '2026-11-20', -8, 100000],
    ['d-soon', '2026-11-30', 2, 150000],
  ])
  assert.equal(before.overdue.length, 1)
  assert.equal(before.overdue[0].debt.id, 'd-overdue')

  recordRepayment(data, 'd-overdue', { id: 'pay-nov', date: today, amount: 100000, bookEntry: false }, today)
  const after = debtSummary(data, today)
  assert.equal(after.totalRemaining, 450000)
  assert.equal(after.netWorth, 550000)
  assert.equal(after.monthPaid, 100000)
  assert.equal(after.monthDue, 250000)
  assert.equal(after.overdue.length, 0)
  assert.deepEqual(after.dueList.map(row => row.debt.id), ['d-soon'])
})

test('debts/* 经 WebDAV 同步协议与 JSON 备份完整往返', () => {
  const data = emptyLedger()
  saveDebt(data, {
    id: 'mortgage-1',
    name: '首套房贷',
    institution: '工商银行',
    kind: 'loan',
    totalCents: 50000000,
    remainingCents: 49500000,
    monthlyCents: 500000,
    totalPeriods: 100,
    paidPeriods: 1,
    dueDay: 10,
    apr: 3.2,
    note: '等额本金',
    active: true,
    records: [],
  })
  recordRepayment(data, 'mortgage-1', {
    id: 'mrep-1',
    date: '2026-11-10',
    amount: 500000,
    note: '11月扣款',
    bookEntry: true,
  }, today)

  const backupJson = exportLedgerJson(data)
  const restored = parseLedgerBackup(backupJson)
  assert.deepEqual(restored.debts, data.debts)
  assert.equal(restored.entries.length, 1)

  const tamperedBackup = JSON.parse(backupJson)
  tamperedBackup.ledger.debts[0].remainingCents = tamperedBackup.ledger.debts[0].totalCents + 100
  assert.throws(() => parseLedgerBackup(JSON.stringify(tamperedBackup)), /无效记录/)

  const changes = [...flatten(data)].map(([key, value], idx) => ({ key, value, base: 0, opId: 'dop-' + idx }))
  assert.ok(changes.some(change => change.key === 'debts/mortgage-1'))
  const merged = mergeDav(emptyDav(), changes)

  const badChange = { key: 'debts/bad-debt', value: { ...data.debts[0], id: 'bad-debt', dueDay: 99 }, base: 0, opId: 'bad-op' }
  assert.throws(() => mergeDav(merged.document, [badChange]), /无法同步/)

  const tamperedRemote = JSON.parse(JSON.stringify(merged.document))
  tamperedRemote.records.find(row => row.key === 'debts/mortgage-1').value.dueDay = 99
  assert.throws(() => parseDav(JSON.stringify(tamperedRemote)), /无效记录/)

  const parsed = parseDav(JSON.stringify(merged.document))
  const synced = emptyLedger()
  for (const row of parsed.records) applyRow(synced, row)
  assert.deepEqual(synced.debts, data.debts)
  assert.equal(synced.debts[0].records[0].entryId, 'repay-mrep-1')

  applyRow(synced, { key: 'debts/mortgage-1', value: null, version: 99, opId: 'del-op', updatedAt: today })
  assert.deepEqual(synced.debts, [])
})
