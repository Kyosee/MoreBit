<script setup lang="ts">
import { t } from '../../domain/i18n'
import { computed, ref } from 'vue'
import PageShell from '../../components/PageShell.vue'
import DateField from '../../components/DateField.vue'
import ChipField from '../../components/ChipField.vue'
import SwitchField from '../../components/SwitchField.vue'
import { accountKinds, parseMoney, type Account, type AccountKind } from '../../domain/finance'
import {
  accountBalance,
  accountsSummary,
  archiveAccount,
  creditCardStatement,
  defaultCreditAccount,
  deleteAccount,
  presetAccounts,
  receivableSummary,
  reconcileAccount,
  saveAccount,
} from '../../domain/accounts'
import { saveEntry } from '../../domain/bookkeeping'
import { debtSummary } from '../../domain/debts'
import { edit, formatMoney, ledger, today, uuid } from '../../domain/store'
import { go, notify } from '../../domain/navigation'

const dMoney = (cents: number) => formatMoney(cents)
const plainMoney = (cents: number) => formatMoney(cents, false)

const kindKeys = Object.keys(accountKinds) as AccountKind[]
const kindLabels = kindKeys.map(key => t(accountKinds[key]))

const showArchived = ref(false)
const formOpen = ref(false)
const editingId = ref('')
const formError = ref('')
const form = ref({
  name: '',
  kind: 'ewallet' as AccountKind,
  opening: '0',
  openingDate: today.value,
  creditLimit: '',
  billDay: '5',
  dueDay: '23',
})

const transferOpen = ref(false)
const transferFrom = ref('')
const transferTo = ref('')
const transferAmount = ref('')
const transferDate = ref(today.value)
const transferNote = ref('')
const transferError = ref('')

const reconcileId = ref('')
const reconcileActual = ref('')
const reconcileError = ref('')

const confirmDeleteId = ref('')
const moreCardId = ref('')
const withPresetCredit = ref(false)

const summary = computed(() => accountsSummary(ledger.value, today.value))
const debts = computed(() => debtSummary(ledger.value, today.value))
const receivables = computed(() => receivableSummary(ledger.value, today.value))
const snapshots = computed(() => [...(ledger.value.snapshots ?? [])].filter(item => item.id.length === 7).sort((a, b) => a.id.localeCompare(b.id)).slice(-6))
const archivedRows = computed(() =>
  (ledger.value.accounts ?? [])
    .filter(item => item.archived)
    .map(account => ({ account, balance: accountBalance(ledger.value, account, today.value) })),
)

const activeCards = computed(() =>
  summary.value.rows.map(row => ({
    ...row,
    stmt: row.account.kind === 'credit' ? creditCardStatement(ledger.value, row.account, today.value) : null,
  })),
)

const reconcileTarget = computed(() => activeCards.value.find(row => row.account.id === reconcileId.value) || null)
const reconcilePreviewDiff = computed(() => {
  if (!reconcileTarget.value) return null
  const raw = reconcileActual.value.trim()
  if (!raw) return null
  try {
    const neg = raw.startsWith('-') || raw.startsWith('−')
    const abs = parseMoney(raw.replace(/^[-−+]/, ''), true)
    const actual = neg ? -abs : abs
    return actual - reconcileTarget.value.balance
  } catch {
    return null
  }
})

function createPresets() {
  edit(data => {
    const existingIds = new Set((data.accounts ?? []).map(item => item.id))
    for (const item of presetAccounts(today.value)) {
      if (!existingIds.has(item.id)) saveAccount(data, item)
    }
    if (withPresetCredit.value && !existingIds.has('acct-credit')) {
      saveAccount(data, defaultCreditAccount(today.value))
    }
  })
  notify(t('已创建常用资金账户'))
}

function resetForm() {
  editingId.value = ''
  formError.value = ''
  form.value = {
    name: '',
    kind: 'ewallet',
    opening: '0',
    openingDate: today.value,
    creditLimit: '',
    billDay: '5',
    dueDay: '23',
  }
}

function openCreate() {
  if (formOpen.value && !editingId.value) {
    formOpen.value = false
    return
  }
  resetForm()
  transferOpen.value = false
  reconcileId.value = ''
  formOpen.value = true
}

function startEdit(account: Account) {
  editingId.value = account.id
  formError.value = ''
  form.value = {
    name: account.name,
    kind: account.kind,
    opening: account.openingCents < 0 ? '-' + String(Math.abs(account.openingCents) / 100) : String(account.openingCents / 100),
    openingDate: account.openingDate,
    creditLimit: account.creditLimit !== undefined ? String(account.creditLimit / 100) : '',
    billDay: String(account.billDay ?? 5),
    dueDay: String(account.dueDay ?? 23),
  }
  transferOpen.value = false
  reconcileId.value = ''
  formOpen.value = true
}

function parseSignedMoney(raw: string): number {
  const trimmed = raw.trim()
  if (!trimmed) return 0
  const neg = trimmed.startsWith('-') || trimmed.startsWith('−')
  const abs = parseMoney(trimmed.replace(/^[-−+]/, ''), true)
  return neg ? -abs : abs
}

function submitAccount() {
  try {
    formError.value = ''
    const openingCents = parseSignedMoney(form.value.opening)
    const existing = (ledger.value.accounts ?? []).find(item => item.id === editingId.value)
    const item: Account = {
      id: editingId.value || uuid(),
      name: form.value.name,
      kind: form.value.kind,
      icon: form.value.kind === 'debit' ? 'assets' : form.value.kind === 'cash' ? 'hand-coins' : 'wallet',
      order: existing?.order ?? (ledger.value.accounts?.length ?? 0) + 1,
      openingCents,
      openingDate: form.value.openingDate,
      lastReconciledDate: existing?.lastReconciledDate,
      archived: existing?.archived ?? false,
      ...(form.value.kind === 'credit'
        ? {
            creditLimit: form.value.creditLimit.trim() ? parseMoney(form.value.creditLimit, true) : undefined,
            billDay: Number(form.value.billDay || 5),
            dueDay: Number(form.value.dueDay || 23),
          }
        : {}),
    }
    const wasEdit = Boolean(editingId.value)
    edit(data => saveAccount(data, item))
    formOpen.value = false
    resetForm()
    notify(wasEdit ? t('账户已更新') : t('账户已添加'))
  } catch (problem) {
    formError.value = (problem as Error).message
  }
}

function toggleTransfer() {
  if (transferOpen.value) {
    transferOpen.value = false
    return
  }
  if (activeCards.value.length < 2) {
    notify(t('至少需要两个未归档账户才能转账'))
    return
  }
  transferFrom.value = activeCards.value[0].account.id
  transferTo.value = activeCards.value[1].account.id
  transferAmount.value = ''
  transferDate.value = today.value
  transferNote.value = ''
  transferError.value = ''
  formOpen.value = false
  reconcileId.value = ''
  transferOpen.value = true
}

function submitTransfer() {
  try {
    transferError.value = ''
    const cents = parseMoney(transferAmount.value)
    const toAcc = activeCards.value.find(row => row.account.id === transferTo.value)?.account
    const category = toAcc?.kind === 'credit' ? '信用卡还款' : '账户转账'
    edit(data => {
      saveEntry(
        data,
        {
          id: uuid(),
          date: transferDate.value,
          cents,
          flow: 'transfer',
          category,
          note: transferNote.value.trim() || (toAcc?.kind === 'credit' ? t('{name} 还款', { name: t(toAcc.name) }) : t('账户间转账')),
          accountId: transferFrom.value,
          toAccountId: transferTo.value,
        },
        today.value,
      )
    })
    transferOpen.value = false
    notify(t('已记入账户转账'))
  } catch (problem) {
    transferError.value = (problem as Error).message
  }
}

function startReconcile(account: Account, currentBalance: number) {
  if (reconcileId.value === account.id) {
    reconcileId.value = ''
    return
  }
  reconcileId.value = account.id
  reconcileActual.value = currentBalance < 0 ? '-' + String(Math.abs(currentBalance) / 100) : String(currentBalance / 100)
  reconcileError.value = ''
  formOpen.value = false
  transferOpen.value = false
}

function submitReconcile() {
  if (!reconcileTarget.value) return
  try {
    reconcileError.value = ''
    const actual = parseSignedMoney(reconcileActual.value)
    let res = { adjusted: false, diff: 0 }
    edit(data => {
      res = reconcileAccount(data, reconcileTarget.value!.account.id, actual, today.value, uuid())
    })
    reconcileId.value = ''
    notify(res.adjusted ? t('已核对并校准差额 {0}', { '0': plainMoney(res.diff) }) : t('账实一致，已更新核对日期'))
  } catch (problem) {
    reconcileError.value = (problem as Error).message
  }
}

function toggleArchive(id: string, archived: boolean) {
  try {
    edit(data => archiveAccount(data, id, archived))
    notify(archived ? t('账户已归档') : t('账户已恢复'))
  } catch (problem) {
    notify((problem as Error).message)
  }
}

function removeAccount(id: string) {
  try {
    edit(data => deleteAccount(data, id))
    confirmDeleteId.value = ''
    notify(t('账户已删除，历史流水保留'))
  } catch (problem) {
    notify((problem as Error).message)
  }
}

function goRepayCredit(account: Account, amountCents: number) {
  const from = activeCards.value.find(row => row.account.id !== account.id && row.account.kind !== 'credit')?.account.id || ''
  go('entry', {
    flow: 'transfer',
    accountId: from,
    toAccountId: account.id,
    ...(amountCents > 0 ? { amount: String(amountCents / 100) } : {}),
    note: t('{name} 还款', { name: t(account.name) }),
  })
}
</script>

<template>
  <PageShell :title="t('资金账户')" active="accounts" section="accounts">
    <template v-if="activeCards.length >= 2" #more>
      <button class="secondary" @click="toggleTransfer">{{t('账户转账')}}</button>
    </template>
    <template #action>
      <view class="choices">
        <button class="primary" @click="openCreate">
          <AppIcon v-if="!(formOpen && !editingId)" class="button-icon" src="/static/ui/plus.svg" />
          {{ formOpen && !editingId ? t('收起表单') : t('新增账户') }}
        </button>
      </view>
    </template>

    <view class="summary-band accounts-hero">
      <view class="accounts-hero-head">
        <view class="accounts-hero-icon"><AppIcon src="/static/ui/wallet.svg" /></view>
        <view class="grow">
          <text class="meta">{{t('账户可用资金')}}</text>
          <text class="amount">{{ dMoney(summary.cashAssets) }}</text>
          <text class="meta">
            {{t('已启用 {length} 个账户', { length: activeCards.length })}}
            <template v-if="summary.creditDebt > 0">{{' '+t('· 信用卡待还 {0}', { '0': (dMoney(summary.creditDebt)) })}}</template>
            <template v-if="summary.accountDeficit > 0">{{' '+t('· 负余额差额 {0}', { '0': (dMoney(summary.accountDeficit)) })}}</template>
            <template v-if="receivables.outstanding > 0">{{' '+t('· 借出待收 {0}', { '0': (dMoney(receivables.outstanding)) })}}</template>
          </text>
        </view>
        <button class="text-btn" @click="go('assets')">
          {{t('资产与持仓')}} <AppIcon class="inline-chevron" src="/static/ui/chevron-right.svg" />
        </button>
      </view>
      <view class="stats">
        <view class="stat">
          <text class="meta">{{t('账户净余额')}}</text>
          <text class="value" :class="summary.totalNet < 0 ? 'negative' : ''">{{ dMoney(summary.totalNet) }}</text>
        </view>
        <view class="stat">
          <text class="meta">{{t('单独记录的资产')}}</text>
          <text class="value">{{ dMoney(debts.holdingAssets) }}</text>
        </view>
        <view class="stat">
          <text class="meta">{{t('总资产减去欠款')}}</text>
          <text class="value" :class="debts.netWorth < 0 ? 'negative' : 'positive'">{{ dMoney(debts.netWorth) }}</text>
        </view>
      </view>
    </view>

    <view v-if="formOpen" class="panel account-subpanel">
      <view class="section-title">
        <text>{{ editingId ? t('编辑账户') : t('新增账户') }}</text>
        <button class="text-btn" @click="formOpen = false">{{t('取消')}}</button>
      </view>
      <view class="form-grid">
        <ChipField
          :label="t('账户类型')"
          :options="kindLabels"
          :index="kindKeys.indexOf(form.kind)"
          @choose="idx => { form.kind = kindKeys[idx] }"
        />
        <label class="field">
          <text class="field-label">{{t('账户名称')}}</text>
          <input v-model="form.name" maxlength="60" :placeholder="t('如：微信零钱 / 招行储蓄卡')" />
        </label>
        <label class="field">
          <text class="field-label">{{ form.kind === 'credit' ? t('开始记账时的余额（元，欠款填负数）') : t('开始记账时的余额（元）') }}</text>
          <input v-model="form.opening" type="text" inputmode="decimal" placeholder="0.00" />
        </label>
        <DateField v-model="form.openingDate" :label="t('开始记账日期')" :end="today" />
        <text class="meta full">{{t('填写开始记账当天的余额，后续收支会在此基础上计算。{0}', { '0': (editingId?t('如果只是核对今天的实际余额，请使用账户卡片上的“核对余额”。'):t('已经单独记为资产的定期、理财和基金，不要再算入这里。')) })}}</text>
        <text v-if="form.kind==='invest'" class="meta full">{{t('这里只记投资账户中尚未买入产品的资金；已购买的产品请在“资产与持仓”中登记。')}}</text>
        <template v-if="form.kind === 'credit'">
          <label class="field">
            <text class="field-label">{{t('信用额度（元，选填）')}}</text>
            <input v-model="form.creditLimit" type="digit" placeholder="20000" />
          </label>
          <label class="field">
            <text class="field-label">{{t('每月账单日（1-31）')}}</text>
            <input v-model="form.billDay" type="number" placeholder="5" />
          </label>
          <label class="field">
            <text class="field-label">{{t('每月还款日（1-31）')}}</text>
            <input v-model="form.dueDay" type="number" placeholder="23" />
          </label>
        </template>
        <text v-if="formError" class="error full" role="alert">{{ formError }}</text>
        <view class="toolbar full account-panel-actions">
          <button class="primary" @click="submitAccount">{{ editingId ? t('保存修改') : t('确认添加') }}</button>
          <button class="secondary" @click="formOpen = false">{{t('取消')}}</button>
        </view>
      </view>
    </view>

    <view v-if="transferOpen" class="panel account-subpanel">
      <view class="section-title">
        <text>{{t('账户间转账 / 信用卡还款')}}</text>
        <button class="text-btn" @click="transferOpen = false">{{t('取消')}}</button>
      </view>
      <view class="form-grid">
        <view class="field full">
          <text class="field-label">{{t('转出账户')}}</text>
          <view class="choices">
            <button
              v-for="row in activeCards"
              :key="'from-' + row.account.id"
              class="chip"
              :class="{ on: transferFrom === row.account.id }"
              @click="transferFrom = row.account.id"
            >
              {{ t(row.account.name) }}
            </button>
          </view>
        </view>
        <view class="field full">
          <text class="field-label">{{t('转入账户')}}</text>
          <view class="choices">
            <button
              v-for="row in activeCards"
              :key="'to-' + row.account.id"
              class="chip"
              :class="{ on: transferTo === row.account.id }"
              @click="transferTo = row.account.id"
            >
              {{ t(row.account.name) }}
            </button>
          </view>
        </view>
        <label class="field">
          <text class="field-label">{{t('转账金额（元）')}}</text>
          <input v-model="transferAmount" type="digit" placeholder="0.00" />
        </label>
        <DateField v-model="transferDate" :label="t('日期')" :end="today" />
        <label class="field full">
          <text class="field-label">{{t('备注（选填）')}}</text>
          <input v-model="transferNote" maxlength="120" :placeholder="t('如：零钱提现 / 还信用卡')" />
        </label>
        <text v-if="transferError" class="error full" role="alert">{{ transferError }}</text>
        <view class="toolbar full account-panel-actions">
          <button class="primary" @click="submitTransfer">{{t('确认转账')}}</button>
          <button class="secondary" @click="transferOpen = false">{{t('取消')}}</button>
        </view>
      </view>
    </view>

    <view v-if="reconcileTarget" class="panel account-subpanel">
      <view class="section-title">
        <text>{{t('核对余额 · {name}', { name: t(reconcileTarget.account.name) })}}</text>
        <button class="text-btn" @click="reconcileId = ''">{{t('取消')}}</button>
      </view>
      <view class="form-grid">
        <view class="field">
          <text class="field-label">{{t('当前账面余额')}}</text>
          <text class="strong num">{{ plainMoney(reconcileTarget.balance) }}</text>
        </view>
        <label class="field">
          <text class="field-label">{{t('实际余额（元，欠款填负数）')}}</text>
          <input v-model="reconcileActual" type="text" inputmode="decimal" placeholder="0.00" />
        </label>
        <text v-if="reconcilePreviewDiff !== null" class="meta full">
          {{ reconcilePreviewDiff === 0 ? t('账实一致，保存后将更新核对日期。') : t('差额 {0}，将自动生成一条不计入消费分类的「余额校准」流水。', { '0': plainMoney(reconcilePreviewDiff) }) }}
        </text>
        <text v-if="reconcileError" class="error full" role="alert">{{ reconcileError }}</text>
        <view class="toolbar full account-panel-actions">
          <button class="primary" @click="submitReconcile">{{t('确认核对')}}</button>
          <button class="secondary" @click="reconcileId = ''">{{t('取消')}}</button>
        </view>
      </view>
    </view>

    <view v-if="activeCards.length" class="account-grid">
      <view v-for="card in activeCards" :key="card.account.id" class="panel account-card">
        <view class="account-card-head">
          <view class="grow">
            <view class="account-title-row">
              <text class="h2">{{ t(card.account.name) }}</text>
              <text class="account-kind-tag">{{ t(accountKinds[card.account.kind]) }}</text>
            </view>
            <text class="meta">
              {{ card.account.lastReconciledDate ? t('上次核对 {lastReconciledDate}', { lastReconciledDate: card.account.lastReconciledDate }) : t('尚未核对余额') }}
            </text>
          </view>
          <text class="account-balance num" :class="card.balance < 0 ? 'negative' : 'positive'">{{ dMoney(card.balance) }}</text>
        </view>

        <view v-if="card.stmt" class="credit-box">
          <view class="pair">
            <text>{{t('本期账单待还（{dueDate} 到期）', { dueDate: card.stmt.dueDate })}}</text>
            <text class="strong num" :class="card.stmt.statementRemaining > 0 ? 'negative' : 'positive'">
              {{ card.stmt.statementRemaining > 0 ? dMoney(card.stmt.statementRemaining) : t('已还清') }}
            </text>
          </view>
          <view class="pair">
            <text>{{t('账单日 {0} 日 · 未出账消费', { '0': (card.account.billDay || 1) })}}</text>
            <text class="num">{{ dMoney(card.stmt.unbilledSpend) }}</text>
          </view>
          <view v-if="card.stmt.availableCredit !== null" class="pair">
            <text>{{t('可用信用额度')}}</text>
            <text class="num">{{ dMoney(card.stmt.availableCredit) }}</text>
          </view>
        </view>

        <view class="toolbar account-card-actions">
          <button v-if="card.stmt" class="primary" @click="goRepayCredit(card.account, card.stmt.statementRemaining || card.stmt.currentDebt)">
            {{t('去还款')}}
          </button>
          <button class="secondary" @click="startReconcile(card.account, card.balance)">{{t('核对余额')}}</button>
          <button class="secondary" @click="go('entry', { accountId: card.account.id })">{{t('记一笔')}}</button>
          <button class="text-btn" @click="go('ledger', { accountId: card.account.id })">{{t('查流水')}}</button>
          <!-- Less frequent actions fold into ⋯. -->
          <button class="text-btn" :aria-expanded="moreCardId === card.account.id" :aria-label="t('更多操作')" @click="moreCardId = moreCardId === card.account.id ? '' : card.account.id">⋯</button>
          <template v-if="moreCardId === card.account.id">
            <button class="text-btn" @click="startEdit(card.account)">{{t('编辑')}}</button>
            <button class="text-btn" @click="toggleArchive(card.account.id, true)">{{t('归档')}}</button>
            <button class="text-btn danger-text" @click="confirmDeleteId = confirmDeleteId === card.account.id ? '' : card.account.id">{{t('删除')}}</button>
          </template>
        </view>

        <view v-if="confirmDeleteId === card.account.id" class="notice account-delete-notice">
          <text class="strong">{{t('确认删除「{name}」？', { name: t(card.account.name) })}}</text>
          <text class="meta">{{t('仅移除账户卡片，已记录的历史流水不受影响。')}}</text>
          <view class="toolbar">
            <button class="danger" @click="removeAccount(card.account.id)">{{t('确认删除')}}</button>
            <button class="secondary" @click="confirmDeleteId = ''">{{t('取消')}}</button>
          </view>
        </view>
      </view>
    </view>

    <view v-else class="panel empty account-empty">
      <view class="accounts-hero-icon"><AppIcon src="/static/ui/wallet.svg" /></view>
      <text class="h2">{{t('还没有创建资金账户')}}</text>
      <text class="meta">{{t('账户是可选功能：建立后可自动计算各卡余额、信用卡本期账单，并支持随时核对余额。')}}</text>
      <SwitchField v-model="withPresetCredit" :label="t('同时创建一张默认信用卡账户')" />
      <view class="toolbar">
        <button class="primary" @click="createPresets">{{t('一键创建常用账户（微信 / 支付宝 / 储蓄卡 / 现金）')}}</button>
        <button class="secondary" @click="openCreate">{{t('手动新增账户')}}</button>
      </view>
    </view>

    <view v-if="snapshots.length >= 2" class="panel snapshot-panel">
      <view class="section-title">
        <text>{{t('月度净资产快照')}}</text>
        <text class="meta">{{t('每月自动记录')}}</text>
      </view>
      <view v-for="snap in snapshots" :key="snap.id" class="pair snapshot-row">
        <text>{{ snap.id }}（{{ snap.date }}）</text>
        <text class="num" :class="snap.netWorthCents < 0 ? 'negative' : 'positive'">{{ dMoney(snap.netWorthCents) }}</text>
      </view>
    </view>

    <view v-if="archivedRows.length" class="panel snapshot-panel">
      <view class="section-title">
        <text>{{t('已归档账户（{length}）', { length: archivedRows.length })}}</text>
        <button class="text-btn" @click="showArchived = !showArchived">{{ showArchived ? t('收起') : t('展开') }}</button>
      </view>
      <template v-if="showArchived">
        <view v-for="row in archivedRows" :key="row.account.id" class="row">
          <view class="grow">
            <text class="strong">{{ t(row.account.name) }}</text>
            <text class="meta">{{t('{0} · 余额 {1}', { '0': accountKinds[row.account.kind], '1': (dMoney(row.balance)) })}}</text>
          </view>
          <button class="secondary" @click="toggleArchive(row.account.id, false)">{{t('恢复')}}</button>
        </view>
      </template>
    </view>
  </PageShell>
</template>

<style>
.accounts-hero { margin-top: 0 }
.accounts-hero-head { display: flex; align-items: flex-start; gap: 16px }
.accounts-hero-icon { display: grid; place-items: center; width: 52px; height: 52px; border-radius: 16px; background: var(--accent-soft); color: var(--accent); flex: none }
.accounts-hero-icon .app-icon { width: 26px; height: 26px }
.accounts-hero-head .amount { margin: 4px 0 }
.account-subpanel { margin-bottom: 20px }
.account-panel-actions { margin-bottom: 0 }
.account-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 18px }
.account-card { display: flex; flex-direction: column; gap: 14px; padding: 22px }
.account-card-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px }
.account-title-row { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; margin-bottom: 2px }
.account-kind-tag { border: 1px solid var(--border); border-radius: 6px; padding: 2px 7px; font-size: 12px; color: var(--text-muted) }
.account-balance { font-size: 24px; font-weight: 650; flex: none }
.credit-box { background: var(--surface-soft); border-radius: 12px; padding: 10px 14px }
.credit-box .pair { padding: 6px 0; border-bottom: 1px solid var(--border); font-size: 12px }
.credit-box .pair:last-child { border-bottom: 0 }
.account-card-actions { margin: 0; padding-top: 12px; border-top: 1px solid var(--border); gap: 8px }
.account-card-actions .primary, .account-card-actions .secondary { min-height: 40px; padding: 8px 12px; font-size: 13px }
.account-card-actions .danger-text { color: var(--negative) }
.account-card-actions .text-btn { min-height: 36px; font-size: 12px }
.account-delete-notice { margin: 4px 0 0 }
.account-delete-notice .toolbar { margin-bottom: 0 }
.account-empty { display: flex; flex-direction: column; align-items: center; gap: 12px; padding: 36px 20px }
.snapshot-panel { margin-top: 20px }
.snapshot-row { padding: 11px 0; border-bottom: 1px solid var(--border) }
.snapshot-row:last-child { border-bottom: 0 }
@media (max-width: 900px) {
  .account-grid { grid-template-columns: minmax(0, 1fr) }
}
@media (max-width: 600px) {
  .accounts-hero-head { flex-wrap: wrap }
  .accounts-hero-head > .grow { flex-basis: calc(100% - 68px) }
  .accounts-hero-head > .text-btn { margin-left: auto }
  .accounts-hero .stats { flex-direction: column; gap: 12px }
  .accounts-hero .stat { display: flex; justify-content: space-between; align-items: baseline; gap: 12px; min-width: 0 }
  .accounts-hero .stat .value { white-space: nowrap }
  .account-card { padding: 18px 16px }
  .account-balance { font-size: 21px }
}
</style>
