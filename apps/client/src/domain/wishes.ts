import { t } from './i18n.ts'
import { day, saved, type Entry, type Ledger, type Wish } from './finance.ts'
import { saveEntry } from './bookkeeping.ts'

export type AchieveWishOptions = {
  date: string
  actualCostCents?: number
  category?: string
  accountId?: string
  note?: string
  entryId: string
  releaseAllocId: string
}

export function achieveWish(data: Ledger, wishId: string, options: AchieveWishOptions, today: string): { wish: Wish; entry: Entry; surplusCents: number } {
  const wish = data.wishes.find(item => item.id === wishId)
  if (!wish) throw Error(t('该心愿已移除'))
  if (wish.status === 'completed') throw Error(t('这个心愿已经实现了'))
  if (!Number.isFinite(day(options.date)) || options.date > today) throw Error(t('请选择今天或之前的日期'))
  if (wish.allocations.some(item => item.date > options.date)) throw Error(t('购买日后已有存取记录，请核对购买日期或存取记录'))

  const currentSaved = saved(wish, data, options.date)
  const cost = options.actualCostCents ?? currentSaved
  if (!Number.isSafeInteger(cost) || cost <= 0 || cost >= 1e13) throw Error(t('请输入有效的实际花费金额'))

  const entry: Entry = {
    id: options.entryId,
    date: options.date,
    cents: cost,
    flow: 'expense',
    category: (options.category || '购物').trim() || '购物',
    note: (options.note || t('实现心愿：{name}', { name: t(wish.name) })).trim().slice(0, 120),
    accountId: options.accountId || undefined,
    wishId: wish.id,
  }
  saveEntry(data, entry, today)

  if (currentSaved > 0) {
    wish.allocations.push({
      id: options.releaseAllocId,
      date: options.date,
      cents: -currentSaved,
    })
  }
  wish.status = 'completed'
  wish.completedDate = options.date
  wish.completedEntryId = entry.id
  wish.completedSavedCents = currentSaved
  wish.share = 0

  return { wish, entry, surplusCents: currentSaved - cost }
}
