import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import en from '../src/locale/en/index.ts'
import { t, monthDay, yearMonth, weekday, switchLocale } from '../src/domain/i18n.ts'
import { presetValues } from './fixtures/preset-values.mjs'
import { loopValues } from './fixtures/loop-values.mjs'
import { nativeMessages } from './fixtures/native-messages.mjs'
import { adjustCategories, categoryGroups, categoryKey, debtFlowCategories, incomeCategories, refundCategories, transferCategories } from '../src/domain/categories.ts'
import { parseQuickSentence } from '../src/domain/convenience.ts'
import { emptyLedger } from '../src/domain/finance.ts'
import { presetAccounts } from '../src/domain/accounts.ts'

const src = new URL('../src/', import.meta.url).pathname.replace(/^\/(\w:)/, '$1')
const han = /[\u3400-\u9fff]/
function sources(dir = src) {
  return readdirSync(dir).flatMap(name => {
    const path = join(dir, name)
    if (statSync(path).isDirectory()) return name === 'locale' || name === 'static' ? [] : sources(path)
    return /\.(vue|ts)$/.test(name) && name !== 'i18n.ts' ? [path] : []
  })
}
const unescape = text => text.replace(/\\(['"\\n])/g, (_, c) => c === 'n' ? '\n' : c)
const placeholders = text => [...text.matchAll(/\{(\w+)\}/g)].map(m => m[1]).sort()

test('中文界面原样显示，未翻译的文字回退为中文，参数两种语言都替换', () => {
  assert.equal(t('余点'), '余点')
  assert.equal(t('已自动入账 {bookedCount} 笔到期周期账单', { bookedCount: 2 }), '已自动入账 2 笔到期周期账单')
  assert.equal(t('没有翻译的句子'), '没有翻译的句子')
  assert.equal(t(undefined), '')
  assert.equal(monthDay('2026-12-04'), '12 月 4 日'); assert.equal(yearMonth('2026-02'), '2026 年 2 月'); assert.equal(weekday('2026-12-05'), '周六')
})

test('英文界面翻译词条和预设值，自填的文字原样显示', () => {
  switchLocale('en')
  try {
    assert.equal(t('余点'), 'MoreBit')
    assert.equal(t('午餐'), 'Lunch')
    assert.equal(t('招商银行'), 'China Merchants Bank')
    assert.equal(t('楼下面馆'), '楼下面馆')
    assert.equal(t('constructor'), 'constructor')
    assert.equal(t('{modelValue} / {pages} 页 · 共 {total} 项', { modelValue: 2, pages: 3, total: 41 }), 'Page 2 of 3 · 41 items')
    assert.equal(monthDay('2026-12-04'), 'Dec 4'); assert.equal(yearMonth('2026-02'), 'Feb 2026'); assert.equal(weekday('2026-12-05'), 'Sat')
  } finally { switchLocale('zh-CN') }
})

test('英文词条覆盖界面里所有 t() 文字，并保留同样的参数', () => {
  const keys = new Map()
  for (const file of sources()) {
    const text = readFileSync(file, 'utf8')
    for (const m of text.matchAll(/\bt\(\s*'((?:[^'\\\n]|\\.)*)'/g)) keys.set(unescape(m[1]), file.slice(src.length))
  }
  const missing = [...keys].filter(([key]) => han.test(key) && !en[key]).map(([key, file]) => `${file}: ${key}`)
  assert.deepEqual(missing, [], '缺少英文：\n' + missing.join('\n'))
  for (const [key, value] of Object.entries(en)) {
    for (const form of value.split('||')) assert.deepEqual(placeholders(form), placeholders(key), `参数不一致：${key} → ${value}`)
    if (key !== '简体中文') assert.ok(!han.test(value), `英文里仍有中文：${key} → ${value}`)
  }
})

test('预设的分类、类型、机构和页面里列出的选项都有英文名', () => {
  const missing = [...presetValues(), ...loopValues()].filter(value => han.test(value) && !en[value])
  assert.deepEqual([...new Set(missing)], [])
})

test('英文分类名互不重复，输入英文名能存回原来的分类', () => {
  const stored = [...new Set([...Object.keys(categoryGroups), ...Object.values(categoryGroups).flat(), ...incomeCategories, ...refundCategories, ...transferCategories, ...debtFlowCategories, ...adjustCategories])]
  assert.equal(categoryKey('Lunch'), 'Lunch')
  switchLocale('en')
  try {
    for (const name of stored) assert.equal(categoryKey(t(name)), name, `${name} → ${t(name)}`)
    assert.equal(categoryKey('Bubble tea run'), 'Bubble tea run')
  } finally { switchLocale('zh-CN') }
})

test('英文一句话记账能认出分类、日期、收支类型和预设账户', () => {
  const data = emptyLedger()
  data.accounts = presetAccounts('2026-12-05')
  const today = '2026-12-05'
  assert.equal(parseQuickSentence('taxi 32.5', data, today).category, '其他')
  switchLocale('en')
  try {
    const taxi = parseQuickSentence('taxi 32.5', data, today)
    assert.deepEqual([taxi.category, taxi.cents, taxi.date, taxi.flow], ['打车', 3250, today, 'expense'])
    const coffee = parseQuickSentence('yesterday coffee 18 alipay', data, today)
    assert.deepEqual([coffee.category, coffee.date, coffee.accountId], ['咖啡', '2026-12-04', 'acct-ali'])
    assert.equal(parseQuickSentence('metro 4', data, today).category, '地铁公交')
    assert.equal(parseQuickSentence('car wash 60', data, today).category, '洗车')
    const pay = parseQuickSentence('salary 15000', data, today)
    assert.deepEqual([pay.flow, pay.category], ['salary', '工资'])
    assert.equal(parseQuickSentence('午饭 28', data, today).category, '午餐')
  } finally { switchLocale('zh-CN') }
})

test('桌面端返回的提示都有英文', () => {
  assert.deepEqual(nativeMessages().filter(message => !en[message]), [])
})
