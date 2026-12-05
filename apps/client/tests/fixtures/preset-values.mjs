// Stored values that come from presets. They stay Chinese in the ledger and are shown through t(),
// so each one needs an English name.
import { adjustCategories, categoryGroups, debtFlowCategories, groupsFor, incomeCategories, refundCategories, transferCategories } from '../../src/domain/categories.ts'
import { accountKinds, banks, bases, certificates, debtKinds, kinds, renewals, repayMethods } from '../../src/domain/finance.ts'
import { flowLabels } from '../../src/domain/bookkeeping.ts'
import { ASSET_CATEGORIES, ASSET_PRESETS } from '../../src/domain/holdings.ts'
import { RECURRING_LIBRARY } from '../../src/domain/convenience.ts'
import { defaultCreditAccount, presetAccounts } from '../../src/domain/accounts.ts'

const flows = ['expense', 'fixed', 'income', 'salary', 'refund', 'transfer', 'borrow', 'lend', 'collect', 'adjust']

export function presetValues() {
  const values = [
    ...Object.keys(categoryGroups), ...Object.values(categoryGroups).flat(),
    ...incomeCategories, ...refundCategories, ...transferCategories, ...debtFlowCategories, ...adjustCategories,
    ...flows.flatMap(flow => Object.keys(groupsFor(flow))), '自定义',
    ...Object.values(flowLabels),
    ...Object.values(kinds), ...banks, ...certificates, ...renewals, ...bases,
    ...Object.values(accountKinds), ...Object.values(repayMethods), ...Object.values(debtKinds),
    ...ASSET_PRESETS.flatMap(item => [item.name, item.institution, item.certificate]), ...ASSET_CATEGORIES.map(item => item.name),
    ...RECURRING_LIBRARY.flatMap(item => [item.name, item.category, item.note]),
    ...presetAccounts('2026-01-01').map(item => item.name), defaultCreditAccount('2026-01-01').name,
    // Categories the app writes itself, and transaction filters.
    '买入资产', '资产收益', '我的生活账本', '全部', '收入', '支出', '退款', '转账/借贷',
  ]
  return [...new Set(values.filter(Boolean))]
}
