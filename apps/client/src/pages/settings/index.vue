<script setup lang="ts">
import { currentLocale, localeSetting, saveLocale, t, type LocaleSetting } from '../../domain/i18n'
import { computed, ref } from 'vue'
import { onLoad } from '@dcloudio/uni-app'
// #ifdef H5
import { h } from 'vue'
// #endif
import PageShell from '../../components/PageShell.vue'
import SwitchField from '../../components/SwitchField.vue'
import ListPager from '../../components/ListPager.vue'
import { financeHomeModules, go, notify } from '../../domain/navigation'
import { appearance, setTheme, themeMode, type ThemeMode } from '../../domain/appearance'
import { remindersEnabled, requestNotificationPermission, sendLocalReminders, setRemindersEnabled } from '../../domain/notifications'
import { isDesktop } from '../../domain/webdav-transport'
import { isHttpDav } from '../../domain/webdav'
import type { Flow } from '../../domain/finance'
import { categoryGroups } from '../../domain/categories'
import { CURRENCIES, deleteMerchantRule, learnMerchantRule, renameOrMergeCategory } from '../../domain/convenience'
import { categoryKey } from '../../domain/categories'
import { clearAppPin, hasAppPin, setAppPin } from '../../domain/applock'
import {
  exportLedgerJson,
  exportTransactionsCsv,
  importBillRows,
  parseBillCsv,
  parseLedgerBackup,
  type BillSource,
} from '../../domain/backup'
import {
  activeProfileId,
  activeProfileName,
  busy,
  connect,
  createLedgerProfile,
  deleteLedgerProfile,
  device,
  disconnect,
  edit,
  formatMoney,
  ledger,
  ledgerProfiles,
  renameLedgerProfile,
  replaceLedger,
  resolveConflict,
  storageStats,
  storageWarning,
  switchLedgerProfile,
  sync,
  syncPending,
  syncConflicts,
  syncMessage,
  syncStatus,
  today,
  uuid,
} from '../../domain/store'

// Language names stay in their own language so either one can be found.
const languageOptions: { id: LocaleSetting; label: string }[] = [{ id: 'system', label: t('跟随系统') }, { id: 'zh-CN', label: '简体中文' }, { id: 'en', label: 'English' }]
const languageTitle = currentLocale() === 'en' ? 'Language · 语言' : '语言 · Language'
function chooseLocale(next: LocaleSetting) {
  if (next === localeSetting) return
  if (!saveLocale(next)) { notify(t('语言设置无法保存，请检查设备空间')); return }
  // Labels built at startup (menus, presets) pick up the new language after a reload.
  // #ifdef H5
  location.reload()
  // #endif
  // #ifndef H5
  uni.reLaunch({ url: '/pages/settings/index' })
  // #endif
}

const tab = ref<'preferences' | 'sync' | 'backup'>('preferences')
const preferenceOpen=ref(false), categoryOpen=ref(false)
onLoad(options=>{if(options?.tab==='backup'||options?.tab==='sync')tab.value=options.tab})
const plainMoney = (cents: number) => formatMoney(cents, false)
const meLinks = computed(() => [
  { id: 'accounts', label: t('账户'), icon: 'wallet', tone: 'green' }, { id: 'assets', label: t('资产'), icon: 'trending-up', tone: 'blue' },
  { id: 'earnings', label: t('收益'), icon: 'hand-coins', tone: 'gold' }, { id: 'payments', label: t('付息'), icon: 'calendar-check', tone: 'blue' },
  { id: 'debts', label: t('还款'), icon: 'credit-card', tone: 'violet' }, { id: 'budget', label: t('预算'), icon: 'target', tone: 'green' },
  { id: 'statistics', label: t('统计'), icon: 'chart-pie', tone: 'coral' },
  { id: 'wishes', label: t('心愿'), icon: 'wishes', tone: 'coral' },
])
const newProfileName = ref('')
const renameProfileOpen = ref(false)
const renameProfileValue = ref('')
const ratesOpen = ref(false)
const rulesOpen = ref(false)
const rateDrafts = ref<Record<string, string>>({})
const defaultFlow = computed(() => ledger.value.preferences.defaultFlow ?? 'expense')
const learnedRules = computed(() => [...(ledger.value.rules ?? [])].sort((a, b) => b.hits - a.hits))
const davProtocol = ref<'v1' | 'v2'>(device.connection?.protocol ?? 'v1')
const pinEnabled = ref(hasAppPin())
const newPin = ref('')
const oldPin = ref('')
const address = ref(device.connection?.server || ''), account = ref(device.connection?.account || ''), password = ref('')
const remember = ref(device.connection?.remember ?? isDesktop()), waiting = ref(false), error = ref(''), modifying = ref(false), conflictPage = ref(1)
const davEncrypted = ref(Boolean(device.connection?.encrypted)), davPassphrase = ref('')
const connected = computed(() => !!device.connection?.enabled)
const usingHttpDav = computed(() => isHttpDav(connected.value && !modifying.value ? (device.connection?.server || '') : address.value))
const pending = computed(() => Object.keys(syncPending.value).length)
const conflicts = computed(() => Object.entries(syncConflicts.value))
const lastSync = computed(() => device.lastSync ? new Date(device.lastSync).toLocaleString(currentLocale() === 'en' ? 'en-US' : 'zh-CN', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }) : t('尚未同步'))
const themes: { id: ThemeMode; label: string; description: string }[] = [
  { id: 'system', label: t('跟随系统'), description: t('随设备自动调整') },
  { id: 'light', label: t('浅色'), description: t('清晰、明亮') },
  { id: 'dark', label: t('深色'), description: t('柔和的夜间显示') },
]

const privacyMode = computed(() => Boolean(ledger.value.preferences.privacyMode))
const redIn = computed(() => ledger.value.preferences.colorScheme === 'red_in')
const afterSave = computed(() => ledger.value.preferences.afterSave ?? 'back')
const budgetMode = computed(() => ledger.value.preferences.mode)
const startPage = computed(() => ledger.value.preferences.startPage ?? 'overview')
const baseCurrency = computed(() => ledger.value.preferences.currency ?? 'CNY')
const activeAccounts = computed(() => [...(ledger.value.accounts ?? [])].filter(a => !a.archived).sort((a, b) => a.order - b.order))
const homeModuleLabels: Record<string, string> = { actions: t('快捷操作'), pending: t('本月待办'), bottom: t('流水与资产') }
const homeModules = computed(() => financeHomeModules(ledger.value.preferences.homeModules))
const hiddenGroups = computed(() => ledger.value.preferences.hiddenGroups ?? [])
const groupNames = Object.keys(categoryGroups)

function setBudgetMode(m: 'cash' | 'spread') {
  edit(data => { data.preferences.mode = m })
}
function setStartPage(p: 'overview' | 'entry') {
  edit(data => { data.preferences.startPage = p })
}
function setBaseCurrency(code: string) {
  edit(data => { data.preferences.currency = code })
}
function setDefaultFlow(f: Flow) {
  edit(data => { data.preferences.defaultFlow = f })
}
function toggleRatesEditor() {
  ratesOpen.value = !ratesOpen.value
  if (ratesOpen.value) {
    const next: Record<string, string> = {}
    for (const c of CURRENCIES) {
      if (c.code === 'CNY') continue
      const custom = ledger.value.preferences.exchangeRates?.[c.code]
      next[c.code] = String(custom ?? c.defaultRate)
    }
    rateDrafts.value = next
  }
}
function saveExchangeRates() {
  const next: Record<string, number> = {}
  for (const c of CURRENCIES) {
    if (c.code === 'CNY') continue
    const raw = (rateDrafts.value[c.code] ?? '').trim()
    if (!raw) continue
    const val = Number(raw)
    if (!Number.isFinite(val) || val < 0.0001 || val > 100000) {
      notify(t('{code} 汇率应为 0.0001 至 100000 之间的数字', { code: c.code }))
      return
    }
    next[c.code] = val
  }
  edit(data => {
    data.preferences.exchangeRates = Object.keys(next).length ? next : undefined
  })
  ratesOpen.value = false
  notify(t('已更新外币汇率'))
}
function resetExchangeRates() {
  edit(data => { data.preferences.exchangeRates = undefined })
  ratesOpen.value = false
  notify(t('已恢复默认参考汇率'))
}
function removeMerchantRule(id: string) {
  edit(data => deleteMerchantRule(data, id))
  notify(t('已删除该商户归类规则'))
}
function startRenameProfile() {
  renameProfileValue.value = activeProfileName.value
  renameProfileOpen.value = !renameProfileOpen.value
}
function submitRenameProfile() {
  try {
    renameLedgerProfile(activeProfileId.value, renameProfileValue.value)
    renameProfileOpen.value = false
    notify(t('账本名称已更新'))
  } catch (err) {
    notify((err as Error).message)
  }
}
function setDefaultAccount(aid: string) {
  edit(data => { data.preferences.defaultAccountId = aid || undefined })
}
function toggleHomeModule(mod: string) {
  edit(data => {
    const cur = financeHomeModules(data.preferences.homeModules)
    data.preferences.homeModules = cur.includes(mod) ? cur.filter(x => x !== mod) : [...cur, mod]
  })
}
function moveHomeModuleUp(mod: string) {
  edit(data => {
    const cur = financeHomeModules(data.preferences.homeModules)
    const idx = cur.indexOf(mod)
    if (idx > 0) { [cur[idx - 1], cur[idx]] = [cur[idx], cur[idx - 1]] }
    data.preferences.homeModules = cur
  })
}
async function enablePin() {
  try {
    await setAppPin(newPin.value)
    pinEnabled.value = true; newPin.value = ''
    notify(t('已启用本机数字应用锁'))
  } catch (err) {
    notify((err as Error).message)
  }
}
function disablePin() {
  try {
    clearAppPin(oldPin.value)
    pinEnabled.value = false; oldPin.value = ''
    notify(t('已关闭应用锁'))
  } catch (err) {
    notify((err as Error).message)
  }
}

function setPrivacyMode(value: boolean) {
  edit(data => { data.preferences.privacyMode = value })
}
function setAfterSave(next: 'back' | 'stay' | 'overview') {
  edit(data => { data.preferences.afterSave = next })
}
function setColorScheme(mode: 'green_in' | 'red_in') {
  edit(data => { data.preferences.colorScheme = mode })
}
const mergeFrom = ref(''), mergeTo = ref('')
async function mergeCategories() {
  const from = categoryKey(mergeFrom.value).trim(), to = categoryKey(mergeTo.value).trim()
  if (!from || !to || from === to) return
  const count = ledger.value.entries.filter(entry => entry.category === from).length
  const { confirm } = await uni.showModal({ title: t('批量更新分类'), content: t('把「{from}」的 {count} 笔记录改为「{to}」？', { from: t(from), count, to: t(to) }), confirmText: t('批量更新') })
  if (!confirm) return
  try {
    let updated = 0
    edit(data => { updated = renameOrMergeCategory(data, from, to).updatedCount })
    mergeFrom.value = ''; mergeTo.value = ''
    notify(t('已合并/重命名分类，同步更新 {cnt} 条记录', { cnt: updated }))
  } catch (problem) {
    notify((problem as Error).message)
  }
}
function toggleHiddenGroup(name: string) {
  edit(data => {
    const prev = data.preferences.hiddenGroups ?? []
    data.preferences.hiddenGroups = prev.includes(name) ? prev.filter(g => g !== name) : [...prev, name]
  })
}
function reopenOnboarding() {
  edit(data => { data.preferences.onboarded = false })
  go('overview')
}
async function handleSwitchProfile(id: string) {
  try {
    await switchLedgerProfile(id)
    notify(t('已切换账本'))
  } catch (err) {
    notify((err as Error).message)
  }
}
async function handleCreateProfile() {
  try {
    const p = await createLedgerProfile(newProfileName.value)
    newProfileName.value = ''
    notify(t('已新建并切换到账本：{name}', { name: t(p.name) }))
  } catch (err) {
    notify((err as Error).message)
  }
}
async function handleDeleteProfile(id: string) {
  const name = ledgerProfiles.value.find(profile => profile.id === id)?.name
  if (!name) return
  const { confirm } = await uni.showModal({ title: t('删除账本'), content: t('确定删除「{name}」及其本机数据吗？', { name: t(name) }), confirmText: t('删除') })
  if (!confirm) return
  try {
    await deleteLedgerProfile(id)
    notify(t('已删除账本档案'))
  } catch (err) {
    notify((err as Error).message)
  }
}

function describe(value: any) {
  if (value === null) return t('已删除')
  if (typeof value !== 'object') return String(value)
  return [t(value.name || value.note || value.category) || value.id, typeof value.cents === 'number' ? t('{0} 元', { '0': (value.cents / 100).toFixed(2) }) : '', value.date || value.start || ''].filter(Boolean).join(' · ')
}

async function auth() {
  if (waiting.value || busy.value) return
  waiting.value = true; error.value = ''
  try {
    await connect(address.value, account.value, password.value, remember.value, davEncrypted.value, davPassphrase.value, davProtocol.value)
    password.value = ''; davPassphrase.value = ''; modifying.value = false
  }
  catch (problem) { error.value = (problem as Error).message }
  finally { waiting.value = false }
}

async function syncNow() {
  error.value = ''
  try { await sync() } catch (problem) { error.value = (problem as Error).message }
}

async function unlink() {
  error.value = ''
  try { await disconnect(); password.value = ''; davPassphrase.value = ''; modifying.value = false }
  catch (problem) { error.value = (problem as Error).message }
}

const sourceLabels: Record<BillSource, string> = {
  wechat: t('微信支付'),
  alipay: t('支付宝'),
  generic: t('通用 CSV'),
}

const csvRaw = ref('')
const csvMessage = ref('')
const backupRaw = ref('')
const backupMessage = ref('')

const csvState = computed(() => {
  const raw = csvRaw.value.trim()
  if (!raw) return { preview: null, error: '' }
  try {
    return { preview: parseBillCsv(csvRaw.value, today.value, ledger.value.rules, ledger.value.accounts), error: '' }
  } catch (problem) {
    return { preview: null, error: (problem as Error).message }
  }
})

const backupState = computed(() => {
  const raw = backupRaw.value.trim()
  if (!raw) return { ledger: null, error: '' }
  try {
    return { ledger: parseLedgerBackup(raw), error: '' }
  } catch (problem) {
    return { ledger: null, error: (problem as Error).message }
  }
})

function deliverExport(content: string, filename: string, mime: string, label: string) {
  // #ifdef H5
  try {
    const blob = new Blob([content], { type: mime })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = filename
    document.body.appendChild(link)
    link.click()
    link.remove()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
    notify(t('已导出{label}', { label: label }))
    return
  } catch { /* fall back to clipboard */ }
  // #endif
  uni.setClipboardData({
    data: content,
    success: () => notify(t('{label}已复制到剪贴板', { label: label })),
  })
}

function exportJsonBackup() {
  const json = exportLedgerJson(ledger.value)
  deliverExport(json, `morebit-backup-${today.value}.json`, 'application/json;charset=utf-8', t('整本 JSON 备份'))
}

function exportAllCsv() {
  const csv = exportTransactionsCsv(ledger.value)
  const withBom = csv.startsWith('\uFEFF') ? csv : '\uFEFF' + csv
  deliverExport(withBom, `morebit-transactions-${today.value}.csv`, 'text/csv;charset=utf-8', t('全部流水 CSV'))
}

function exportMonthCsv() {
  const month = today.value.slice(0, 7)
  const csv = exportTransactionsCsv(ledger.value, month)
  const withBom = csv.startsWith('\uFEFF') ? csv : '\uFEFF' + csv
  deliverExport(withBom, `morebit-transactions-${month}.csv`, 'text/csv;charset=utf-8', t('本月流水 CSV'))
}

// #ifdef H5
function decodeGb18030(buffer: ArrayBuffer): string {
  try { return new TextDecoder('gb18030').decode(buffer) }
  catch { return new TextDecoder('gbk').decode(buffer) }
}

function readTextSmart(file: File, onLoaded: (content: string) => void) {
  const reader = new FileReader()
  reader.onload = () => {
    const text = String(reader.result ?? '')
    if (text.includes('\uFFFD')) {
      const gbReader = new FileReader()
      gbReader.onload = () => {
        if (gbReader.result instanceof ArrayBuffer) onLoaded(decodeGb18030(gbReader.result))
        else onLoaded(text)
      }
      gbReader.onerror = () => onLoaded(text)
      gbReader.readAsArrayBuffer(file)
      return
    }
    onLoaded(text)
  }
  reader.onerror = () => notify(t('文件读取失败，请重试或直接粘贴文本'))
  reader.readAsText(file, 'UTF-8')
}

function onCsvFileChange(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file) return
  csvMessage.value = ''
  readTextSmart(file, content => { csvRaw.value = content })
}

function onCsvDrop(event: DragEvent) {
  const file = event.dataTransfer?.files?.[0]
  if (!file) return
  csvMessage.value = ''
  readTextSmart(file, content => { csvRaw.value = content })
}

function onJsonFileChange(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file) return
  backupMessage.value = ''
  readTextSmart(file, content => { backupRaw.value = content })
}

const CsvFileInput = () => h('input', {
  id: 'morebit-csv-picker',
  type: 'file',
  accept: '.csv,text/csv,text/plain',
  style: 'display:none',
  'aria-label': t('选择 CSV 账单文件'),
  onChange: onCsvFileChange,
})

const JsonFileInput = () => h('input', {
  id: 'morebit-json-picker',
  type: 'file',
  accept: '.json,application/json',
  style: 'display:none',
  'aria-label': t('选择 JSON 备份文件'),
  onChange: onJsonFileChange,
})

function pickCsvFile() {
  (document.getElementById('morebit-csv-picker') as HTMLInputElement | null)?.click()
}

function pickJsonFile() {
  (document.getElementById('morebit-json-picker') as HTMLInputElement | null)?.click()
}
// #endif

function confirmCsvImport() {
  const preview = csvState.value.preview
  if (!preview || !preview.rows.length) return
  try {
    let result = { added: 0, duplicates: 0, invalid: 0 }
    edit(data => {
      result = importBillRows(data, preview.rows, today.value, uuid)
      for (const row of preview.rows) {
        const kw = row.note.split(' · ')[0]?.trim()
        if (kw && !row.category.startsWith('其他')) {
          learnMerchantRule(data, kw, row.flow, row.category, uuid())
        }
      }
    })
    csvRaw.value = ''
    const parts = [t('已导入 {added} 笔流水', { added: result.added })]
    if (result.duplicates) parts.push(t('自动跳过重复 {duplicates} 笔', { duplicates: result.duplicates }))
    if (result.invalid) parts.push(t('忽略无效 {invalid} 笔', { invalid: result.invalid }))
    csvMessage.value = parts.join(currentLocale() === 'en' ? '; ' : '，')
    notify(t('已导入 {added} 笔账单', { added: result.added }))
  } catch (problem) {
    csvMessage.value = (problem as Error).message
  }
}

function confirmRestoreBackup() {
  const parsed = backupState.value.ledger
  if (!parsed) return
  try {
    replaceLedger(parsed)
    backupRaw.value = ''
    backupMessage.value = t('已从备份恢复本机账本')
    notify(t('已恢复本机账本'))
  } catch (problem) {
    backupMessage.value = (problem as Error).message
  }
}

async function toggleReminders(next: boolean) {
  if (!next) {
    setRemindersEnabled(false)
    notify(t('已关闭本地到期提醒'))
    return
  }
  const perm = await requestNotificationPermission()
  if (perm === 'denied') {
    setRemindersEnabled(false)
    notify(t('系统未授予通知权限，请在浏览器或系统设置中开启'))
    return
  }
  setRemindersEnabled(true)
  sendLocalReminders(ledger.value, today.value)
  notify(perm === 'unsupported' ? t('已开启应用内到期提醒（当前环境不支持系统通知）') : t('已开启本地到期与还款提醒'))
}
</script>
<template>
  <PageShell :title="t('我的')" active="settings">
    <view class="settings-width">
      <view class="me-hub">
        <view class="me-card">
          <image class="me-logo" src="/static/art/logo.png" mode="aspectFill"/>
          <view class="grow"><text class="me-name">{{t(activeProfileName)}}</text><text class="meta">{{t('{length} 笔记录 · {syncStatus}', { length: ledger.entries.length, syncStatus: syncStatus })}}</text></view>
          <button class="secondary compact-btn" @click="tab='sync'">{{t('同步')}}</button>
        </view>
        <view class="me-grid">
          <button v-for="link in meLinks" :key="link.id" class="me-link" @click="go(link.id)"><view class="me-link-icon" :class="link.tone"><AppIcon :src="'/static/ui/'+link.icon+'.svg'"/></view><text>{{link.label}}</text></button>
        </view>
      </view>
      <view class="seg settings-tabs" :aria-label="t('设置分类')">
        <button class="chip" :class="{on:tab==='preferences'}" :aria-pressed="tab==='preferences'" @click="tab='preferences'">{{t('偏好设置')}}</button>
        <button class="chip" :class="{on:tab==='sync'}" :aria-pressed="tab==='sync'" @click="tab='sync'">{{t('数据同步')}}<text v-if="conflicts.length" class="settings-count">{{conflicts.length}}</text></button>
        <button class="chip" :class="{on:tab==='backup'}" :aria-pressed="tab==='backup'" @click="tab='backup'">{{t('备份与导入')}}</button>
      </view>
      <view v-if="tab==='preferences'" class="panel">
        <view class="section-title"><text>{{languageTitle}}</text></view>
        <view class="line language-options"><button v-for="option in languageOptions" :key="option.id" class="chip" :class="{on:localeSetting===option.id}" :aria-pressed="localeSetting===option.id" @click="chooseLocale(option.id)">{{option.label}}</button></view>
        <view class="section-title"><text>{{t('外观主题')}}</text><text class="meta">{{t('当前{0}', { '0': (appearance==='dark'?t('深色'):t('浅色')) })}}</text></view>
        <view class="theme-options">
          <button v-for="option in themes" :key="option.id" class="theme-option" :class="{selected:themeMode===option.id}" :aria-pressed="themeMode===option.id" @click="setTheme(option.id)">
            <view class="theme-preview" :class="'preview-'+option.id" aria-hidden="true"><view class="preview-sidebar"/><view class="preview-content"><view/><view/></view></view>
            <text class="strong">{{option.label}}</text><text class="meta">{{option.description}}</text>
          </button>
        </view>
        <text class="meta theme-note">{{t('主题只改变这台设备的显示；以下记账与界面偏好将随账本同步。')}}</text>
        <view class="block pref-stack">
          <SwitchField :model-value="privacyMode" :label="t('隐藏账本金额')" :tip="t('隐藏页面上的金额和资产曲线，原始记录及导出文件不变。')" @update:model-value="setPrivacyMode" />
          <SwitchField :model-value="remindersEnabled" :label="t('到期与还款提醒')" :tip="t('打开应用时检查近期事项；不会自动还款或处理到期资产。')" @update:model-value="toggleReminders" />
          <view class="field">
            <text class="field-label">{{t('收支颜色习惯')}}</text>
            <view class="choices">
              <button class="chip" :class="{on: !redIn}" @click="setColorScheme('green_in')">{{t('绿进红出（默认）')}}</button>
              <button class="chip" :class="{on: redIn}" @click="setColorScheme('red_in')">{{t('红进绿出')}}</button>
            </view>
          </view>
          <button class="text-btn" :aria-expanded="preferenceOpen" @click="preferenceOpen=!preferenceOpen">{{preferenceOpen?t('收起记账与首页偏好'):t('记账与首页偏好 · 默认账户、预算和币种')}}</button>
          <template v-if="preferenceOpen">
          <view class="field">
            <text class="field-label">{{t('默认预算计算口径（首页总览仅保留精简显示）')}}</text>
            <view class="choices">
              <button class="chip" :class="{on: budgetMode==='cash'}" @click="setBudgetMode('cash')">{{t('按到账（推荐）')}}</button>
              <button class="chip" :class="{on: budgetMode==='spread'}" @click="setBudgetMode('spread')">{{t('按日均摊')}}</button>
            </view>
          </view>
          <view class="field">
            <text class="field-label">{{t('启动后默认进入页面、默认流向与本位币')}}</text>
            <view class="choices">
              <button class="chip" :class="{on: startPage==='overview'}" @click="setStartPage('overview')">{{t('打开进总览')}}</button>
              <button class="chip" :class="{on: startPage==='entry'}" @click="setStartPage('entry')">{{t('打开直接记一笔')}}</button>
              <button class="chip" :class="{on: defaultFlow==='expense'}" @click="setDefaultFlow('expense')">{{t('默认记支出')}}</button>
              <button class="chip" :class="{on: defaultFlow==='income'}" @click="setDefaultFlow('income')">{{t('默认记收入')}}</button>
              <button class="chip" :class="{on: defaultFlow==='fixed'}" @click="setDefaultFlow('fixed')">{{t('默认记固定')}}</button>
            </view>
            <view class="choices" style="margin-top:8px">
              <button v-for="c in CURRENCIES" :key="c.code" class="chip" :class="{on: baseCurrency===c.code}" @click="setBaseCurrency(c.code)">{{c.code}} ({{c.symbol}})</button>
              <button class="text-btn" @click="toggleRatesEditor">{{ ratesOpen ? t('收起汇率') : t('自定义汇率') }}</button>
            </view>
            <view v-if="ratesOpen" class="notice" style="margin-top:10px">
              <text class="meta">{{t('填写各外币兑人民币（CNY）参考汇率，外币记账将自动按此换算为本位币。')}}</text>
              <view class="form-grid" style="margin-top:8px">
                <label v-for="c in CURRENCIES.filter(x => x.code !== 'CNY')" :key="'rt-'+c.code" class="field">
                  <text class="field-label">1 {{ c.code }} = ? CNY</text>
                  <input v-model="rateDrafts[c.code]" type="digit" :placeholder="String(c.defaultRate)" />
                </label>
              </view>
              <view class="toolbar" style="margin-top:10px;margin-bottom:0">
                <button class="primary compact-btn" @click="saveExchangeRates">{{t('保存汇率')}}</button>
                <button class="secondary compact-btn" @click="resetExchangeRates">{{t('恢复默认')}}</button>
              </view>
            </view>
          </view>
          <view v-if="activeAccounts.length" class="field">
            <text class="field-label">{{t('默认记账账户')}}</text>
            <view class="choices">
              <button class="chip" :class="{on: !ledger.preferences.defaultAccountId}" @click="setDefaultAccount('')">{{t('智能沿用上次')}}</button>
              <button v-for="a in activeAccounts" :key="a.id" class="chip" :class="{on: ledger.preferences.defaultAccountId===a.id}" @click="setDefaultAccount(a.id)">{{t(a.name)}}</button>
            </view>
          </view>
          <view class="field">
            <text class="field-label">{{t('首页模块显示与排序')}}</text>
            <view class="choices">
              <view v-for="mod in Object.keys(homeModuleLabels)" :key="mod" class="profile-pill">
                <button class="chip" :class="{on: homeModules.includes(mod)}" @click="toggleHomeModule(mod)">{{homeModuleLabels[mod]}}</button>
                <button v-if="homeModules.includes(mod) && homeModules.indexOf(mod) > 0" class="text-btn" @click="moveHomeModuleUp(mod)">↑</button>
              </view>
            </view>
          </view>
          </template>
          <view class="field">
            <text class="field-label">{{t('本地数字应用锁（仅保存在当前设备，不同步）')}}</text>
            <view v-if="!pinEnabled" class="profile-add">
              <input v-model="newPin" password type="number" maxlength="8" :placeholder="t('设置 4-8 位数字密码')" />
              <button class="secondary compact-btn" @click="enablePin">{{t('启用应用锁')}}</button>
            </view>
            <view v-else class="profile-add">
              <input v-model="oldPin" password type="number" maxlength="8" :placeholder="t('输入原密码以解除应用锁')" />
              <button class="secondary compact-btn" @click="disablePin">{{t('关闭应用锁')}}</button>
            </view>
          </view>
          <button class="text-btn" :aria-expanded="categoryOpen" @click="categoryOpen=!categoryOpen">{{categoryOpen?t('收起分类与保存习惯'):t('分类与保存习惯 · 常用分类、商户规则')}}</button>
          <template v-if="categoryOpen">
          <view class="field">
            <text class="field-label">{{t('保存流水后去向')}}</text>
            <view class="choices">
              <button class="chip" :class="{on: afterSave==='back'}" @click="setAfterSave('back')">{{t('返回账本')}}</button>
              <button class="chip" :class="{on: afterSave==='stay'}" @click="setAfterSave('stay')">{{t('留在记账页')}}</button>
              <button class="chip" :class="{on: afterSave==='overview'}" @click="setAfterSave('overview')">{{t('回到总览')}}</button>
            </view>
          </view>
          <view class="field">
            <text class="field-label">{{t('隐藏不常用支出分组（搜索时仍可找到）')}}</text>
            <view class="choices">
              <button v-for="g in groupNames" :key="g" class="chip" :class="{on: hiddenGroups.includes(g)}" @click="toggleHiddenGroup(g)">{{hiddenGroups.includes(g) ? t('已隐藏 · {g}', { g: t(g) }) : t(g)}}</button>
            </view>
          </view>
          <view class="field">
            <text class="field-label">{{t('重命名或合并分类（会改写这个分类的全部历史记录）')}}</text>
            <view class="line merge-line"><input v-model="mergeFrom" class="control" maxlength="60" :placeholder="t('原分类')"/><text class="meta">→</text><input v-model="mergeTo" class="control" maxlength="60" :placeholder="t('新名称或要并入的分类')"/><button class="secondary" :disabled="!mergeFrom.trim()||!mergeTo.trim()" @click="mergeCategories">{{t('批量更新')}}</button></view>
          </view>
          <view v-if="learnedRules.length" class="field">
            <view class="line">
              <text class="field-label">{{t('已学习的商户归类规则（{length} 条）', { length: learnedRules.length })}}</text>
              <button class="text-btn" @click="rulesOpen = !rulesOpen">{{ rulesOpen ? t('收起') : t('管理规则') }}</button>
            </view>
            <view v-if="rulesOpen" class="choices">
              <view v-for="r in learnedRules" :key="r.id" class="profile-pill">
                <text class="chip">{{t('{keyword} → {category}（{hits}次）', { keyword: r.keyword, category: t(r.category), hits: r.hits })}}</text>
                <button class="text-btn" @click="removeMerchantRule(r.id)">{{t('删')}}</button>
              </view>
            </view>
          </view>
          </template>
          <view class="field">
            <view class="line">
              <text class="field-label">{{t('多账本管理与切换（各账本独立本地存储）')}}</text>
              <button class="text-btn" @click="startRenameProfile">{{ renameProfileOpen ? t('取消改名') : t('重命名当前账本') }}</button>
            </view>
            <view class="choices">
              <view v-for="p in ledgerProfiles" :key="p.id" class="profile-pill">
                <button class="chip" :class="{ on: activeProfileId === p.id }" @click="handleSwitchProfile(p.id)">{{ t(p.name) }}</button>
                <button v-if="p.id !== 'default'" class="text-btn" @click="handleDeleteProfile(p.id)">{{t('删')}}</button>
              </view>
            </view>
            <view v-if="renameProfileOpen" class="profile-add">
              <input v-model="renameProfileValue" :placeholder="t('输入新的账本名称')" :maxlength="30" @confirm="submitRenameProfile" />
              <button class="primary compact-btn" @click="submitRenameProfile">{{t('保存改名')}}</button>
            </view>
            <view class="profile-add">
              <input v-model="newProfileName" :placeholder="t('新账本名称（如：家庭账本、旅行专项）')" :maxlength="30" />
              <button class="secondary compact-btn" @click="handleCreateProfile">{{t('新建账本')}}</button>
            </view>
          </view>
          <view class="toolbar">
            <button class="secondary" @click="reopenOnboarding">{{t('重新显示新手引导')}}</button>
          </view>
        </view>
      </view>
      <view v-else-if="tab==='sync'" class="panel">
        <view class="section-title"><text>{{t('WebDAV 同步')}}</text><text class="meta" aria-live="polite">{{syncStatus}}</text></view>
        <view v-if="connected && !modifying">
          <text class="strong">{{device.connection?.account}}</text><text class="meta connection-address">{{device.connection?.server}}{{device.connection?.encrypted ? t(' · 已开启端到端加密') : ''}}</text>
          <text v-if="usingHttpDav" class="meta">{{t('当前使用明文 HTTP 连接，建议仅在受信任的局域网或内网环境使用。')}}</text>
          <view class="sync-facts"><view><text class="meta">{{t('最近同步')}}</text><text>{{lastSync}}</text></view><view><text class="meta">{{t('待同步更改')}}</text><text>{{t('{pending} 项', { pending: pending })}}</text></view></view>
          <text class="meta" aria-live="polite">{{syncMessage}}</text>
          <view class="toolbar"><button class="primary" :disabled="busy || waiting" @click="syncNow">{{busy?t('同步中…'):t('立即同步')}}</button><button class="secondary" :disabled="busy || waiting" @click="modifying=true">{{t('修改连接')}}</button><button class="text-btn" :disabled="waiting" @click="unlink">{{t('断开连接')}}</button></view>
        </view>
        <view v-else class="form-grid dav-form">
          <text class="meta full">{{t('使用自己的 WebDAV 网盘或局域网 NAS 服务（支持 HTTPS 与 HTTP），连接后合并本机与云端账本。')}}</text>
          <label class="field full"><text class="field-label">{{t('WebDAV 文件夹地址')}}</text><input v-model="address" :disabled="connected || waiting" :placeholder="t('https://dav.example.com/MoreBit/ 或 http://192.168.1.10:5244/dav/')" :maxlength="2048"/></label>
          <text v-if="usingHttpDav" class="meta full">{{t('当前使用明文 HTTP 连接，建议仅在受信任的局域网或内网环境使用；若网页版部署在 HTTPS 域名下，浏览器可能会拦截 HTTP 混合内容，建议使用桌面或手机安装包。')}}</text>
          <label class="field"><text class="field-label">{{t('用户名')}}</text><input v-model="account" :disabled="connected || waiting" :placeholder="t('网盘用户名')" :maxlength="255"/></label>
          <label class="field"><text class="field-label">{{t('授权密码')}}</text><input v-model="password" :disabled="waiting" password :placeholder="t('网盘提供的授权密码')" :maxlength="1024"/></label>
          <view class="full"><SwitchField v-model="davEncrypted" :label="t('开启端到端加密（可选，AES-256-GCM）')"/><text class="meta">{{t('上传前在本地用加密口令加密账本，网盘无法查看明文内容；口令丢失后云端数据无法恢复。')}}</text></view>
          <label v-if="davEncrypted" class="field full"><text class="field-label">{{t('端到端加密口令')}}</text><input v-model="davPassphrase" :disabled="waiting" password :placeholder="t('请牢记此加密口令（丢失无法找回）')" :maxlength="512"/></label>
          <view class="full">
            <text class="field-label">{{t('同步协议格式')}}</text>
            <view class="choices">
              <button class="chip" :class="{on: davProtocol==='v1'}" @click="davProtocol='v1'">{{t('单文件兼容 v1（默认）')}}</button>
              <button class="chip" :class="{on: davProtocol==='v2'}" @click="davProtocol='v2'">{{t('按年分片 v2（支持自动迁移）')}}</button>
            </view>
          </view>
          <view class="full"><SwitchField v-model="remember" :label="t('在这台设备记住授权密码')"/><text class="meta">{{t('{0}不记住时，重启应用需重新填写。', { '0': (isDesktop()?t('保存在系统凭据库中。'):t('记住后保存在本机应用数据中，仅建议在私人设备开启。')) })}}</text></view>
          <text class="meta full">{{t('请先在网盘创建文件夹。应用会在其中保存 {0}。{1}', { '0': (davProtocol === 'v2' ? t('morebit-v2-index.json 与按年分片文件') : 'morebit-ledger-v1.json'), '1': (connected?t('更换网盘或账号前，请先断开连接。'):'') })}}</text>
          <view class="toolbar full"><button class="primary" :disabled="waiting || busy" @click="auth">{{waiting?t('正在连接…'):t('连接并同步')}}</button><button v-if="connected" class="secondary" :disabled="waiting" @click="modifying=false;error=''">{{t('取消')}}</button></view>
        </view>
        <text v-if="error" class="error" role="alert">{{error}}</text>
        <view v-if="conflicts.length" class="block">
          <view class="section-title"><text>{{t('需要核对 {length} 项', { length: conflicts.length })}}</text></view>
          <view v-for="[key,remote] in conflicts.slice((conflictPage-1)*3,conflictPage*3)" :key="key" class="notice"><text class="strong">{{t('同一条记录在两台设备上有修改')}}</text><text class="meta">{{t('本机 · {0}', { '0': (describe(syncPending[key]?.value)) })}}</text><text class="meta">{{t('云端 · {0}', { '0': (describe(remote.value)) })}}</text><view class="toolbar"><button class="secondary" @click="resolveConflict(key,true)">{{t('保留本机')}}</button><button class="secondary" @click="resolveConflict(key,false)">{{t('使用云端')}}</button></view></view>
          <ListPager v-model="conflictPage" :total="conflicts.length" :size="3"/>
        </view>
        <text class="meta sync-policy">{{t('记账后约 3 秒自动同步；打开应用、回到前台或恢复网络时也会检查。前台每 5 分钟检查一次，离线时继续保存在本机。')}}</text>
      </view>
      <view v-else class="backup-stack">
        <view class="panel">
          <view class="section-title">
            <text>{{t('本地导出备份')}}</text>
            <text class="meta">{{t('流水 {length} 笔 · 账户 {length2} 个 · {2}', { length: ledger.entries.length, length2: ((ledger.accounts ?? []).length), '2': (storageStats.driver === 'indexeddb' ? t('IndexedDB 增量存储') : storageStats.driver === 'sharded-uni' ? t('分片增量存储') : t('本机兼容存储')) })}}</text>
          </view>
          <view v-if="storageWarning" class="notice"><text class="strong">{{t('本机存储已使用超过 70%，建议开启 WebDAV 同步并导出 JSON 备份。')}}</text></view>
          <text class="meta backup-desc">{{t('将整本账本保存为 JSON 备份用于迁移恢复，或导出带 UTF-8 BOM 的 CSV 表格用于查看与归档。')}}</text>
          <view class="toolbar backup-actions">
            <button class="primary" @click="exportJsonBackup">{{t('导出整本 JSON 备份')}}</button>
            <button class="secondary" @click="exportAllCsv">{{t('导出全部流水 CSV')}}</button>
            <button class="secondary" @click="exportMonthCsv">{{t('导出本月流水 CSV')}}</button>
          </view>
        </view>

        <view class="panel" @dragover.prevent @drop.prevent="onCsvDrop">
          <view class="section-title">
            <text>{{t('导入微信 / 支付宝 / CSV 账单')}}</text>
            <!-- #ifdef H5 -->
            <button class="secondary file-pick-btn" @click="pickCsvFile">{{t('选择或拖拽 CSV 文件')}}</button>
            <!-- #endif -->
          </view>
          <!-- #ifdef H5 -->
          <CsvFileInput />
          <!-- #endif -->
          <text class="meta backup-desc">{{t('支持微信支付、支付宝导出的原始 CSV（自动识别 UTF-8 与 GB18030 编码）以及余点导出的流水表；重复导入自动去重并学习商户分类规律。')}}</text>
          <label class="field">
            <text class="field-label">{{t('粘贴、拖拽或查看 CSV 账单内容')}}</text>
            <textarea
              v-model="csvRaw"
              class="backup-textarea"
              :maxlength="-1"
              :placeholder="t('选择/拖拽 CSV 文件，或直接在此粘贴微信 / 支付宝导出的 CSV 文本…')"
              @input="csvMessage = ''"
            />
          </label>
          <text v-if="csvState.error" class="error" role="alert">{{ csvState.error }}</text>
          <text v-if="csvMessage" class="meta positive backup-feedback" aria-live="polite">{{ csvMessage }}</text>

          <view v-if="csvState.preview" class="backup-preview">
            <view class="backup-preview-head">
              <text class="strong">{{t('识别来源：{0}', { '0': sourceLabels[csvState.preview.source] })}}</text>
              <text class="meta">{{t('可导入 {length} 笔 · 跳过 {skipped} 笔', { length: csvState.preview.rows.length, skipped: csvState.preview.skipped })}}</text>
            </view>
            <view v-if="csvState.preview.rows.length" class="backup-preview-rows">
              <text class="meta backup-preview-caption">{{t('前 {0} 笔预览：', { '0': (Math.min(5, csvState.preview.rows.length)) })}}</text>
              <view v-for="(row, idx) in csvState.preview.rows.slice(0, 5)" :key="idx" class="backup-preview-row">
                <text class="meta">
                  {{ row.date }} · {{ t(row.category) }} · {{ plainMoney(row.cents) }}<template v-if="row.note"> · {{ row.note }}</template>
                </text>
              </view>
            </view>
            <view class="toolbar backup-actions">
              <button class="primary" :disabled="!csvState.preview.rows.length" @click="confirmCsvImport">{{t('确认导入账本')}}</button>
              <button class="secondary" @click="csvRaw = ''">{{t('清空')}}</button>
            </view>
          </view>
        </view>

        <view class="panel">
          <view class="section-title">
            <text>{{t('从 JSON 备份恢复账本')}}</text>
            <!-- #ifdef H5 -->
            <button class="secondary file-pick-btn" @click="pickJsonFile">{{t('选择 JSON 文件')}}</button>
            <!-- #endif -->
          </view>
          <!-- #ifdef H5 -->
          <JsonFileInput />
          <!-- #endif -->
          <text class="meta backup-desc">{{t('恢复前会逐条校验备份格式与记录完整性；校验通过并二次确认后才会替换本机账本。')}}</text>
          <label class="field">
            <text class="field-label">{{t('粘贴或查看 JSON 备份内容')}}</text>
            <textarea
              v-model="backupRaw"
              class="backup-textarea"
              :maxlength="-1"
              :placeholder="t('选择 morebit-backup-*.json 文件，或在此粘贴备份 JSON 文本…')"
              @input="backupMessage = ''"
            />
          </label>
          <text v-if="backupState.error" class="error" role="alert">{{ backupState.error }}</text>
          <text v-if="backupMessage" class="meta positive backup-feedback" aria-live="polite">{{ backupMessage }}</text>

          <view v-if="backupState.ledger" class="notice backup-restore-confirm">
            <text class="strong">
              {{t('备份校验通过：流水 {length} 笔 · 资产 {length2} 项 · 还款 {length3} 项 · 心愿 {length4} 个', { length: backupState.ledger.entries.length, length2: backupState.ledger.holdings.length, length3: ((backupState.ledger.debts ?? []).length), length4: backupState.ledger.wishes.length })}}
            </text>
            <text class="meta">{{t('此操作将用该备份覆盖本机当前账本数据，请确认无误后继续。')}}</text>
            <view class="toolbar backup-actions">
              <button class="danger" @click="confirmRestoreBackup">{{t('确认覆盖并恢复本机账本')}}</button>
              <button class="secondary" @click="backupRaw = ''">{{t('取消')}}</button>
            </view>
          </view>
        </view>
      </view>
    </view>
  </PageShell>
</template>
<style>
.language-options{flex-wrap:wrap;gap:8px;justify-content:flex-start;margin:8px 0 20px}
.settings-width{max-width:820px;margin:0 auto}.settings-tabs{margin-bottom:20px}.settings-tabs .chip{min-width:120px}.settings-count{margin-left:6px;font-size:12px}.theme-options{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px}.theme-option{text-align:left;min-width:0;padding:10px;border:2px solid var(--border);border-radius:13px;background:var(--surface)}.theme-option.selected{border-color:var(--accent);background:var(--accent-soft)}.theme-option>.strong{display:block;margin:10px 0 2px;font-size:13px}.theme-option>.meta{font-size:12px}.theme-preview{height:78px;border-radius:7px;display:flex;gap:10px;padding:9px;overflow:hidden;background:#f4f6fb}.preview-sidebar{width:18%;border-radius:3px;background:#d2ddef}.preview-content{flex:1;display:grid;gap:6px}.preview-content>view{background:#fff;border-radius:3px}.preview-content>view:first-child{background:#344f80}.preview-dark{background:#111827}.preview-dark .preview-sidebar{background:#344764}.preview-dark .preview-content>view{background:#232e43}.preview-dark .preview-content>view:first-child{background:#5275a8}.preview-system{background:linear-gradient(90deg,#f4f6fb 50%,#111827 50%)}.preview-system .preview-content>view:last-child{background:linear-gradient(90deg,#fff 32%,#232e43 32%)}.theme-note{margin-top:14px}.pref-stack{display:grid;gap:14px}.settings-links{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:9px}.settings-links button{background:var(--surface-soft);display:flex;flex-direction:column;align-items:center;gap:10px;padding:15px 4px;border-radius:12px;font-size:12px;color:var(--text-main)}.settings-links .app-icon{width:22px;height:22px;color:var(--accent)}.connection-address{margin-top:5px}.sync-facts{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:20px;background:var(--surface-soft);border-radius:12px;padding:16px;margin:18px 0}.sync-facts>view>text{display:block}.sync-policy{border-top:1px solid var(--border);padding-top:16px;margin-top:22px}.dav-form{gap:18px}.dav-form .toolbar{margin:0}.settings-width .notice .toolbar{margin-bottom:0}
.backup-stack{display:grid;gap:18px}.backup-desc{margin:-6px 0 16px}.backup-actions{margin:14px 0 0;gap:10px}.file-pick-btn{min-height:36px;padding:7px 13px;font-size:12px}.backup-textarea{min-height:96px;font-size:13px}.backup-feedback{margin-top:10px;font-weight:600}.backup-preview{margin-top:16px;padding:16px;border:1px solid var(--border);border-radius:14px;background:var(--surface-soft)}.backup-preview-head{display:flex;align-items:baseline;justify-content:space-between;flex-wrap:wrap;gap:8px}.backup-preview-rows{margin-top:12px;padding-top:10px;border-top:1px solid var(--border);display:grid;gap:5px}.backup-preview-caption{font-weight:600}.backup-preview-row .meta{line-height:1.5}.backup-restore-confirm{margin:16px 0 0}
.profile-pill{display:inline-flex;align-items:center;gap:4px}.profile-add{display:flex;gap:10px;margin-top:10px;align-items:center}.profile-add input{flex:1}
@media(max-width:480px){.theme-options{gap:7px}.theme-option{padding:7px}.theme-preview{height:62px;gap:5px;padding:6px}.theme-option>.meta{display:none}.settings-tabs{display:flex;flex-wrap:nowrap;overflow-x:auto;scrollbar-width:none}.settings-tabs .chip{flex:1 0 auto;min-width:0;padding-inline:8px;font-size:13px}.settings-width .panel{padding:19px 15px}.settings-links{grid-template-columns:repeat(2,minmax(0,1fr))}.settings-links button{flex-direction:row;padding:12px;font-size:12px}.dav-form{grid-template-columns:minmax(0,1fr);gap:15px}.backup-actions>.primary,.backup-actions>.secondary,.backup-actions>.danger{width:100%}}
.me-hub{display:grid;gap:12px;margin-bottom:18px}
.me-card{display:flex;align-items:center;gap:14px;padding:16px 18px;border-radius:var(--radius-card);background:var(--hero-fill);color:#fff;box-shadow:0 12px 26px rgba(52,79,128,.18)}
.me-card .meta{color:rgba(255,255,255,.82)}
.me-logo{width:52px;height:52px;border-radius:16px;flex:none;box-shadow:0 4px 12px rgba(0,0,0,.18)}
.me-name{display:block;font-size:18px;font-weight:800}
.me-card .secondary{background:rgba(255,255,255,.18);border-color:rgba(255,255,255,.3);color:#fff}
.me-grid{display:grid;grid-template-columns:repeat(8,minmax(0,1fr));gap:8px;padding:14px 10px;border-radius:var(--radius-card);background:var(--surface);border:1px solid var(--border);box-shadow:var(--card-shadow)}
.me-link{display:flex;flex-direction:column;align-items:center;gap:6px;padding:4px 0;font-size:12px;font-weight:700;color:var(--text-main)}
.me-link-icon{width:44px;height:44px;border-radius:15px;display:grid;place-items:center}
.me-link-icon .app-icon{width:21px;height:21px}
.me-link-icon.green{background:var(--accent-soft);color:var(--accent-strong)}.me-link-icon.blue{background:var(--blue-soft);color:var(--blue-text)}.me-link-icon.gold{background:var(--warm-soft);color:var(--warm-text)}.me-link-icon.violet{background:var(--violet-soft);color:var(--violet-text)}.me-link-icon.coral{background:var(--coral-soft);color:var(--negative)}
@media(max-width:700px){.me-grid{grid-template-columns:repeat(4,minmax(0,1fr));row-gap:14px}}</style>
