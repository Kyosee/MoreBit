import type { Purchase } from './shop'
export const kinds = { term: '定期存款', demand: '活期存款', bond: '债券', wealth: '银行理财', fund: '基金', stock: '股票' } as const
export const banks = ['工商银行', '农业银行', '中国银行', '建设银行', '交通银行', '邮储银行', '招商银行', '中信银行', '兴业银行', '平安银行']
export const certificates = ['存单', '存折', '银行卡 / 电子账户']
export const renewals = ['到期转出', '仅本金转存', '本息转存']
export const bases = ['实际天数 / 365', '实际天数 / 360', '对年对月']
export const animals = { cat:'栗子',calico:'花卷',siamese:'可可',golden:'金栗',silver:'银团',cowcat:'花生',ragdoll:'云朵',maine:'松果',shiba:'团团',corgi:'麦麦',husky:'雪线',collie:'墨点',samoyed:'棉花',budgie:'青豆',cockatiel:'小葵',rabbit:'糯米',otter:'阿石' } as const
export const species = { cat:'橘猫',calico:'三花猫',siamese:'暹罗猫',golden:'金渐层英短',silver:'银渐层英短',cowcat:'奶牛猫',ragdoll:'布偶猫',maine:'缅因猫',shiba:'柴犬',corgi:'柯基',husky:'哈士奇',collie:'边牧',samoyed:'萨摩耶',budgie:'虎皮鹦鹉',cockatiel:'玄凤鹦鹉',rabbit:'垂耳兔',otter:'水獭' } as const
export const headwear = {beret:'莓红贝雷帽',daisy:'雏菊发夹',star:'星星发饰'} as const
export const neckwear = {scarf:'湖绿方巾',bow:'砖红领结',knit:'蜂蜜围脖'} as const
export type Outfit={id:Pet;head:''|keyof typeof headwear;neck:''|keyof typeof neckwear}
export type Pet = keyof typeof animals
export type Kind = keyof typeof kinds
export type Flow = 'expense' | 'income' | 'salary' | 'refund' | 'fixed'
export type Entry = { id: string; date: string; cents: number; flow: Flow; category: string; note: string }
export type Receipt = { id: string; amount: number; date: string; period: string; settled: boolean }
export type Holding = { id: string; type: Kind; name: string; institution: string; principal: number; start: string; end: string; rate: number; basis: number; certificate: string; renew: number; reminder: number | null; include: boolean; method: 'reference' | 'nav'; face: number; units: number; price: number; previous: number | null; priceDate: string; receipts: Receipt[] }
export type Wish = { id: string; name: string; target: number; initial: number; share: number; image: string; allocations: { id: string; cents: number; date: string }[] }
export type Plan = { id: string; opening: number; fixed: number; reserve: number; salary: number; payday: number; saving: number }
export type Preferences = { mode: 'cash' | 'spread'; pet: Pet; gift: '' | 'plant' | 'cushion'; reduceMotion: boolean }
export type Ledger = { entries: Entry[]; holdings: Holding[]; wishes: Wish[]; plans: Plan[]; outfits:Outfit[]; purchases:Purchase[]; rewardDays:string[]; zeroDays: string[]; preferences: Preferences }

export function emptyLedger(): Ledger {
  return { entries: [], holdings: [], wishes: [], plans: [], outfits:[], purchases:[], rewardDays:[], zeroDays: [], preferences: { mode: 'cash', pet: 'cat', gift: '', reduceMotion: false } }
}
export function localDay(date = new Date()): string {
  return [date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'), String(date.getDate()).padStart(2, '0')].join('-')
}
export function day(value: string): number {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || value < '1900-01-01' || value > '2200-12-31') return NaN
  const time = Date.parse(value + 'T00:00:00Z')
  return Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === value ? time / 86400000 : NaN
}
export function moveDays(value: string, count: number) {
  return new Date((day(value) + count) * 86400000).toISOString().slice(0, 10)
}
export function moveMonths(value: string, count: number) {
  const [year, month, date] = value.split('-').map(Number)
  const last = new Date(Date.UTC(year, month + count, 0)).getUTCDate()
  return new Date(Date.UTC(year, month - 1 + count, Math.min(date, last))).toISOString().slice(0, 10)
}
export function parseMoney(value: string, zero = false): number {
  const raw = String(value).trim()
  if (!/^\d{1,11}(\.\d{1,2})?$/.test(raw)) throw new Error('请输入金额，最多保留两位小数')
  const [whole, decimal = ''] = raw.split('.')
  const amount = Number(whole) * 100 + Number(decimal.padEnd(2, '0'))
  if (amount === 0 && !zero) throw new Error('金额需要大于零')
  return amount
}
export function money(cents: number): string {
  const [whole, fraction] = (Math.abs(cents) / 100).toFixed(2).split('.')
  return (cents < 0 ? '−' : '') + '¥' + whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',') + '.' + fraction
}
export function isNav(holding: Holding) {
  return holding.type === 'stock' || holding.type === 'fund' || (holding.type === 'wealth' && holding.method === 'nav')
}
function factor(holding: Holding, until: string) {
  const days = day(until) - day(holding.start)
  if (days <= 0) return 0
  if (holding.basis !== 2) return days / (holding.basis === 1 ? 360 : 365)
  const monthsBetween = (Number(until.slice(0, 4)) - Number(holding.start.slice(0, 4))) * 12 + Number(until.slice(5, 7)) - Number(holding.start.slice(5, 7))
  const months = monthsBetween - Number(moveMonths(holding.start, monthsBetween) > until)
  return months / 12 + (day(until) - day(moveMonths(holding.start, months))) / 365
}
export function interest(holding: Holding, from: string, to: string) {
  const left = from > holding.start ? from : holding.start
  const right = holding.end && holding.end < to ? holding.end : to
  if (isNav(holding) || left >= right) return 0
  const base = holding.type === 'bond' ? holding.face : holding.principal
  return Math.round(base * holding.rate / 100 * (factor(holding, right) - factor(holding, left)))
}
export function valuation(holding: Holding, today: string) {
  const month = today.slice(0, 7), first = month + '-01'
  const floating = isNav(holding), reference = holding.type === 'wealth' && !floating
  const value = floating ? Math.round(holding.units * holding.price * 100) : holding.principal
  const receipts = holding.receipts.filter(receipt => receipt.date <= today)
  const attributed = receipts.filter(receipt => receipt.period.startsWith(month))
  const paid = attributed.reduce((sum, receipt) => sum + receipt.amount, 0)
  const cash = receipts.reduce((sum, receipt) => sum + (receipt.date.startsWith(month) ? receipt.amount : 0), 0)
  const estimate = interest(holding, first, moveMonths(first, 1))
  const projection = attributed.some(receipt => receipt.settled) ? paid : Math.max(estimate, paid)
  const included = !floating && holding.include
  const daysLeft = holding.end ? day(holding.end) - day(today) : null
  return { value, floating, reference, pnl: floating ? value - holding.principal : 0, change: floating && holding.previous !== null ? Math.round(holding.units * (holding.price - holding.previous) * 100) : null,
    daily: interest(holding, today, moveDays(today, 1)), maturity: holding.end && !floating ? interest(holding, holding.start, holding.end) : null,
    estimate, cash, adjustment: included ? projection - cash : 0, pending: included ? projection - paid : 0,
    daysLeft, alert: daysLeft !== null && holding.reminder !== null && daysLeft <= holding.reminder }
}
export function planFor(data: Ledger, today: string): Plan {
  const id = today.slice(0, 7)
  const current = data.plans.find(plan => plan.id === id)
  if (current) return current
  const previous = data.plans.filter(plan => plan.id < id).sort((a,b) => b.id.localeCompare(a.id))[0]
  return { id, opening: 0, fixed: previous?.fixed ?? 0, reserve: previous?.reserve ?? 0, salary: previous?.salary ?? 0, payday: previous?.payday ?? 1, saving: previous?.saving ?? 0 }
}
export function budget(data: Ledger, today: string) {
  const plan = planFor(data, today)
  const entries = data.entries.filter(entry => entry.date <= today && entry.date.startsWith(plan.id))
  let earned = 0, spent = 0, fixedPaid = 0
  for (const entry of entries) {
    if (entry.flow === 'fixed') fixedPaid += entry.cents
    else if (entry.flow === 'expense') spent += entry.cents
    else if (entry.flow === 'refund') spent -= entry.cents
    else earned += entry.cents
  }
  const reserved = data.wishes.flatMap(wish => wish.allocations).filter(item => item.date <= today && item.date.startsWith(plan.id)).reduce((sum, item) => sum + item.cents, 0)
  const positions = data.holdings.map(holding => valuation(holding, today))
  const receipts = positions.reduce((sum, position) => sum + position.cash, 0)
  const fixed = Math.max(fixedPaid, plan.fixed)
  const cash = plan.opening + earned + receipts - fixed - plan.reserve - reserved - spent
  const spread = cash + positions.reduce((sum, position) => sum + position.adjustment, 0)
  return { cash, spread, earned, receipts, spent, fixed, fixedPaid, reserved, plan, pending: positions.reduce((sum, position) => sum + position.pending, 0), daily: positions.reduce((sum, position) => sum + (position.reference ? 0 : position.daily), 0),
    configured: data.plans.length > 0 || entries.length > 0 || positions.some(position => position.cash > 0 || position.adjustment !== 0) }
}
export function careDays(data: Ledger) {
  return new Set([...data.zeroDays, ...data.entries.map(entry => entry.date)]).size
}
export function saved(wish: Wish) {
  return wish.initial + wish.allocations.reduce((sum, item) => sum + item.cents, 0)
}
export function forecast(data: Ledger, wish: Wish, today: string) {
  const from = moveDays(today, -29), plan = planFor(data, today)
  const entries = data.entries.filter(entry => entry.date >= from && entry.date <= today)
  const covered = new Set([...entries.map(entry => entry.date), ...data.zeroDays.filter(date => date >= from && date <= today)]).size
  let daily: number
  if (covered === 30) {
    const net = entries.reduce((sum, entry) => sum + (entry.flow === 'expense' || entry.flow === 'fixed' ? -entry.cents : entry.cents), 0)
    const income = data.holdings.flatMap(holding => holding.receipts).filter(item => item.date >= from && item.date <= today).reduce((sum, item) => sum + item.amount, 0)
    let withheld = 0
    for (const month of new Set([from.slice(0,7), today.slice(0,7), moveDays(from,15).slice(0,7)])) {
      const start = month+'-01', next = moveMonths(start,1)
      const count = Math.max(0, Math.min(day(next), day(today)+1) - Math.max(day(start), day(from)))
      const datedPlan = planFor(data, start)
      const fixedPaid = entries.filter(item => item.flow==='fixed' && item.date.startsWith(month)).reduce((sum,item)=>sum+item.cents,0)
      const portion = count/(day(next)-day(start))
      withheld += datedPlan.reserve*portion + Math.max(0, datedPlan.fixed*portion-fixedPaid)
    }
    daily = (net + income - withheld) / 30
  } else {
    const first = today.slice(0,7)+'-01'
    daily = plan.saving / (day(moveMonths(first,1)) - day(first))
  }
  const gap = Math.max(0, wish.target - saved(wish)), allocated = daily * wish.share / 100
  return { gap, covered, daily: allocated, days: gap === 0 ? 0 : allocated > 0 ? Math.ceil(gap / allocated) : null }
}
