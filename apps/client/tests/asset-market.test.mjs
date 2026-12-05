import test from 'node:test'
import assert from 'node:assert/strict'
import { budget, emptyLedger, valuation } from '../src/domain/finance.ts'
import { saveReceipt } from '../src/domain/bookkeeping.ts'
import { accountBalance } from '../src/domain/accounts.ts'
import { ASSET_PRESETS, createHoldingWithFunding, updateHolding, settleMaturedHolding, rememberedAssetRate } from '../src/domain/holdings.ts'
import { exportLedgerJson, parseLedgerBackup } from '../src/domain/backup.ts'
import { validateChange } from '../../shared/ledger-validation.ts'
import { marketCode, marketUrl, parseFundQuote, parseStockQuote, applyMarketQuote, sameQuoteTarget, collectMarketQuotes, fetchMarketQuote } from '../src/domain/market.ts'

const today = '2026-12-03'
const asset = (extra = {}) => ({ id: 'h1', type: 'wealth', name: '现金理财', institution: '银行', principal: 1000000, rate: 0, rateUnknown: true, start: '2026-12-01', end: '', basis: 0, certificate: '银行卡 / 电子账户', renew: 0, reminder: null, include: false, method: 'reference', face: 0, units: 0, price: 0, previous: null, priceDate: today, receipts: [], cashManagement: true, ...extra })
const binding = { kind: 'money', code: '000693', name: '建信现金添利货币A', auto: true }
const info = (code = '000693', type = '货币型-普通货币') => ({ Success: true, Datas: { FCODE: code, FTYPE: type } })
const payload = (extra = {}) => ({ Success: true, Datas: [{ FCODE: '000693', SHORTNAME: '建信现金添利货币A', PDATE: '2026-12-02', NAV: '0.2551', ACCNAV: '0.9420', ...extra }] })
const stock = () => {
  const row = []
  row[1] = '招商银行'; row[2] = '600036'; row[3] = '41.99'; row[30] = '20261202161453'
  return { code: 0, data: { sh600036: { qt: { sh600036: row } } } }
}
const account = () => ({ id: 'bank', name: '储蓄卡', kind: 'debit', icon: 'assets', order: 0, openingCents: 2000000, openingDate: '2026-11-01', archived: false })

test('历史利率仅来自同类同存期存款，不将理财收益率或其他期限混用', () => {
  const data = emptyLedger()
  data.holdings = [
    asset({ id: 'term-12', type: 'term', start: '2025-12-01', end: '2026-12-01', rate: 1.5, rateUnknown: false, cashManagement: false }),
    asset({ id: 'term-36', type: 'term', start: '2025-12-01', end: '2028-12-01', rate: 2, rateUnknown: false, cashManagement: false }),
    asset({ id: 'demand', type: 'demand', rate: 0.1, rateUnknown: false, cashManagement: false }),
    asset({ id: 'wealth', rate: 3, rateUnknown: false }),
  ]
  assert.equal(rememberedAssetRate(data, '银行', 12, 'term'), 1.5)
  assert.equal(rememberedAssetRate(data, '银行', 36, 'term'), 2)
  assert.equal(rememberedAssetRate(data, '银行', 11, 'term'), null)
  assert.equal(rememberedAssetRate(data, '银行', null, 'term'), null)
  assert.equal(rememberedAssetRate(data, '银行', null, 'demand'), 0.1)
  assert.equal(rememberedAssetRate(data, '银行', null, 'wealth'), null)
  assert.equal(rememberedAssetRate(data, '其他银行', 12, 'term'), null)
})

test('常见现金模板不伪装成存款，不预填过期利率；平台入口不绑定单一基金', () => {
  for (const preset of ASSET_PRESETS) assert.equal(preset.defaultRate, 0)
  for (const id of ['zhaozhaobao', 'cc-cash', 'mmf', 'lingqiantong']) {
    const preset = ASSET_PRESETS.find(p => p.id === id)
    assert.equal(preset.type, 'wealth'); assert.equal(preset.method, 'reference'); assert.equal(preset.termMonths, null)
    assert.equal(preset.paymentEvery, -1)
    if (id !== 'cc-cash') assert.equal(preset.fundCode, undefined)
  }
})

test('基金净值和货币基金万份收益分别解析，不能将万份收益当净值', () => {
  const quote = parseFundQuote('000693', info(), payload(), today)
  assert.equal(quote.kind, 'money'); assert.equal(quote.rate, .942); assert.equal(quote.incomePer10k, .2551); assert.equal(quote.price, undefined)
  const fund = parseFundQuote('110022', info('110022', '股票型'), payload({ FCODE: '110022', SHORTNAME: '基金A', NAV: '2.978', ACCNAV: '5.3' }), today)
  assert.equal(fund.kind, 'fund'); assert.equal(fund.price, 2.978); assert.equal(fund.rate, undefined)
})

test('行情缺失、异常、未来日期或错代码都拒绝，不将空值转成零', () => {
  for (const extra of [{ NAV: null }, { NAV: '' }, { NAV: '--' }, { ACCNAV: 'NaN' }, { ACCNAV: '101' }, { PDATE: '2026-02-30' }, { PDATE: '2026-12-04' }, { FCODE: '000694' }]) {
    assert.throws(() => parseFundQuote('000693', info(), payload(extra), today))
  }
  assert.throws(() => parseFundQuote('000693', info('000694'), payload(), today))
  assert.throws(() => parseFundQuote('000693', info(), { Success: false, Datas: null }, today))
  assert.throws(() => parseFundQuote('110022', info('110022', '股票型'), payload({ FCODE: '110022', NAV: '0' }), today))
})

test('货币基金提前公布周末收益时，取今天及以前最近一天的收益，不报日期异常', async () => {
  const saturday = '2026-12-05', calls = []
  const history = { Success: true, Datas: [
    { FSRQ: '2026-12-06', DWJZ: '0.2511', LJJZ: '0.9310' },
    { FSRQ: '2026-12-05', DWJZ: '0.2511', LJJZ: '0.9340' },
    { FSRQ: '2026-12-04', DWJZ: '0.2536', LJJZ: '0.9370' },
  ] }
  const ahead = payload({ PDATE: '2026-12-06', NAV: '0.2511', ACCNAV: '0.9310' })
  const quote = await fetchMarketQuote('money', '000693', saturday, async resource => {
    calls.push(resource)
    return resource === 'fund-info' ? info() : resource === 'fund' ? ahead : history
  })
  assert.deepEqual(quote, { kind: 'money', code: '000693', name: '建信现金添利货币A', date: saturday, rate: .934, incomePer10k: .2511 })
  assert.deepEqual(calls.sort(), ['fund', 'fund-history', 'fund-info'])
  assert.throws(() => parseFundQuote('000693', info(), ahead, saturday, { Success: true, Datas: [history.Datas[0]] }), /行情日期异常/)
  assert.throws(() => parseFundQuote('000693', info(), ahead, saturday, { Success: false, Datas: null }))
  assert.throws(() => parseFundQuote('000693', info(), ahead, saturday, { Success: true, Datas: [{ ...history.Datas[1], LJJZ: '--' }] }))
  calls.length = 0
  await fetchMarketQuote('money', '000693', today, async resource => { calls.push(resource); return resource === 'fund-info' ? info() : payload() })
  assert.equal(calls.includes('fund-history'), false, '当天收益已公布时不多发请求')
  const url = marketUrl('fund-history', '000693')
  assert.ok(url.startsWith('https://fundmobapi.eastmoney.com/FundMNewApi/FundMNHisNetList?') && url.includes('FCODE=000693&'))
  assert.throws(() => marketUrl('fund-history', '000693&x=1'))
})

test('本机在东八区以西时股价日期可早到一天，按本机今天记录；更远的未来日期仍拒绝', () => {
  const quote = parseStockQuote('sh600036', stock(), '2026-12-01')
  assert.equal(quote.date, '2026-12-01')
  assert.throws(() => parseStockQuote('sh600036', stock(), '2026-11-30'), /行情日期异常/)
  const holding = asset({ type: 'stock', method: 'nav', cashManagement: false, rateUnknown: false, units: 100, price: 40, start: '2026-11-30', priceDate: '2026-11-30', quote: { kind: 'stock', code: 'sh600036', name: '招商银行', auto: true } })
  assert.equal(applyMarketQuote(holding, quote), true)
  assert.equal(holding.priceDate, '2026-12-01'); assert.equal(holding.price, 41.99)
})

test('沪深代码标准化且请求不能拼入任意网址；股票读未复权报价和公布日期', () => {
  assert.equal(marketCode('stock', '600036'), 'sh600036')
  assert.equal(marketCode('stock', '000001'), 'sz000001')
  assert.equal(marketCode('stock', 'SZ000001'), 'sz000001')
  for (const code of ['../secrets', '000693&x=y', 'https://example.com', '700']) assert.throws(() => marketUrl('fund', code))
  assert.deepEqual(parseStockQuote('sh600036', stock(), today), { kind: 'stock', code: 'sh600036', name: '招商银行', date: '2026-12-02', price: 41.99 })
  assert.throws(() => parseStockQuote('sz000001', stock(), today))
})

test('货币收益更新只改参考值：不改本金、份额、收入，不覆盖较新行情', () => {
  const holding = asset({ quote: { ...binding } }), before = structuredClone(holding)
  const quote = parseFundQuote('000693', info(), payload(), today)
  assert.equal(applyMarketQuote(holding, quote), true)
  assert.equal(holding.principal, before.principal); assert.deepEqual(holding.receipts, []); assert.equal(holding.units, 0)
  assert.equal(valuation(holding, today).daily, 26)
  assert.equal(valuation(holding, today).cash, 0)
  const after = structuredClone(holding)
  assert.equal(applyMarketQuote(holding, { ...quote, date: '2026-11-30', rate: 99 }), false)
  assert.deepEqual(holding, after)
  assert.equal(applyMarketQuote(holding, { ...quote, kind: 'fund', price: .2 }), false)
  const newCash = asset({ start: today, quote: { ...binding } })
  assert.equal(applyMarketQuote(newCash, quote), true, '新记余额可用最近公布的参考收益')
})

test('净值历史递增更新且拒绝过时数据、结清持仓、过大市值', () => {
  const holding = asset({ type: 'stock', method: 'nav', cashManagement: false, rateUnknown: false, units: 100, price: 40, priceDate: '2026-12-01', quote: { kind: 'stock', code: 'sh600036', name: '招商银行', auto: true } })
  const quote = parseStockQuote('sh600036', stock(), today)
  assert.equal(applyMarketQuote(holding, quote), true); assert.equal(holding.previous, 40)
  assert.deepEqual(holding.priceHistory, [{ date: '2026-12-01', price: 40 }, { date: '2026-12-02', price: 41.99 }])
  assert.equal(applyMarketQuote(holding, { ...quote, date: '2026-11-30' }), false)
  const before = structuredClone(holding)
  assert.throws(() => applyMarketQuote(holding, { ...quote, price: 1e12 }))
  assert.deepEqual(holding, before)
  holding.status = 'matured'; assert.equal(applyMarketQuote(holding, quote), false)
})

test('请求期间用户修改行情或解除关联，迟到结果不能覆盖', () => {
  const requested = asset({ quote: { ...binding } })
  assert.equal(sameQuoteTarget({ ...requested, name: '更好记的名称' }, requested), true)
  assert.equal(sameQuoteTarget({ ...requested, rate: 2 }, requested), false)
  assert.equal(sameQuoteTarget({ ...requested, quote: undefined }, requested), false)
  assert.equal(sameQuoteTarget({ ...requested, quote: { ...binding, auto: false } }, requested), false)
})

test('同产品只查询一次，某项失败不影响其他资产', async () => {
  const calls = []
  const results = await collectMarketQuotes([asset({ quote: binding }), asset({ id: 'h2', quote: binding }), asset({ id: 'h3', quote: { ...binding, code: '999999' } })], today, async (resource, code) => {
    calls.push(resource + ':' + code)
    if (code === '999999') throw Error('未找到产品')
    return resource === 'fund-info' ? info() : payload()
  })
  assert.equal(calls.filter(call => call === 'fund:000693').length, 1)
  assert.equal(calls.filter(call => call === 'fund-info:000693').length, 1)
  assert.equal(results.filter(result => result.quote).length, 2)
  assert.equal(results.find(result => result.holding.id === 'h3').error, '未找到产品')
})

test('修改关联资产时原买入流水只改一次，总资产守恒且收益记录保留', () => {
  const data = emptyLedger(), bank = account(); data.accounts = [bank]
  createHoldingWithFunding(data, asset(), today, { sourceAccountId: bank.id, transferEntryId: 'purchase' })
  const receipt = { id: 'r1', amount: 100, date: today, period: '2026-12-01', settled: false }
  data.holdings[0].receipts.push(receipt)
  updateHolding(data, { ...data.holdings[0], principal: 1200000, name: '改名', receipts: [] }, today)
  assert.equal(data.entries.length, 1); assert.equal(data.entries[0].cents, 1200000)
  assert.equal(accountBalance(data, bank, today) + data.holdings[0].principal, bank.openingCents)
  assert.deepEqual(data.holdings[0].receipts, [receipt])
  data.entries[0].cents = 1
  const before = structuredClone(data)
  assert.throws(() => updateHolding(data, { ...data.holdings[0], principal: 1300000 }, today), /流水/)
  assert.deepEqual(data, before)
})

test('无效来源、重复流水、早于账户期初或无效金额均不留下半条资产', () => {
  for (const mode of ['missing', 'duplicate', 'opening', 'invalid']) {
    const data = emptyLedger(), bank = account(); data.accounts = [bank]
    if (mode === 'opening') bank.openingDate = today
    if (mode === 'duplicate') data.entries.push({ id: 'purchase', cents: 100, flow: 'income', date: today, category: '其他', note: '' })
    const before = structuredClone(data)
    assert.throws(() => createHoldingWithFunding(data, asset(mode === 'invalid' ? { principal: 0 } : {}), today, { sourceAccountId: mode === 'missing' ? 'missing' : 'bank', transferEntryId: 'purchase' }))
    assert.deepEqual(data, before)
  }
})

test('打开编辑页后自动行情刷新，改名保存仍保留新行情', () => {
  const data = emptyLedger(), original = asset({ quote: { ...binding } })
  data.holdings = [structuredClone(original)]
  applyMarketQuote(data.holdings[0], parseFundQuote('000693', info(), payload(), today))
  updateHolding(data, { ...original, name: '备用金' }, today, original)
  assert.equal(data.holdings[0].name, '备用金'); assert.equal(data.holdings[0].rate, .942)
  assert.equal(data.holdings[0].quote.date, '2026-12-02'); assert.equal(data.holdings[0].rateUnknown, false)
  const newer = structuredClone(data.holdings[0])
  updateHolding(data, { ...newer, quote: undefined, rate: 2 }, today, newer)
  assert.equal(data.holdings[0].quote, undefined); assert.equal(data.holdings[0].rate, 2)
})

test('新增行情字段与旧资产均可备份还原，错绑类型和任意网址被同步校验拒绝', () => {
  const data = emptyLedger(); data.holdings = [asset({ quote: binding })]
  assert.deepEqual(parseLedgerBackup(exportLedgerJson(data)).holdings, data.holdings)
  const old = asset(); delete old.cashManagement; delete old.rateUnknown
  data.holdings = [old]; assert.deepEqual(parseLedgerBackup(exportLedgerJson(data)).holdings, [old])
  for (const quote of [{ ...binding, kind: 'stock' }, { ...binding, code: 'https://example.com' }, { ...binding, incomePer10k: NaN }, { ...binding, auto: 'yes' }]) {
    assert.equal(validateChange({ key: 'holdings/h1', value: asset({ quote }), base: 0, opId: 'test' }), false)
  }
})

test('编辑期间同日股价刷新，保存名称保留新价格、涨跌和历史；人工改价仍可保存', () => {
  const data = emptyLedger()
  const original = asset({ type: 'stock', method: 'nav', cashManagement: false, rateUnknown: false, units: 100, price: 40, previous: 39, priceDate: '2026-12-02', quote: { kind: 'stock', code: 'sh600036', name: '招商银行', auto: true, date: '2026-12-02' } })
  data.holdings = [structuredClone(original)]
  applyMarketQuote(data.holdings[0], parseStockQuote('sh600036', stock(), today))
  updateHolding(data, { ...original, name: '长期持仓' }, today, original)
  assert.equal(data.holdings[0].price, 41.99); assert.equal(data.holdings[0].previous, 40)
  assert.deepEqual(data.holdings[0].priceHistory, [{ date: '2026-12-02', price: 41.99 }])
  const refreshed = structuredClone(data.holdings[0])
  updateHolding(data, { ...refreshed, price: 42, priceDate: today, quote: undefined }, today, refreshed)
  assert.equal(data.holdings[0].previous, 41.99)
  assert.deepEqual(data.holdings[0].priceHistory, [{ date: '2026-12-02', price: 41.99 }, { date: today, price: 42 }])
})

test('改成另一种产品或绑定不同代码，不继承旧产品的价格历史和涨跌', () => {
  for (const type of ['fund', 'stock']) {
    const data = emptyLedger()
    const original = asset({ type: 'stock', method: 'nav', cashManagement: false, rateUnknown: false, units: 100, price: 40, previous: 39, priceDate: '2026-12-01', priceHistory: [{ date: '2026-12-01', price: 40 }], quote: { kind: 'stock', code: 'sh600036', name: '招商银行', auto: true } })
    data.holdings = [structuredClone(original)]
    updateHolding(data, { ...original, type, price: 2, priceDate: today, quote: { kind: type, code: type === 'fund' ? '110022' : 'sz000001', name: '新产品', auto: true } }, today, original)
    assert.equal(data.holdings[0].previous, null)
    assert.deepEqual(data.holdings[0].priceHistory, [{ date: today, price: 2 }])
  }
})

test('续存资产不继承上期买入流水，填入新利率后不再显示待补充', () => {
  const data = emptyLedger()
  data.holdings = [asset({ type: 'term', cashManagement: false, start: '2026-01-01', end: '2026-12-01', fundingEntryId: 'old-purchase' })]
  const result = settleMaturedHolding(data, 'h1', { mode: 1, date: today, newRate: 2, newHoldingId: 'h2', receiptId: 'r1' }, today)
  assert.equal(result.newHolding.fundingEntryId, undefined); assert.equal(result.newHolding.rateUnknown, false)
})

test('已结清资产可改名，但不能单独改本金或买入日期导致到期流水失配', () => {
  const data = emptyLedger(); data.holdings = [asset({ status: 'matured' })]
  updateHolding(data, { ...data.holdings[0], name: '已结清备用金' }, today)
  const before = structuredClone(data)
  for (const change of [{ principal: 2000000 }, { start: today }]) assert.throws(() => updateHolding(data, { ...data.holdings[0], ...change }, today), /已结清/)
  assert.deepEqual(data, before)
})

test('自定义其他资产只填名称和金额可保存、编辑和备份，不产生虚构收益', () => {
  const data = emptyLedger()
  const custom = asset({ type: 'other', name: '自定义持有资产', institution: '', cashManagement: false, rateUnknown: false })
  createHoldingWithFunding(data, custom, today)
  const info = valuation(data.holdings[0], today)
  assert.equal(info.value, 1000000); assert.equal(info.daily, 0); assert.equal(info.estimate, 0); assert.equal(info.pnl, 0)
  assert.equal(info.reference, false); assert.equal(info.floating, false)
  assert.deepEqual(data.entries, [])
  updateHolding(data, { ...custom, principal: 1200000, name: '已核对金额' }, today, structuredClone(custom))
  assert.equal(data.holdings.length, 1); assert.equal(valuation(data.holdings[0], today).value, 1200000)
  saveReceipt(data, custom.id, { id: 'actual', amount: 1234, date: today, period: today, settled: false }, today)
  assert.equal(valuation(data.holdings[0], today).cash, 1234)
  assert.equal(valuation(data.holdings[0], today).estimate, 0)
  assert.equal(budget(data, today).cash, 1234); assert.equal(budget(data, today).spread, 1234)
  assert.deepEqual(parseLedgerBackup(exportLedgerJson(data)).holdings, JSON.parse(JSON.stringify(data.holdings)))
})

test('其他资产拒绝混入行情和利息字段，确定类型后可补成真实定期且保留记录', () => {
  const custom = asset({ type: 'other', name: '待分类记录', institution: '', cashManagement: false, rateUnknown: false })
  for (const invalid of [{ rate: 2 }, { include: true }, { method: 'nav' }, { end: '2027-12-01' }, { quote: binding }, { price: 2 }, { units: 100 }, { priceHistory: [{ date: today, price: 2 }] }]) {
    assert.equal(validateChange({ key: 'holdings/h1', value: { ...custom, ...invalid }, base: 0, opId: 'test' }), false)
  }
  const data = emptyLedger(); data.holdings = [custom]
  const receipt = { id: 'r1', amount: 100, date: today, period: custom.start, settled: false }
  data.holdings[0].receipts = [receipt]
  updateHolding(data, { ...custom, type: 'term', institution: '自定义银行', end: '2027-12-01', rate: 2 }, today, structuredClone(custom))
  assert.equal(data.holdings[0].type, 'term'); assert.deepEqual(data.holdings[0].receipts, [receipt])
  assert.ok(valuation(data.holdings[0], today).daily > 0)
  assert.deepEqual(parseLedgerBackup(exportLedgerJson(data)).holdings, JSON.parse(JSON.stringify(data.holdings)))
})

test('净值型资产改为其他资产后清理价格历史，并保留实际收益', () => {
  const data = emptyLedger()
  const receipt = { id: 'dividend', amount: 456, date: today, period: today, settled: false }
  const original = asset({ type: 'fund', method: 'nav', units: 1000, price: 2, previous: 1.9, cashManagement: false, rateUnknown: false, quote: { kind: 'fund', code: '110022', name: '基金A', auto: true }, priceHistory: [{ date: '2026-12-02', price: 1.9 }], receipts: [receipt] })
  data.holdings = [original]
  updateHolding(data, { ...original, type: 'other', institution: '', method: 'reference', units: 0, price: 0, previous: null, quote: undefined }, today, structuredClone(original))
  const saved = data.holdings[0]
  assert.equal(saved.priceHistory, undefined); assert.equal(saved.quote, undefined)
  assert.deepEqual(saved.receipts, [receipt])
  assert.equal(valuation(saved, today).value, original.principal)
  assert.equal(valuation(saved, today).daily, 0); assert.equal(valuation(saved, today).cash, 456)
  assert.deepEqual(parseLedgerBackup(exportLedgerJson(data)).holdings, JSON.parse(JSON.stringify(data.holdings)))
})
