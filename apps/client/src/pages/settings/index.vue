<script setup lang="ts">
import { computed, ref } from 'vue'
// #ifdef H5
import { h } from 'vue'
// #endif
import PageShell from '../../components/PageShell.vue'
import SwitchField from '../../components/SwitchField.vue'
import ListPager from '../../components/ListPager.vue'
import { go, notify } from '../../domain/navigation'
import { appearance, setTheme, themeMode, type ThemeMode } from '../../domain/appearance'
import { isDesktop } from '../../domain/webdav-transport'
import { money } from '../../domain/finance'
import {
  exportLedgerJson,
  exportTransactionsCsv,
  importBillRows,
  parseBillCsv,
  parseLedgerBackup,
  type BillSource,
} from '../../domain/backup'
import { busy, connect, device, disconnect, edit, ledger, replaceLedger, resolveConflict, sync, syncMessage, syncStatus, today, uuid } from '../../domain/store'

const tab = ref<'preferences' | 'sync' | 'backup'>('preferences')
const address = ref(device.connection?.server || ''), account = ref(device.connection?.account || ''), password = ref('')
const remember = ref(device.connection?.remember ?? isDesktop()), waiting = ref(false), error = ref(''), modifying = ref(false), conflictPage = ref(1)
const connected = computed(() => !!device.connection?.enabled)
const pending = computed(() => Object.keys(device.pending).length)
const conflicts = computed(() => Object.entries(device.conflicts))
const lastSync = computed(() => device.lastSync ? new Date(device.lastSync).toLocaleString('zh-CN', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }) : '尚未同步')
const themes: { id: ThemeMode; label: string; description: string }[] = [
  { id: 'system', label: '跟随系统', description: '随设备自动调整' },
  { id: 'light', label: '浅色', description: '清晰、明亮' },
  { id: 'dark', label: '深色', description: '柔和的夜间显示' },
]

function describe(value: any) {
  if (value === null) return '已删除'
  if (typeof value !== 'object') return String(value)
  return [value.name || value.note || value.category || value.id, typeof value.cents === 'number' ? (value.cents / 100).toFixed(2) + ' 元' : '', value.date || value.start || ''].filter(Boolean).join(' · ')
}

async function auth() {
  if (waiting.value || busy.value) return
  waiting.value = true; error.value = ''
  try { await connect(address.value, account.value, password.value, remember.value); password.value = ''; modifying.value = false }
  catch (problem) { error.value = (problem as Error).message }
  finally { waiting.value = false }
}

async function syncNow() {
  error.value = ''
  try { await sync() } catch (problem) { error.value = (problem as Error).message }
}

async function unlink() {
  error.value = ''
  try { await disconnect(); password.value = ''; modifying.value = false }
  catch (problem) { error.value = (problem as Error).message }
}

const sourceLabels: Record<BillSource, string> = {
  wechat: '微信支付',
  alipay: '支付宝',
  generic: '通用 CSV',
}

const csvRaw = ref('')
const csvMessage = ref('')
const backupRaw = ref('')
const backupMessage = ref('')

const csvState = computed(() => {
  const raw = csvRaw.value.trim()
  if (!raw) return { preview: null, error: '' }
  try {
    return { preview: parseBillCsv(csvRaw.value, today.value), error: '' }
  } catch (problem) {
    return { preview: null, error: (problem as Error).message }
  }
})

const backupState = computed(() => {
  const raw = backupRaw.value.trim()
  if (!raw) return { ledger: null, error: '' }
  try {
    return { ledger: parseLedgerBackup(backupRaw.value), error: '' }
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
    notify(`已导出${label}`)
    return
  } catch { /* fall back to clipboard */ }
  // #endif
  uni.setClipboardData({
    data: content,
    success: () => notify(`${label}已复制到剪贴板`),
  })
}

function exportJsonBackup() {
  const json = exportLedgerJson(ledger.value)
  deliverExport(json, `morebit-backup-${today.value}.json`, 'application/json;charset=utf-8', '整本 JSON 备份')
}

function exportAllCsv() {
  const csv = exportTransactionsCsv(ledger.value)
  const withBom = csv.startsWith('\uFEFF') ? csv : '\uFEFF' + csv
  deliverExport(withBom, `morebit-transactions-${today.value}.csv`, 'text/csv;charset=utf-8', '全部流水 CSV')
}

function exportMonthCsv() {
  const month = today.value.slice(0, 7)
  const csv = exportTransactionsCsv(ledger.value, month)
  const withBom = csv.startsWith('\uFEFF') ? csv : '\uFEFF' + csv
  deliverExport(withBom, `morebit-transactions-${month}.csv`, 'text/csv;charset=utf-8', '本月流水 CSV')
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
  reader.onerror = () => notify('文件读取失败，请重试或直接粘贴文本')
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
  'aria-label': '选择 CSV 账单文件',
  onChange: onCsvFileChange,
})

const JsonFileInput = () => h('input', {
  id: 'morebit-json-picker',
  type: 'file',
  accept: '.json,application/json',
  style: 'display:none',
  'aria-label': '选择 JSON 备份文件',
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
    })
    csvRaw.value = ''
    const parts = [`已导入 ${result.added} 笔流水`]
    if (result.duplicates) parts.push(`自动跳过重复 ${result.duplicates} 笔`)
    if (result.invalid) parts.push(`忽略无效 ${result.invalid} 笔`)
    csvMessage.value = parts.join('，')
    notify(`已导入 ${result.added} 笔账单`)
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
    backupMessage.value = '已从备份恢复本机账本'
    notify('已恢复本机账本')
  } catch (problem) {
    backupMessage.value = (problem as Error).message
  }
}
</script>
<template>
  <PageShell title="账本设置" active="settings" parent="overview">
    <view class="settings-width">
      <view class="seg settings-tabs" aria-label="设置分类">
        <button class="chip" :class="{on:tab==='preferences'}" :aria-pressed="tab==='preferences'" @click="tab='preferences'">偏好设置</button>
        <button class="chip" :class="{on:tab==='sync'}" :aria-pressed="tab==='sync'" @click="tab='sync'">数据同步<text v-if="conflicts.length" class="settings-count">{{conflicts.length}}</text></button>
        <button class="chip" :class="{on:tab==='backup'}" :aria-pressed="tab==='backup'" @click="tab='backup'">备份与导入</button>
      </view>
      <view v-if="tab==='preferences'" class="panel">
        <view class="section-title"><text>外观主题</text><text class="meta">当前{{appearance==='dark'?'深色':'浅色'}}</text></view>
        <view class="theme-options">
          <button v-for="option in themes" :key="option.id" class="theme-option" :class="{selected:themeMode===option.id}" :aria-pressed="themeMode===option.id" @click="setTheme(option.id)">
            <view class="theme-preview" :class="'preview-'+option.id" aria-hidden="true"><view class="preview-sidebar"/><view class="preview-content"><view/><view/></view></view>
            <text class="strong">{{option.label}}</text><text class="meta">{{option.description}}</text>
          </button>
        </view>
        <text class="meta theme-note">只改变这台设备的显示，不影响其他设备。</text>
        <view class="settings-links">
          <button @click="go('budget')"><AppIcon src="/static/ui/wallet.svg"/><text>预算管理</text></button>
          <button @click="go('statistics')"><AppIcon src="/static/ui/chart.svg"/><text>收支统计</text></button>
          <button @click="go('wishes')"><AppIcon src="/static/ui/wishes.svg"/><text>我的心愿</text></button>
        </view>
      </view>
      <view v-else-if="tab==='sync'" class="panel">
        <view class="section-title"><text>WebDAV 同步</text><text class="meta" aria-live="polite">{{syncStatus}}</text></view>
        <view v-if="connected && !modifying">
          <text class="strong">{{device.connection?.account}}</text><text class="meta connection-address">{{device.connection?.server}}</text>
          <view class="sync-facts"><view><text class="meta">最近同步</text><text>{{lastSync}}</text></view><view><text class="meta">待同步更改</text><text>{{pending}} 项</text></view></view>
          <text class="meta" aria-live="polite">{{syncMessage}}</text>
          <view class="toolbar"><button class="primary" :disabled="busy || waiting" @click="syncNow">{{busy?'同步中…':'立即同步'}}</button><button class="secondary" :disabled="busy || waiting" @click="modifying=true">修改连接</button><button class="text-btn" :disabled="waiting" @click="unlink">断开连接</button></view>
        </view>
        <view v-else class="form-grid dav-form">
          <text class="meta full">使用自己的 WebDAV 网盘，连接后合并本机与云端账本。</text>
          <label class="field full"><text class="field-label">WebDAV 文件夹地址</text><input v-model="address" :disabled="connected || waiting" placeholder="https://dav.example.com/MoreBit/" :maxlength="2048"/></label>
          <label class="field"><text class="field-label">用户名</text><input v-model="account" :disabled="connected || waiting" placeholder="网盘用户名" :maxlength="255"/></label>
          <label class="field"><text class="field-label">授权密码</text><input v-model="password" :disabled="waiting" password placeholder="网盘提供的授权密码" :maxlength="1024"/></label>
          <view class="full"><SwitchField v-model="remember" label="在这台设备记住授权密码"/><text class="meta">{{isDesktop()?'保存在系统凭据库中。':'记住后保存在本机应用数据中，仅建议在私人设备开启。'}}不记住时，重启应用需重新填写。</text></view>
          <text class="meta full">请先在网盘创建文件夹。应用会在其中保存 morebit-ledger-v1.json。{{connected?'更换网盘或账号前，请先断开连接。':''}}</text>
          <view class="toolbar full"><button class="primary" :disabled="waiting || busy" @click="auth">{{waiting?'正在连接…':'连接并同步'}}</button><button v-if="connected" class="secondary" :disabled="waiting" @click="modifying=false;error=''">取消</button></view>
        </view>
        <text v-if="error" class="error" role="alert">{{error}}</text>
        <view v-if="conflicts.length" class="block">
          <view class="section-title"><text>需要核对 {{conflicts.length}} 项</text></view>
          <view v-for="[key,remote] in conflicts.slice((conflictPage-1)*3,conflictPage*3)" :key="key" class="notice"><text class="strong">同一条记录在两台设备上有修改</text><text class="meta">本机 · {{describe(device.pending[key]?.value)}}</text><text class="meta">云端 · {{describe(remote.value)}}</text><view class="toolbar"><button class="secondary" @click="resolveConflict(key,true)">保留本机</button><button class="secondary" @click="resolveConflict(key,false)">使用云端</button></view></view>
          <ListPager v-model="conflictPage" :total="conflicts.length" :size="3"/>
        </view>
        <text class="meta sync-policy">记账后约 3 秒自动同步；打开应用、回到前台或恢复网络时也会检查。前台每 5 分钟检查一次，离线时继续保存在本机。</text>
      </view>
      <view v-else class="backup-stack">
        <view class="panel">
          <view class="section-title">
            <text>本地导出备份</text>
            <text class="meta">流水 {{ ledger.entries.length }} 笔</text>
          </view>
          <text class="meta backup-desc">将整本账本保存为 JSON 备份用于迁移恢复，或导出带 UTF-8 BOM 的 CSV 表格用于查看与归档。</text>
          <view class="toolbar backup-actions">
            <button class="primary" @click="exportJsonBackup">导出整本 JSON 备份</button>
            <button class="secondary" @click="exportAllCsv">导出全部流水 CSV</button>
            <button class="secondary" @click="exportMonthCsv">导出本月流水 CSV</button>
          </view>
        </view>

        <view class="panel">
          <view class="section-title">
            <text>导入微信 / 支付宝 / CSV 账单</text>
            <!-- #ifdef H5 -->
            <button class="secondary file-pick-btn" @click="pickCsvFile">选择 CSV 文件</button>
            <!-- #endif -->
          </view>
          <!-- #ifdef H5 -->
          <CsvFileInput />
          <!-- #endif -->
          <text class="meta backup-desc">支持微信支付、支付宝导出的原始 CSV（自动识别 UTF-8 与 GB18030 编码）以及余点导出的流水表；重复导入同一份账单会自动去重。</text>
          <label class="field">
            <text class="field-label">粘贴或查看 CSV 账单内容</text>
            <textarea
              v-model="csvRaw"
              class="backup-textarea"
              :maxlength="-1"
              placeholder="选择 CSV 文件，或直接在此粘贴微信 / 支付宝导出的 CSV 文本…"
              @input="csvMessage = ''"
            />
          </label>
          <text v-if="csvState.error" class="error" role="alert">{{ csvState.error }}</text>
          <text v-if="csvMessage" class="meta positive backup-feedback" aria-live="polite">{{ csvMessage }}</text>

          <view v-if="csvState.preview" class="backup-preview">
            <view class="backup-preview-head">
              <text class="strong">识别来源：{{ sourceLabels[csvState.preview.source] }}</text>
              <text class="meta">可导入 {{ csvState.preview.rows.length }} 笔 · 跳过 {{ csvState.preview.skipped }} 笔</text>
            </view>
            <view v-if="csvState.preview.rows.length" class="backup-preview-rows">
              <text class="meta backup-preview-caption">前 {{ Math.min(5, csvState.preview.rows.length) }} 笔预览：</text>
              <view v-for="(row, idx) in csvState.preview.rows.slice(0, 5)" :key="idx" class="backup-preview-row">
                <text class="meta">
                  {{ row.date }} · {{ row.category }} · {{ money(row.cents) }}<template v-if="row.note"> · {{ row.note }}</template>
                </text>
              </view>
            </view>
            <view class="toolbar backup-actions">
              <button class="primary" :disabled="!csvState.preview.rows.length" @click="confirmCsvImport">确认导入账本</button>
              <button class="secondary" @click="csvRaw = ''">清空</button>
            </view>
          </view>
        </view>

        <view class="panel">
          <view class="section-title">
            <text>从 JSON 备份恢复账本</text>
            <!-- #ifdef H5 -->
            <button class="secondary file-pick-btn" @click="pickJsonFile">选择 JSON 文件</button>
            <!-- #endif -->
          </view>
          <!-- #ifdef H5 -->
          <JsonFileInput />
          <!-- #endif -->
          <text class="meta backup-desc">恢复前会逐条校验备份格式与记录完整性；校验通过并二次确认后才会替换本机账本。</text>
          <label class="field">
            <text class="field-label">粘贴或查看 JSON 备份内容</text>
            <textarea
              v-model="backupRaw"
              class="backup-textarea"
              :maxlength="-1"
              placeholder="选择 morebit-backup-*.json 文件，或在此粘贴备份 JSON 文本…"
              @input="backupMessage = ''"
            />
          </label>
          <text v-if="backupState.error" class="error" role="alert">{{ backupState.error }}</text>
          <text v-if="backupMessage" class="meta positive backup-feedback" aria-live="polite">{{ backupMessage }}</text>

          <view v-if="backupState.ledger" class="notice backup-restore-confirm">
            <text class="strong">
              备份校验通过：流水 {{ backupState.ledger.entries.length }} 笔 · 资产 {{ backupState.ledger.holdings.length }} 项 · 还款 {{ (backupState.ledger.debts ?? []).length }} 项 · 心愿 {{ backupState.ledger.wishes.length }} 个
            </text>
            <text class="meta">此操作将用该备份覆盖本机当前账本数据，请确认无误后继续。</text>
            <view class="toolbar backup-actions">
              <button class="danger" @click="confirmRestoreBackup">确认覆盖并恢复本机账本</button>
              <button class="secondary" @click="backupRaw = ''">取消</button>
            </view>
          </view>
        </view>
      </view>
    </view>
  </PageShell>
</template>
<style>
.settings-width{max-width:820px;margin:0 auto}.settings-tabs{margin-bottom:20px}.settings-tabs .chip{min-width:120px}.settings-count{margin-left:6px;font-size:11px}.theme-options{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px}.theme-option{text-align:left;min-width:0;padding:10px;border:2px solid var(--border);border-radius:13px;background:var(--surface)}.theme-option.selected{border-color:var(--accent);background:var(--accent-soft)}.theme-option>.strong{display:block;margin:10px 0 2px;font-size:13px}.theme-option>.meta{font-size:11px}.theme-preview{height:78px;border-radius:7px;display:flex;gap:10px;padding:9px;overflow:hidden;background:#edf2f4}.preview-sidebar{width:18%;border-radius:3px;background:#c7dad4}.preview-content{flex:1;display:grid;gap:6px}.preview-content>view{background:#fff;border-radius:3px}.preview-content>view:first-child{background:#1e5960}.preview-dark{background:#111922}.preview-dark .preview-sidebar{background:#3d665e}.preview-dark .preview-content>view{background:#293b49}.preview-dark .preview-content>view:first-child{background:#437d73}.preview-system{background:linear-gradient(90deg,#edf2f4 50%,#111922 50%)}.preview-system .preview-content>view:last-child{background:linear-gradient(90deg,#fff 32%,#293b49 32%)}.theme-note{margin-top:14px}.settings-links{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:9px}.settings-links button{background:var(--surface-soft);display:flex;flex-direction:column;align-items:center;gap:10px;padding:15px 4px;border-radius:12px;font-size:12px;color:var(--text-main)}.settings-links .app-icon{width:22px;height:22px;color:var(--accent)}.connection-address{margin-top:5px}.sync-facts{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:20px;background:var(--surface-soft);border-radius:12px;padding:16px;margin:18px 0}.sync-facts>view>text{display:block}.sync-policy{border-top:1px solid var(--border);padding-top:16px;margin-top:22px}.dav-form{gap:18px}.dav-form .toolbar{margin:0}.settings-width .notice .toolbar{margin-bottom:0}
.backup-stack{display:grid;gap:18px}.backup-desc{margin:-6px 0 16px}.backup-actions{margin:14px 0 0;gap:10px}.file-pick-btn{min-height:36px;padding:7px 13px;font-size:12px}.backup-textarea{min-height:96px;font-size:13px}.backup-feedback{margin-top:10px;font-weight:600}.backup-preview{margin-top:16px;padding:16px;border:1px solid var(--border);border-radius:14px;background:var(--surface-soft)}.backup-preview-head{display:flex;align-items:baseline;justify-content:space-between;flex-wrap:wrap;gap:8px}.backup-preview-rows{margin-top:12px;padding-top:10px;border-top:1px solid var(--border);display:grid;gap:5px}.backup-preview-caption{font-weight:600}.backup-preview-row .meta{line-height:1.5}.backup-restore-confirm{margin:16px 0 0}
@media(max-width:480px){.theme-options{gap:7px}.theme-option{padding:7px}.theme-preview{height:62px;gap:5px;padding:6px}.theme-option>.meta{display:none}.settings-tabs{display:flex}.settings-tabs .chip{flex:1;min-width:0;padding-inline:8px;font-size:13px}.settings-width .panel{padding:19px 15px}.settings-links{grid-template-columns:repeat(2,minmax(0,1fr))}.settings-links button{flex-direction:row;padding:12px;font-size:12px}.dav-form{grid-template-columns:minmax(0,1fr);gap:15px}.backup-actions>.primary,.backup-actions>.secondary,.backup-actions>.danger{width:100%}}
</style>
