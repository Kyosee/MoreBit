import { validateChange } from '../../../shared/ledger-validation.ts'
import { day, emptyLedger, normalizeLedger, type Entry, type Flow, type Ledger } from './finance.ts'
import { flatten, collections } from './ledger-sync.ts'
import { flowLabels, saveEntry, selectTransactions, transactions } from './bookkeeping.ts'
import { guessCategory } from './categories.ts'

export type ImportRow = { date: string; cents: number; flow: Flow; category: string; note: string }
export type BillSource = 'wechat' | 'alipay' | 'generic'
const maxBackupBytes = 8 * 1024 * 1024

export function exportLedgerJson(data: Ledger): string {
  return JSON.stringify({ format: 'morebit-backup', version: 1, exportedAt: new Date().toISOString(), ledger: normalizeLedger(data) })
}

/** Validates every record with the same rules as sync before anything can replace the local ledger. */
export function parseLedgerBackup(raw: string): Ledger {
  if (raw.length > maxBackupBytes) throw Error('备份文件过大，未改动本机账本')
  let data: any
  try { data = JSON.parse(raw.replace(/^\uFEFF/, '')) } catch { throw Error('备份不是有效的 JSON 文件') }
  if (!data || data.format !== 'morebit-backup' || data.version !== 1 || !data.ledger || typeof data.ledger !== 'object') throw Error('这不是余点的备份文件')
  const incoming = data.ledger
  const ledger = normalizeLedger({ ...emptyLedger(), ...incoming })
  for (const name of [...collections, 'zeroDays'] as const) {
    if (!Array.isArray(incoming[name])) throw Error('备份缺少必要的数据：' + name)
  }
  if (incoming.recurring !== undefined && !Array.isArray(incoming.recurring)) throw Error('备份中的周期账单格式不正确')
  if (incoming.debts !== undefined && !Array.isArray(incoming.debts)) throw Error('备份中的还款计划格式不正确')
  ledger.recurring ??= []
  ledger.debts ??= []
  for (const name of [...collections, 'recurring', 'debts'] as const) {
    const ids = (ledger[name] as { id: string }[]).map(item => item?.id)
    if (new Set(ids).size !== ids.length) throw Error('备份中存在重复记录：' + name)
  }
  for (const [key, value] of flatten(ledger)) {
    if (!validateChange({ key, value, base: 0, opId: 'backup' })) throw Error('备份包含无效记录：' + key)
  }
  return ledger
}

const guard = (text: string) => /^[=+\-@]/.test(text) ? "'" + text : text
const cell = (text: string) => /[",\r\n]/.test(text) ? '"' + text.replaceAll('"', '""') + '"' : text
export function exportTransactionsCsv(data: Ledger, month?: string): string {
  const rows = month ? selectTransactions(data, month) : transactions(data)
  const lines = ['日期,类型,分类,金额(元),备注']
  for (const row of rows) lines.push([row.date, flowLabels[row.flow], guard(row.category), (row.cents / 100).toFixed(2), guard(row.note || (row.flow === 'yield' ? row.name : ''))].map(cell).join(','))
  return '\uFEFF' + lines.join('\r\n') + '\r\n'
}

export function parseCsv(raw: string): string[][] {
  const text = raw.replace(/^\uFEFF/, ''), rows: string[][] = []
  let row: string[] = [], field = '', quoted = false
  for (let i = 0; i < text.length; i++) {
    const char = text[i]
    if (quoted) {
      if (char === '"') { if (text[i + 1] === '"') { field += '"'; i++ } else quoted = false } else field += char
    } else if (char === '"') quoted = true
    else if (char === ',') { row.push(field); field = '' }
    else if (char === '\n' || char === '\r') {
      if (char === '\r' && text[i + 1] === '\n') i++
      row.push(field); field = ''
      if (row.some(value => value.trim())) rows.push(row)
      row = []
    } else field += char
  }
  row.push(field)
  if (row.some(value => value.trim())) rows.push(row)
  return rows
}

const norm = (value: string) => value.replace(/[\s\t]/g, '').replace(/[（]/g, '(').replace(/[）]/g, ')')
function indexOfHeader(header: string[], names: string[]) {
  const list = header.map(norm)
  for (const name of names) { const at = list.indexOf(norm(name)); if (at >= 0) return at }
  return -1
}
const stripTab = (value: string | undefined) => (value ?? '').replace(/^`+|`+$/g, '').trim()
function money(raw: string) {
  const cleaned = raw.replace(/[¥￥,\s]/g, '')
  if (!/^\d+(\.\d{1,2})?$/.test(cleaned)) return NaN
  const [whole, decimal = ''] = cleaned.split('.')
  return Number(whole) * 100 + Number(decimal.padEnd(2, '0'))
}
const skipStatus = /失败|关闭|已全额退款|撤销|等待|未支付/

/** Reads WeChat Pay, Alipay and MoreBit CSV exports into rows that can be previewed before import. */
export function parseBillCsv(raw: string, today: string): { source: BillSource; rows: ImportRow[]; skipped: number } {
  const table = parseCsv(raw)
  const headerAt = table.findIndex(row => {
    const cells = row.map(norm)
    return cells.includes('收/支') && cells.some(name => ['交易时间', '交易创建时间', '付款时间'].includes(name)) || cells.includes('日期') && cells.includes('类型') && cells.includes('分类')
  })
  if (headerAt < 0) throw Error('无法识别账单格式，请使用微信、支付宝导出的 CSV，或余点导出的流水')
  const header = table[headerAt]
  const names = header.map(norm)
  const generic = names.includes('日期') && names.includes('分类')
  const source: BillSource = generic ? 'generic' : names.includes('交易创建时间') || names.includes('商品说明') || names.includes('商品名称') || names.includes('交易分类') ? 'alipay' : 'wechat'
  const col = {
    date: indexOfHeader(header, ['交易时间', '交易创建时间', '付款时间', '日期']),
    kind: indexOfHeader(header, ['收/支', '类型']),
    amount: indexOfHeader(header, ['金额(元)', '金额', '金额(元)']),
    peer: indexOfHeader(header, ['交易对方']),
    goods: indexOfHeader(header, ['商品', '商品名称', '商品说明']),
    type: indexOfHeader(header, ['交易类型', '交易分类', '分类']),
    status: indexOfHeader(header, ['当前状态', '交易状态']),
    note: indexOfHeader(header, ['备注']),
  }
  if (col.date < 0 || col.kind < 0 || col.amount < 0) throw Error('账单缺少日期、收支或金额列')
  const rows: ImportRow[] = []
  let skipped = 0
  for (const line of table.slice(headerAt + 1)) {
    const get = (at: number) => at >= 0 ? stripTab(line[at]) : ''
    const date = get(col.date).replace(/\//g, '-').slice(0, 10).replace(/^(\d{4})-(\d)-/, '$1-0$2-').replace(/-(\d)$/, '-0$1')
    const cents = money(get(col.amount))
    const kind = get(col.kind)
    let flow: Flow | null = null
    if (generic) {
      const found = (Object.entries(flowLabels) as [string, string][]).find(([, label]) => label === kind)?.[0]
      flow = found && found !== 'yield' ? found as Flow : null
    } else flow = kind === '支出' ? 'expense' : kind === '收入' ? 'income' : null
    const status = get(col.status)
    if (!flow || !Number.isFinite(cents) || cents <= 0 || !Number.isFinite(day(date)) || date > today || skipStatus.test(status)) { skipped++; continue }
    const category = generic ? get(col.type).replace(/^'/, '') || guessCategory(flow, get(col.note)) : guessCategory(flow, get(col.goods), get(col.peer), get(col.type))
    const parts = generic ? [get(col.note).replace(/^'/, '')] : [get(col.peer), get(col.goods), get(col.note)]
    const note = [...new Set(parts.filter(part => part && part !== '/'))].join(' · ').slice(0, 120)
    rows.push({ date, cents, flow, category: category.slice(0, 60), note })
  }
  return { source, rows, skipped }
}

const rowKey = (row: { date: string; cents: number; flow: string; category: string; note: string }) => [row.date, row.cents, row.flow, row.category, row.note].join('|')
/** Rows already in the ledger are matched one-to-one, so importing the same file twice adds nothing. */
export function importBillRows(data: Ledger, rows: ImportRow[], today: string, newId: () => string) {
  const existing = new Map<string, number>()
  for (const entry of data.entries) existing.set(rowKey(entry), (existing.get(rowKey(entry)) ?? 0) + 1)
  let added = 0, duplicates = 0, invalid = 0
  for (const row of rows) {
    const key = rowKey(row), seen = existing.get(key) ?? 0
    if (seen > 0) { existing.set(key, seen - 1); duplicates++; continue }
    try { saveEntry(data, { id: newId(), ...row } as Entry, today); added++ } catch { invalid++ }
  }
  return { added, duplicates, invalid }
}
