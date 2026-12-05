import { currentLocale, t } from './i18n.ts'
import {
  day,
  moveDays,
  moveMonths,
  planFor,
  type CategoryBudget,
  type Entry,
  type EntryTemplate,
  type Flow,
  type InboxDraft,
  type Ledger,
  type MerchantRule,
  type RecurringItem,
} from './finance.ts'
import { evaluateAmountExpression, extractTagsFromNote, isExpense, saveEntry, saveMonthlyPlan } from './bookkeeping.ts'
import { guessCategory } from './categories.ts'
import { presetAccounts, saveAccount } from './accounts.ts'
import { saveRecurring } from './recurring.ts'

export const PERSONAS = [
  { id: 'student', label: t('学生党'), hiddenGroups: ['养宠', '家庭', '居家'], quickCategories: ['早餐', '午餐', '晚餐', '奶茶', '买菜生鲜', '图书', '地铁公交', '网购'] },
  { id: 'renter', label: t('上班族 · 租房'), hiddenGroups: ['家庭'], quickCategories: ['早餐', '午餐', '咖啡', '外卖', '地铁公交', '打车', '房租', '日用品'] },
  { id: 'mortgage', label: t('有房贷 / 车贷'), hiddenGroups: [], quickCategories: ['房贷', '物业费', '加油充电', '买菜生鲜', '晚餐', '水电燃气', '咖啡', '日用品'] },
  { id: 'parent', label: t('有娃家庭'), hiddenGroups: [], quickCategories: ['买菜生鲜', '孩子用品', '托育', '水电燃气', '超市食品', '药品', '晚餐', '日用品'] },
  { id: 'pet', label: t('养宠人士'), hiddenGroups: [], quickCategories: ['宠物口粮', '猫砂尿垫', '午餐', '咖啡', '买菜生鲜', '网购', '日用品', '外卖'] },
  { id: 'freelance', label: t('自由职业'), hiddenGroups: [], quickCategories: ['咖啡', '外卖', '软件工具', '课程培训', '宽带话费', '买菜生鲜', '体检', '其他'] },
] as const

export const RECURRING_LIBRARY: Omit<RecurringItem, 'id' | 'enabled' | 'cents'>[] = [
  { name: '房租', flow: 'fixed', category: '房租', dayOfMonth: 1, note: '月付房租', interval: 'monthly', autoBook: false },
  { name: '房贷月供', flow: 'fixed', category: '房贷', dayOfMonth: 10, note: '自动扣款', interval: 'monthly', autoBook: false },
  { name: '车贷月供', flow: 'fixed', category: '房贷', dayOfMonth: 15, note: '车贷还款', interval: 'monthly', autoBook: false },
  { name: '物业费', flow: 'fixed', category: '物业费', dayOfMonth: 1, note: '小区物业', interval: 'monthly', autoBook: false },
  { name: '水电燃气', flow: 'fixed', category: '水电燃气', dayOfMonth: 15, note: '生活缴费', interval: 'monthly', autoBook: false },
  { name: '宽带与话费', flow: 'fixed', category: '宽带话费', dayOfMonth: 1, note: '手机与宽带', interval: 'monthly', autoBook: false },
  { name: '视频会员', flow: 'fixed', category: '会员订阅', dayOfMonth: 5, note: '自动续费', interval: 'monthly', autoBook: false },
  { name: '音乐会员', flow: 'fixed', category: '会员订阅', dayOfMonth: 8, note: '自动续费', interval: 'monthly', autoBook: false },
  { name: '云盘会员', flow: 'fixed', category: '软件工具', dayOfMonth: 12, note: '网盘扩容', interval: 'monthly', autoBook: false },
  { name: '健身卡', flow: 'fixed', category: '运动健身', dayOfMonth: 1, note: '健身房月卡', interval: 'monthly', autoBook: false },
  { name: '停车月卡', flow: 'fixed', category: '停车', dayOfMonth: 1, note: '车位月租', interval: 'monthly', autoBook: false },
  { name: '商业保险', flow: 'fixed', category: '商业保险', dayOfMonth: 1, monthOfYear: 1, note: '年度保费', interval: 'yearly', autoBook: false },
  { name: '供暖费', flow: 'fixed', category: '供暖费', dayOfMonth: 15, monthOfYear: 11, note: '年度采暖', interval: 'yearly', autoBook: false },
]

export function suggestDefaultCategory(data: Ledger, flow: Flow, now = new Date()): string {
  if (flow === 'income') {
    // Pay is often recorded as its own type; count it as 工资 and take the most common recent category.
    const recent = data.entries.filter(item => item.flow === 'income' || item.flow === 'salary').slice(-20)
    const counts = new Map<string, { count: number; last: number }>()
    recent.forEach((item, index) => {
      const name = item.flow === 'salary' ? '工资' : item.category
      counts.set(name, { count: (counts.get(name)?.count ?? 0) + 1, last: index })
    })
    // Ties go to the one used most recently.
    const best = [...counts].sort((a, b) => b[1].count - a[1].count || b[1].last - a[1].last)[0]
    if (best) return best[0]
  }
  if (flow !== 'expense') {
    const recentSame = [...data.entries].reverse().find(item => item.flow === flow)?.category
    if (recentSame) return recentSame
    const fallback: Record<Flow, string> = {
      expense: '午餐', income: '工资', salary: '工资', refund: '退款', fixed: '房租',
      transfer: '账户转账', borrow: '亲友借款', lend: '借出周转', collect: '收回借款', adjust: '余额校准',
    }
    return fallback[flow]
  }
  const hour = now.getHours()
  if (hour >= 5 && hour < 10) return '早餐'
  if (hour >= 10 && hour < 14) return '午餐'
  if (hour >= 14 && hour < 17) return '咖啡'
  if (hour >= 17 && hour < 21) return '晚餐'
  return '夜宵'
}

export function frequentAmounts(data: Ledger, category: string, today: string, limit = 3): number[] {
  const from = moveDays(today, -90)
  const counts = new Map<number, { count: number; lastDate: string }>()
  for (const entry of data.entries) {
    if (entry.category !== category || entry.date < from || entry.date > today) continue
    const prev = counts.get(entry.cents)
    if (!prev) counts.set(entry.cents, { count: 1, lastDate: entry.date })
    else {
      prev.count++
      if (entry.date > prev.lastDate) prev.lastDate = entry.date
    }
  }
  return [...counts.entries()]
    .sort((a, b) => b[1].count - a[1].count || b[1].lastDate.localeCompare(a[1].lastDate) || a[0] - b[0])
    .slice(0, limit)
    .map(([cents]) => cents)
}

export type ParsedSentence = {
  flow: Flow
  cents: number
  category: string
  date: string
  note: string
  accountId?: string
  toAccountId?: string
  tags?: string[]
}

export function parseQuickSentence(raw: string, data: Ledger, today: string): ParsedSentence | null {
  let text = raw.trim()
  if (!text) return null

  const tags = extractTagsFromNote(text)
  if (tags.length) {
    text = text.replace(/#[\u4e00-\u9fa5A-Za-z0-9_-]{1,24}/g, ' ')
  }

  // English adds its own words; Chinese parsing is unchanged.
  const english = currentLocale() === 'en'
  let date = today
  if (english && /\byesterday\b/i.test(text)) { date = moveDays(today, -1); text = text.replace(/\byesterday\b/gi, ' ') }
  else if (english && /\btoday\b/i.test(text)) { text = text.replace(/\btoday\b/gi, ' ') }
  else if (text.includes('前天')) { date = moveDays(today, -2); text = text.replace(/前天/g, ' ') }
  else if (text.includes('昨天')) { date = moveDays(today, -1); text = text.replace(/昨天/g, ' ') }
  else if (text.includes('今天')) { date = today; text = text.replace(/今天/g, ' ') }
  else {
    const mdMatch = /(\d{1,2})[月/-](\d{1,2})日?/.exec(text)
    if (mdMatch) {
      const cand = `${today.slice(0, 4)}-${mdMatch[1].padStart(2, '0')}-${mdMatch[2].padStart(2, '0')}`
      if (Number.isFinite(day(cand)) && cand <= today) {
        date = cand
        text = text.replace(mdMatch[0], ' ')
      }
    }
  }

  let flow: Flow = 'expense'
  if (/工资|发薪/.test(text)) flow = 'salary'
  else if (/退款|退货|退回|退钱|价保/.test(text)) flow = 'refund'
  else if (/转账|转入|提现|还信用卡/.test(text)) flow = 'transfer'
  else if (/借入|借钱来/.test(text)) flow = 'borrow'
  else if (/借出|借给/.test(text)) flow = 'lend'
  else if (/收回|还我/.test(text)) flow = 'collect'
  else if (/固定|房租|物业|宽带/.test(text)) flow = 'fixed'
  else if (/收入|奖金|兼职|报销|红包|礼金|中奖/.test(text)) flow = 'income'
  else if (english) flow = englishFlow(text)

  const exprMatch = /(\d+(?:\.\d{1,2})?(?:\s*[+\-−－＋]\s*\d+(?:\.\d{1,2})?)*)\s*元?/.exec(text)
  if (!exprMatch) return null
  const cents = evaluateAmountExpression(exprMatch[1])
  if (cents === null) return null
  text = (text.slice(0, exprMatch.index) + ' ' + text.slice(exprMatch.index + exprMatch[0].length)).trim()

  const activeAccounts = [...(data.accounts ?? [])].filter(item => !item.archived).sort((a, b) => b.name.length - a.name.length)
  let accountId: string | undefined
  let toAccountId: string | undefined
  const foundAccounts: { id: string; name: string; pos: number }[] = []
  for (const acct of activeAccounts) {
    const idx = text.indexOf(acct.name)
    if (idx >= 0) {
      foundAccounts.push({ id: acct.id, name: acct.name, pos: idx })
      continue
    }
    // "微信" finds 微信零钱 and "银行卡" finds a debit card.
    const short = accountShortNames(acct).find(name => text.includes(name))
    if (short && !foundAccounts.some(found => found.id === acct.id)) {
      foundAccounts.push({ id: acct.id, name: short, pos: text.indexOf(short) })
      continue
    }
    // A preset account such as 支付宝 is typed by its English name.
    const shown = english ? t(acct.name) : acct.name
    const at = shown === acct.name ? -1 : text.toLowerCase().indexOf(shown.toLowerCase())
    if (at >= 0) foundAccounts.push({ id: acct.id, name: text.slice(at, at + shown.length), pos: at })
  }
  foundAccounts.sort((a, b) => a.pos - b.pos)
  if (foundAccounts.length) {
    accountId = foundAccounts[0].id
    if (flow === 'transfer' && foundAccounts.length >= 2 && foundAccounts[1].id !== accountId) {
      toAccountId = foundAccounts[1].id
    }
    for (const fa of foundAccounts) text = text.replace(fa.name, ' ')
  }

  const cleanText = text.replace(/[到转去向为从了元块，,。.\s]+/g, ' ').trim()
  const rule = matchMerchantRule(data, flow, cleanText || raw)
  const category = rule?.category || categoryFromHistory(data, flow, cleanText, today) || guessCategory(flow, cleanText, raw)
  const note = cleanText.slice(0, 120)

  return { flow, cents, category, date, note, accountId: accountId || rule?.accountId, toAccountId, ...(tags.length ? { tags } : {}) }
}

const kindShortNames: Partial<Record<string, string[]>> = { debit: ['银行卡', '借记卡'], cash: ['现金'], credit: ['信用卡'] }
/** Shorter names people type for an account: the name without 零钱 / 余额 / 卡 suffixes, and common names for its kind. */
function accountShortNames(account: { name: string; kind: string }) {
  const names = [account.name.replace(/(零钱|余额|钱包|账户|卡)$/, ''), ...(kindShortNames[account.kind] ?? [])]
  return [...new Set(names)].filter(name => name.length >= 2 && name !== account.name)
}

/** The category most often used in the last 90 days for an entry whose note appears in the text. */
function categoryFromHistory(data: Ledger, flow: Flow, text: string, today: string) {
  if (!text) return undefined
  const since = moveDays(today, -90)
  const counts = new Map<string, number>()
  for (const entry of data.entries) {
    const note = entry.note.trim()
    if (entry.flow !== flow || entry.date < since || note.length < 2 || !text.includes(note)) continue
    counts.set(entry.category, (counts.get(entry.category) ?? 0) + 1)
  }
  return [...counts].sort((a, b) => b[1] - a[1])[0]?.[0]
}

function englishFlow(text: string): Flow {
  if (/\b(salary|paycheck|payday|wages?)\b/i.test(text)) return 'salary'
  if (/\b(refund(ed)?|returned)\b/i.test(text)) return 'refund'
  if (/\btransfer(red)?\b/i.test(text)) return 'transfer'
  if (/\bborrow(ed)?\b/i.test(text)) return 'borrow'
  if (/\b(lend|lent)\b/i.test(text)) return 'lend'
  if (/\b(collect(ed)?|paid back)\b/i.test(text)) return 'collect'
  if (/\b(rent|utilities|broadband)\b/i.test(text)) return 'fixed'
  if (/\b(income|bonus|reimburse(d|ment)?)\b/i.test(text)) return 'income'
  return 'expense'
}

export function saveTemplate(data: Ledger, item: EntryTemplate) {
  const name = item.name.trim(), category = item.category.trim(), note = item.note.trim()
  if (!name || name.length > 60) throw Error(t('请填写模板名称'))
  if (!category || category.length > 60 || note.length > 120) throw Error(t('请检查分类与备注'))
  if (!Number.isSafeInteger(item.cents) || item.cents <= 0 || item.cents >= 1e13) throw Error(t('请输入有效金额'))
  const list = (data.templates ??= [])
  const record: EntryTemplate = { ...item, name, category, note, pinned: Boolean(item.pinned) }
  const index = list.findIndex(row => row.id === record.id)
  if (index < 0) list.push(record)
  else list[index] = record
}

export function deleteTemplate(data: Ledger, id: string) {
  data.templates = (data.templates ?? []).filter(item => item.id !== id)
}

export function applyTemplate(data: Ledger, templateId: string, today: string, entryId: string): Entry {
  const tpl = (data.templates ?? []).find(item => item.id === templateId)
  if (!tpl) throw Error(t('该快捷模板已移除'))
  const entry: Entry = {
    id: entryId,
    date: today,
    cents: tpl.cents,
    flow: tpl.flow,
    category: tpl.category,
    note: tpl.note || tpl.name,
    accountId: tpl.accountId,
  }
  saveEntry(data, entry, today)
  return entry
}

export function detectTemplateSuggestions(data: Ledger): Omit<EntryTemplate, 'id' | 'pinned'>[] {
  const existing = new Set((data.templates ?? []).map(item => `${item.flow}|${item.category}|${item.cents}`))
  const groups = new Map<string, { flow: Flow; category: string; cents: number; note: string; accountId?: string; count: number }>()
  for (const entry of data.entries) {
    if (entry.flow === 'adjust' || entry.flow === 'transfer' || entry.flow === 'salary') continue
    const key = `${entry.flow}|${entry.category}|${entry.cents}`
    if (existing.has(key)) continue
    const prev = groups.get(key)
    if (!prev) groups.set(key, { flow: entry.flow, category: entry.category, cents: entry.cents, note: entry.note, accountId: entry.accountId, count: 1 })
    else {
      prev.count++
      if (entry.note) prev.note = entry.note
      if (entry.accountId) prev.accountId = entry.accountId
    }
  }
  return [...groups.values()]
    .filter(item => item.count >= 3)
    .sort((a, b) => b.count - a.count)
    .slice(0, 4)
    .map(item => ({ name: item.note || item.category, flow: item.flow, cents: item.cents, category: item.category, note: item.note, accountId: item.accountId }))
}

export function learnMerchantRule(data: Ledger, keyword: string, flow: Flow, category: string, ruleId: string, accountId?: string): MerchantRule | null {
  const kw = keyword.trim().slice(0, 60)
  const cat = category.trim().slice(0, 60)
  if (kw.length < 2 || !cat) return null
  const list = (data.rules ??= [])
  const existing = list.find(item => item.keyword.toLowerCase() === kw.toLowerCase() && item.flow === flow)
  if (existing) {
    existing.category = cat
    if (accountId) existing.accountId = accountId
    existing.hits = Math.min(1000000, existing.hits + 1)
    return existing
  }
  const rule: MerchantRule = { id: ruleId, keyword: kw, flow, category: cat, accountId, hits: 1 }
  list.push(rule)
  return rule
}

export function matchMerchantRule(data: Ledger, flow: Flow, ...texts: string[]): MerchantRule | null {
  const rules = (data.rules ?? []).filter(item => item.flow === flow)
  if (!rules.length) return null
  const haystacks = texts.filter(Boolean).map(text => text.toLowerCase())
  const matched = rules
    .filter(rule => haystacks.some(text => text.includes(rule.keyword.toLowerCase())))
    .sort((a, b) => b.hits - a.hits || b.keyword.length - a.keyword.length)
  return matched[0] ?? null
}

export function deleteMerchantRule(data: Ledger, id: string) {
  data.rules = (data.rules ?? []).filter(item => item.id !== id)
}

export function enqueueInboxDraft(data: Ledger, draft: InboxDraft) {
  const list = (data.inbox ??= [])
  if (!list.some(item => item.id === draft.id)) list.push(draft)
}

export function confirmInboxDraft(data: Ledger, draftId: string, today: string, entryId: string, overrides?: { category?: string; accountId?: string }): Entry {
  const list = data.inbox ?? []
  const draft = list.find(item => item.id === draftId)
  if (!draft) throw Error(t('该待确认草稿已处理'))
  const entry: Entry = {
    id: entryId,
    date: draft.date <= today ? draft.date : today,
    cents: draft.cents,
    flow: draft.flow,
    category: overrides?.category?.trim() || draft.category,
    note: draft.note,
    accountId: overrides?.accountId ?? draft.accountId,
  }
  saveEntry(data, entry, today)
  data.inbox = list.filter(item => item.id !== draftId)
  return entry
}

export function confirmAllInbox(data: Ledger, today: string, newId: () => string): Entry[] {
  const drafts = [...(data.inbox ?? [])]
  const out: Entry[] = []
  for (const draft of drafts) {
    try {
      out.push(confirmInboxDraft(data, draft.id, today, newId()))
    } catch { /* skip invalid */ }
  }
  return out
}

export function dismissInboxDraft(data: Ledger, draftId: string) {
  data.inbox = (data.inbox ?? []).filter(item => item.id !== draftId)
}

export function detectRecurringCandidates(data: Ledger): { name: string; flow: Flow; category: string; cents: number; dayOfMonth: number; months: number }[] {
  const existingKeys = new Set((data.recurring ?? []).map(item => `${item.flow}|${item.category}`))
  const byCat = new Map<string, Entry[]>()
  for (const entry of data.entries) {
    if (entry.flow !== 'expense' && entry.flow !== 'fixed') continue
    const key = `${entry.flow}|${entry.category}`
    if (existingKeys.has(key)) continue
    const list = byCat.get(key) ?? []
    list.push(entry)
    byCat.set(key, list)
  }
  const results: { name: string; flow: Flow; category: string; cents: number; dayOfMonth: number; months: number }[] = []
  for (const [, list] of byCat) {
    const sorted = [...list].sort((a, b) => a.cents - b.cents)
    const median = sorted[Math.floor(sorted.length / 2)].cents
    const similar = list.filter(item => Math.abs(item.cents - median) <= Math.max(100, median * 0.05))
    const distinctMonths = new Set(similar.map(item => item.date.slice(0, 7)))
    if (distinctMonths.size < 3) continue
    const days = similar.map(item => Number(item.date.slice(8, 10))).sort((a, b) => a - b)
    const dayMedian = days[Math.floor(days.length / 2)]
    const closeDays = similar.filter(item => Math.abs(Number(item.date.slice(8, 10)) - dayMedian) <= 3)
    if (new Set(closeDays.map(item => item.date.slice(0, 7))).size >= 3) {
      const sample = similar[similar.length - 1]
      results.push({
        name: sample.note || sample.category,
        flow: sample.flow,
        category: sample.category,
        cents: median,
        dayOfMonth: dayMedian,
        months: distinctMonths.size,
      })
    }
  }
  return results
}

export function saveCategoryBudget(data: Ledger, item: CategoryBudget) {
  const category = item.category.trim()
  if (!category || category.length > 60) throw Error(t('请选择分类'))
  if (!/^\d{4}-\d{2}$/.test(item.month)) throw Error(t('月份无效'))
  if (!Number.isSafeInteger(item.limitCents) || item.limitCents <= 0 || item.limitCents >= 1e13) throw Error(t('请输入有效的预算限额'))
  const list = (data.categoryBudgets ??= [])
  const existing = list.findIndex(row => row.id === item.id || (row.month === item.month && row.category === category))
  const record: CategoryBudget = { ...item, category }
  if (existing < 0) list.push(record)
  else list[existing] = { ...record, id: list[existing].id }
}

export function deleteCategoryBudget(data: Ledger, id: string) {
  data.categoryBudgets = (data.categoryBudgets ?? []).filter(item => item.id !== id)
}

export function categoryBudgetStatus(data: Ledger, month: string, today: string) {
  const budgets = (data.categoryBudgets ?? []).filter(item => item.month === month)
  const spentByCategory = new Map<string, number>()
  for (const entry of data.entries) {
    if (!entry.date.startsWith(month) || entry.date > today) continue
    if (entry.reimburse === 'pending') continue
    if (entry.flow === 'expense' || entry.flow === 'fixed') {
      spentByCategory.set(entry.category, (spentByCategory.get(entry.category) ?? 0) + entry.cents)
    }
  }
  return budgets.map(item => {
    const spentCents = spentByCategory.get(item.category) ?? 0
    const ratio = item.limitCents > 0 ? Math.round((spentCents / item.limitCents) * 100) : 0
    const status: 'ok' | 'warn80' | 'over100' = spentCents > item.limitCents ? 'over100' : ratio >= 80 ? 'warn80' : 'ok'
    return { budget: item, spentCents, remainingCents: item.limitCents - spentCents, ratio, status }
  }).sort((a, b) => b.ratio - a.ratio)
}

export function suggestCategoryBudgetsFromLastMonth(data: Ledger, month: string): { category: string; limitCents: number }[] {
  const prevMonth = moveMonths(month + '-01', -1).slice(0, 7)
  const totals = new Map<string, number>()
  for (const entry of data.entries) {
    if (!entry.date.startsWith(prevMonth) || entry.reimburse === 'pending') continue
    if (entry.flow !== 'expense' && entry.flow !== 'fixed') continue
    totals.set(entry.category, (totals.get(entry.category) ?? 0) + entry.cents)
  }
  return [...totals.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 6)
    .map(([category, cents]) => ({ category, limitCents: Math.ceil(cents / 10000) * 10000 }))
}

export function applyOnboarding(
  data: Ledger,
  options: {
    personaIds: string[]
    salaryCents: number
    payday: number
    fixedCents: number
    savingCents: number
    createAccounts: boolean
    recurringIds?: string[]
  },
  today: string,
  newId: () => string,
) {
  const selected = PERSONAS.filter(p => options.personaIds.includes(p.id))
  if (selected.length) {
    data.preferences.persona = selected.map(p => p.id)
    const pinned = [...new Set(selected.flatMap(p => p.quickCategories))].slice(0, 8)
    data.preferences.pinnedCategories = pinned
    const commonHidden = selected.reduce<string[]>(
      (acc, p, idx) => (idx === 0 ? [...p.hiddenGroups] : acc.filter(g => (p.hiddenGroups as readonly string[]).includes(g))),
      [],
    )
    data.preferences.hiddenGroups = commonHidden.length ? commonHidden : undefined
  }
  if (options.createAccounts) {
    const existingIds = new Set((data.accounts ?? []).map(a => a.id))
    for (const acct of presetAccounts(today)) {
      if (!existingIds.has(acct.id)) saveAccount(data, acct)
    }
  }
  const month = today.slice(0, 7)
  saveMonthlyPlan(data, {
    id: month,
    opening: 0,
    fixed: Math.max(0, options.fixedCents),
    reserve: 0,
    salary: Math.max(0, options.salaryCents),
    payday: Math.min(31, Math.max(1, options.payday)),
    saving: Math.max(0, options.savingCents),
  }, today, false)

  if (options.recurringIds?.length && options.fixedCents > 0) {
    const matched = RECURRING_LIBRARY.filter(item => options.recurringIds!.includes(item.name))
    if (matched.length) {
      const share = Math.max(100, Math.round(options.fixedCents / matched.length))
      for (const tpl of matched) {
        // Names and notes are free text, so they are saved in the current language.
        const name = t(tpl.name)
        if ((data.recurring ?? []).some(r => r.name === tpl.name || r.name === name)) continue
        saveRecurring(data, { ...tpl, name, note: t(tpl.note), id: newId(), cents: share, enabled: true })
      }
    }
  }
  data.preferences.onboarded = true
}

export const CURRENCIES = [
  { code: 'CNY', label: t('人民币 (¥)'), symbol: '¥', defaultRate: 1 },
  { code: 'USD', label: t('美元 ($)'), symbol: '$', defaultRate: 7.25 },
  { code: 'HKD', label: t('港币 (HK$)'), symbol: 'HK$', defaultRate: 0.93 },
  { code: 'JPY', label: t('日元 (¥)'), symbol: 'JPY¥', defaultRate: 0.048 },
  { code: 'EUR', label: t('欧元 (€)'), symbol: '€', defaultRate: 7.85 },
  { code: 'GBP', label: t('英镑 (£)'), symbol: '£', defaultRate: 9.15 },
] as const

export function currencySymbol(code?: string): string {
  return CURRENCIES.find(c => c.code === code)?.symbol ?? '¥'
}

export function convertToBaseCents(originalCents: number, fromCurrency: string, prefs?: { currency?: string; exchangeRates?: Record<string, number> }): number {
  const base = prefs?.currency || 'CNY'
  if (!fromCurrency || fromCurrency === base) return originalCents
  const fromRate = prefs?.exchangeRates?.[fromCurrency] ?? CURRENCIES.find(c => c.code === fromCurrency)?.defaultRate ?? 1
  const baseRate = prefs?.exchangeRates?.[base] ?? CURRENCIES.find(c => c.code === base)?.defaultRate ?? 1
  if (baseRate <= 0) return originalCents
  return Math.max(1, Math.round(originalCents * (fromRate / baseRate)))
}

/** Rolls over prior-month positive cash surplus into next month's opening budget or a wish (idempotent). */
export function rolloverMonthSurplus(
  data: Ledger,
  fromMonth: string,
  toMonth: string,
  target: 'next_month' | 'wish',
  today: string,
  options?: { wishId?: string; forceCents?: number },
): { rolledCents: number; target: 'next_month' | 'wish'; alreadyRolled: boolean } {
  const markerId = `rollover-${fromMonth}`
  const history = data.preferences.monthRolloverHistory ?? []
  if (history.includes(fromMonth)) {
    return { rolledCents: 0, target, alreadyRolled: true }
  }
  const endOfFrom = moveDays(moveMonths(fromMonth + '-01', 1), -1)
  const refDate = endOfFrom < today ? endOfFrom : today
  const rows = data.entries.filter(e => e.date.startsWith(fromMonth) && e.date <= refDate)
  const entryMap = new Map(data.entries.map(e => [e.id, e]))
  const fromPlan = data.plans.find(p => p.id === fromMonth)
  const receipts = data.holdings
    .flatMap(h => h.receipts)
    .filter(r => r.date.startsWith(fromMonth) && r.date <= refDate)
    .reduce((s, r) => s + r.amount, 0)
  const inc = (fromPlan?.opening ?? 0)
    + rows.filter(e => e.flow === 'income' || e.flow === 'salary').reduce((s, e) => s + e.cents, 0)
    + receipts
  const exp = rows.filter(e => (e.flow === 'expense' || e.flow === 'fixed') && e.reimburse !== 'pending').reduce((s, e) => s + e.cents, 0)
    - rows.filter(e => e.flow === 'refund').reduce((s, e) => s + e.cents, 0)
  const wishReserved = data.wishes
    .flatMap(w => w.allocations)
    .filter(a => !a.excludeBudget && a.date.startsWith(fromMonth) && a.date <= refDate)
    .reduce((s, a) => s + a.cents, 0)
  const debtTransferPaid = (data.debts ?? [])
    .filter(d => d.kind !== 'credit' && d.kind !== 'credit_line')
    .reduce((sum, d) => sum + d.records
      .filter(r => r.date.startsWith(fromMonth) && r.date <= refDate && r.entryId)
      .reduce((s, r) => {
        const linked = entryMap.get(r.entryId!)
        if (!linked || linked.flow !== 'transfer') return s
        return s + (r.principalCents ?? linked.cents)
      }, 0), 0)
  const rolledCents = options?.forceCents ?? Math.max(0, inc - exp - wishReserved - debtTransferPaid)
  if (rolledCents <= 0) return { rolledCents: 0, target, alreadyRolled: false }

  if (target === 'wish') {
    const preferredWishId = options?.wishId || data.preferences.monthRolloverWishId
    const wish = data.wishes.find(w => (preferredWishId ? w.id === preferredWishId && w.status !== 'completed' : w.status !== 'completed'))
      ?? data.wishes.find(w => w.status !== 'completed')
    if (!wish) throw Error(t('没有可用于结转的可选心愿'))
    if (wish.allocations.some(a => a.id === markerId)) {
      return { rolledCents: 0, target, alreadyRolled: true }
    }
    // Prior-month surplus is outside the new month's budget, so mark excludeBudget to avoid deducting from this month.
    wish.allocations.push({ id: markerId, date: today, cents: rolledCents, excludeBudget: true })
  } else {
    const basePlan = data.plans.find(p => p.id === toMonth) ?? planFor(data, toMonth + '-01')
    const planDate = toMonth === today.slice(0, 7) ? today : toMonth + '-01'
    if (planDate.slice(0, 7) === today.slice(0, 7)) {
      saveMonthlyPlan(data, { ...basePlan, opening: basePlan.opening + rolledCents }, today, false)
    } else {
      data.plans = [...data.plans.filter(p => p.id !== toMonth), { ...basePlan, opening: basePlan.opening + rolledCents }]
    }
  }
  data.preferences.monthRolloverHistory = [...history, fromMonth]
  return { rolledCents, target, alreadyRolled: false }
}

/** Atomically renames or merges a category across entries, recurring templates, templates, rules, budgets and pinned list. */
export function renameOrMergeCategory(data: Ledger, fromCategory: string, toCategory: string): { updatedCount: number } {
  const from = fromCategory.trim()
  const to = toCategory.trim().slice(0, 60)
  if (!from || !to || from === to) throw Error(t('请提供不同的源分类和目标分类名称'))
  let updatedCount = 0
  for (const e of data.entries) {
    if (e.category === from) { e.category = to; updatedCount++ }
  }
  for (const r of data.recurring ?? []) {
    if (r.category === from) { r.category = to; updatedCount++ }
  }
  for (const template of data.templates ?? []) {
    if (template.category === from) { template.category = to; updatedCount++ }
  }
  for (const rule of data.rules ?? []) {
    if (rule.category === from) { rule.category = to; updatedCount++ }
  }
  if (data.categoryBudgets?.length) {
    const merged = new Map<string, CategoryBudget>()
    const deduped: CategoryBudget[] = []
    for (const b of data.categoryBudgets) {
      if (b.category === from) { b.category = to; updatedCount++ }
      const key = `${b.month}|${b.category}`
      const existing = merged.get(key)
      if (existing) {
        existing.limitCents = Math.min(1e13 - 1, existing.limitCents + b.limitCents)
      } else {
        merged.set(key, b)
        deduped.push(b)
      }
    }
    data.categoryBudgets = deduped
  }
  if (data.preferences.pinnedCategories?.includes(from)) {
    data.preferences.pinnedCategories = [...new Set(data.preferences.pinnedCategories.map(c => (c === from ? to : c)))]
  }
  return { updatedCount }
}

export type FilterPreset = { id: string; name: string; flow: string; query: string; category: string; accountId: string }
const filterStorageKey = 'morebit.ledger.filters.v1'

export function loadLedgerFilters(): { history: string[]; presets: FilterPreset[] } {
  try {
    if (typeof uni === 'undefined') return { history: [], presets: [] }
    const raw = uni.getStorageSync(filterStorageKey)
    if (!raw) return { history: [], presets: [] }
    const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw
    return {
      history: Array.isArray(parsed?.history) ? parsed.history.slice(0, 10) : [],
      presets: Array.isArray(parsed?.presets) ? parsed.presets.slice(0, 10) : [],
    }
  } catch {
    return { history: [], presets: [] }
  }
}

export function saveSearchHistory(term: string) {
  const clean = term.trim()
  if (!clean || typeof uni === 'undefined') return
  const state = loadLedgerFilters()
  state.history = [clean, ...state.history.filter(x => x !== clean)].slice(0, 8)
  uni.setStorageSync(filterStorageKey, JSON.stringify(state))
}

export function saveFilterPreset(preset: FilterPreset) {
  if (typeof uni === 'undefined') return
  const state = loadLedgerFilters()
  state.presets = [preset, ...state.presets.filter(p => p.id !== preset.id)].slice(0, 8)
  uni.setStorageSync(filterStorageKey, JSON.stringify(state))
}

export function deleteFilterPreset(id: string) {
  if (typeof uni === 'undefined') return
  const state = loadLedgerFilters()
  state.presets = state.presets.filter(p => p.id !== id)
  uni.setStorageSync(filterStorageKey, JSON.stringify(state))
}
