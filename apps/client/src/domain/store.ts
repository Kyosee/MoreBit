import { computed, reactive, ref } from 'vue'
import { emptyLedger, localDay, type Ledger } from './finance'

const storeKey = 'morebit.ledger.v1'
const collections = ['entries', 'holdings', 'wishes', 'plans','outfits','purchases'] as const
export type Change = { key: string; opId: string; base: number; value: any }
export type Remote = { key: string; version: number; value: any }
type Connection = { server: string; account: string; token: string }
type Device = { ledger: Ledger; versions: Record<string, number>; pending: Record<string, Change>; conflicts: Record<string, Remote>; cursor: number; connection: Connection | null }
const fresh = (): Device => ({ ledger: emptyLedger(), versions: {}, pending: {}, conflicts: {}, cursor: 0, connection: null })
const copy = <T>(value: T): T => JSON.parse(JSON.stringify(value))
function read(): Device {
  const stored = uni.getStorageSync(storeKey)
  if (!stored) return fresh()
  const value = typeof stored === 'string' ? JSON.parse(stored) : stored
  if (!value.ledger || !Array.isArray(value.ledger.entries) || !Array.isArray(value.ledger.holdings)) throw new Error('本机账本无法读取，请保留应用数据')
  value.ledger.outfits ??= []
  value.ledger.purchases ??= []
  value.ledger.rewardDays ??= []
  return value
}
export const device = reactive<Device>(read())
export const ledger = computed(() => device.ledger)
export const today = ref(localDay())
export const busy = ref(false)
export const syncMessage = ref('')
export function uuid(): string {
  return globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}-${Math.random().toString(36).slice(2)}`
}
export function flatten(data: Ledger) {
  const rows = new Map<string, any>()
  for (const name of collections) for (const item of data[name]) rows.set(`${name}/${item.id}`, item)
  for (const date of data.zeroDays) rows.set(`days/${date}`, date)
  for (const date of data.rewardDays) rows.set(`rewards/${date}`,date)
  for (const [name, value] of Object.entries(data.preferences)) rows.set(`prefs/${name}`, value)
  return rows
}
function install(state: Device) {
  try { uni.setStorageSync(storeKey, JSON.stringify(state)) }
  catch { throw new Error('本机保存失败，请检查设备剩余空间后重试') }
  Object.assign(device, state)
}
export function edit(apply: (data: Ledger) => void) {
  const next = copy(device), before = flatten(next.ledger)
  const after = copy(next.ledger)
  apply(after)
  after.rewardDays=[...new Set([...after.rewardDays,...next.ledger.entries.map(e=>e.date),...after.entries.map(e=>e.date),...next.ledger.zeroDays,...after.zeroDays])]
  const rows = flatten(after)
  for (const key of new Set([...before.keys(), ...rows.keys()])) {
    const value = rows.get(key) ?? null
    if (JSON.stringify(before.get(key) ?? null) === JSON.stringify(value)) continue
    next.pending[key] = { key, value, base: next.versions[key] ?? 0, opId: uuid() }
  }
  next.ledger = after
  install(next)
  scheduleSync()
}
function applyRow(target: Ledger, row: Remote) {
  const [group, id] = row.key.split('/')
  if(group==='rewards'){
    if(row.value!==null&&!target.rewardDays.includes(id))target.rewardDays.push(id)
  } else if (group === 'days') {
    target.zeroDays = target.zeroDays.filter(date => date !== id)
    if (row.value !== null) target.zeroDays.push(id)
  } else if (group === 'prefs' && Object.hasOwn(target.preferences, id)) {
    if (row.value !== null) Object.assign(target.preferences, { [id]: row.value })
  } else if (collections.includes(group as typeof collections[number])) {
    const list: {id: string}[] = target[group as typeof collections[number]]
    const position = list.findIndex(item => item.id === id)
    if (position >= 0) {
      if (row.value === null) list.splice(position, 1)
      else list.splice(position, 1, row.value)
    } else if (row.value !== null) list.push(row.value)
  }
}
function canonicalServer(url: string) {
  const server = url.trim().replace(/\/+$/, '')
  if (!/^https:\/\/[A-Za-z0-9.-]+(?::\d{1,5})?$/.test(server) && !/^http:\/\/(?:localhost|127\.0\.0\.1)(?::\d{1,5})?$/.test(server)) throw new Error('请输入同步服务的 HTTPS 地址')
  return server
}
function request(server: string, path: string, data: object, token = ''): Promise<any> {
  return new Promise((resolve, reject) => {
    uni.request({ url: server + '/api/' + path, method: 'POST', data, timeout: 20000,
      header: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
      success(response) {
        const body = response.data as any
        if (response.statusCode >= 200 && response.statusCode < 300 && body && typeof body === 'object') resolve(body)
        else reject(new Error(body?.error ?? `服务返回 ${response.statusCode}`))
      },
      fail() { reject(new Error('暂时无法连接服务，待同步记录已保存在本机')) }
    })
  })
}
export async function connect(address: string, email: string, password: string, register: boolean) {
  const server = canonicalServer(address), account = email.trim().toLowerCase()
  if (device.connection && (device.connection.server !== server || device.connection.account !== account)) throw new Error('本账本已关联其他账号或服务')
  const response = await request(server, register ? 'register' : 'login', { email: account, password })
  if (typeof response.token !== 'string' || !response.token) throw new Error('登录结果缺少会话信息')
  const next = copy(device)
  next.connection = { server, account, token: response.token }
  install(next)
  await sync()
}
export function disconnect() {
  if (!device.connection) return
  const {server,token} = device.connection
  const next = copy(device)
  next.connection!.token = ''
  install(next)
  if(token)void request(server,'logout',{},token).catch(()=>{})
}
let timer: ReturnType<typeof setTimeout> | undefined
export function scheduleSync() {
  clearTimeout(timer)
  if (device.connection?.token) timer = setTimeout(() => { void sync().catch(() => {}) }, 900)
}
export async function sync() {
  if (busy.value || !device.connection?.token) return
  const connection = { ...device.connection }
  busy.value = true
  try {
    let more = false
    do {
      const rank=(key:string)=>key.startsWith('outfits/')?3:key.startsWith('purchases/')?2:key.startsWith('rewards/')?1:0
      const batch = Object.values(device.pending).filter(change => !device.conflicts[change.key]).sort((a,b)=>rank(a.key)-rank(b.key)).slice(0, 100).map(copy)
      const sent = new Map(batch.map(change => [change.key, change]))
      const result = await request(connection.server, 'sync', { cursor: device.cursor, changes: batch }, connection.token)
      if (device.connection?.token !== connection.token) return
      if (!Array.isArray(result.changes) || !Array.isArray(result.conflicts) || !Array.isArray(result.accepted) || !Number.isSafeInteger(result.cursor)) throw new Error('同步响应无效，已保留本机更改')
      const next = copy(device)
      for (const accepted of result.accepted as {key: string; version: number; opId: string}[]) {
        const pending = next.pending[accepted.key]
        if (!pending) continue
        if (pending.opId === accepted.opId) delete next.pending[accepted.key]
        else if (sent.get(accepted.key)?.opId === accepted.opId) pending.base = accepted.version
      }
      for (const remote of result.changes as Remote[]) {
        if (remote.version <= (next.versions[remote.key] ?? 0)) continue
        const pending = next.pending[remote.key]
        if (!pending) applyRow(next.ledger, remote)
        else if (pending.base < remote.version) next.conflicts[remote.key] = remote
        next.versions[remote.key] = remote.version
      }
      for (const remote of result.conflicts as Remote[]) {
        const authoritative=remote.key.startsWith('purchases/')||remote.key.startsWith('rewards/')||result.denied?.includes(remote.key)
        if(authoritative&&next.pending[remote.key]?.opId===sent.get(remote.key)?.opId){
          applyRow(next.ledger,remote);delete next.pending[remote.key];delete next.conflicts[remote.key];next.versions[remote.key]=remote.version
          if(remote.key.startsWith('purchases/')&&remote.value===null)uni.showToast({title:'金币已在另一台设备使用，本次兑换已退回',icon:'none'})
          continue
        }
        next.conflicts[remote.key] = remote
        next.versions[remote.key] = remote.version
      }
      next.cursor = result.cursor
      install(next)
      more = Boolean(result.more) || Object.keys(device.pending).some(key => !device.conflicts[key])
      if (more && !result.more && batch.length && !result.accepted.length && !result.conflicts.length) throw new Error('服务未确认本次更改')
    } while (more)
    syncMessage.value = Object.keys(device.conflicts).length ? '有记录需要核对' : '已同步'
  } catch (error) { syncMessage.value = (error as Error).message; throw error }
  finally { busy.value = false }
}
export function resolveConflict(key: string, keepLocal: boolean) {
  const next = copy(device), remote = next.conflicts[key]
  if (!remote) return
  if (keepLocal && next.pending[key]) {
    next.pending[key].base = remote.version
    next.pending[key].opId = uuid()
  } else {
    applyRow(next.ledger, remote)
    delete next.pending[key]
  }
  delete next.conflicts[key]
  install(next)
  scheduleSync()
}
