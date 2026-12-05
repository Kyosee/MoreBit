import { t } from './i18n.ts'
import { day, interest, moveMonths, periodSettled, receiptShare, type Holding, type Ledger, type PaymentPlan } from './finance.ts'

export const paymentChoices = [
  { every: -1, label: t('手动登记') }, { every: 0, label: t('到期一次') }, { every: 1, label: t('每月') },
  { every: 3, label: t('每季') }, { every: 6, label: t('每半年') }, { every: 12, label: t('每年') }
]
export function paymentLabel(asset: Holding) {
  return paymentChoices.find(choice => choice.every === (asset.payment?.every ?? -1))?.label || t('手动登记')
}
export function validatePaymentPlan(asset: Holding) {
  const plan = asset.payment
  if (!plan) return
  if (!['term', 'demand', 'bond'].includes(asset.type)) throw Error(t('该资产请按实际到账登记收益'))
  if (![0, 1, 3, 6, 12].includes(plan.every) || !Number.isFinite(day(plan.first)) || plan.first <= asset.start
    || asset.end && plan.first > asset.end || plan.every === 0 && (!asset.end || plan.first !== asset.end)) {
    throw Error(t('首次付息日应晚于起始日，且不晚于到期日'))
  }
}
export function makePaymentPlan(every: number, first: string, end: string): PaymentPlan | undefined {
  return every < 0 ? undefined : { every: every as PaymentPlan['every'], first: every === 0 ? end : first }
}
export function paymentPeriods(asset: Holding, from: string, through: string, today: string) {
  const rows: { from: string; due: string; expected: number; received: number; remaining: number; settled: boolean; receipts: Holding['receipts'] }[] = []
  if (!asset.payment || asset.status === 'matured') return rows
  try { validatePaymentPlan(asset) } catch { return rows }
  const plan = asset.payment, receipts = asset.receipts.filter(receipt => receipt.periodEnd && receipt.date <= today)
  let start = asset.start
  // Anchor every date to the first payment, so Jan 31 -> Feb 28 -> Mar 31 does not drift.
  for (let index = 0; index <= 3612; index++) {
    const scheduled = plan.every ? moveMonths(plan.first, index * plan.every) : asset.end
    const due = asset.end && scheduled > asset.end ? asset.end : scheduled
    if (due > through || due <= start) break
    if (due >= from) {
      const matching = receipts.filter(receipt => receipt.period < due && receipt.periodEnd! > start)
      const received = matching.reduce((sum, receipt) => sum + receiptShare(receipt, start, due), 0)
      const expected = interest(asset, start, due), settled = periodSettled(matching, start, due)
      rows.push({ from: start, due, expected, received, remaining: settled ? 0 : Math.max(0, expected - received), settled, receipts: matching })
    }
    if (!plan.every || due === asset.end) break
    start = due
  }
  return rows
}
export function payments(data: Ledger, through: string, today: string) {
  return data.holdings.flatMap(asset => paymentPeriods(asset, asset.start, through, today).map(period => ({ asset, ...period })))
    .sort((a, b) => a.due.localeCompare(b.due) || a.asset.name.localeCompare(b.asset.name))
}
