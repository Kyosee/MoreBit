import { t } from './i18n.ts'
import { ref } from 'vue'
import { randomBytes, sha256Hex } from './webdav-crypto.ts'

const appLockKey = 'morebit.applock.v1'

type StoredPin = { salt: string; hash: string }

function readStoredPin(): StoredPin | null {
  try {
    if (typeof uni === 'undefined') return null
    const raw = uni.getStorageSync(appLockKey)
    if (!raw) return null
    const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw
    if (parsed && typeof parsed.salt === 'string' && typeof parsed.hash === 'string') return parsed
  } catch { /* ignore */ }
  return null
}

export const appLocked = ref<boolean>(Boolean(readStoredPin()))

export function hasAppPin(): boolean {
  return readStoredPin() !== null
}

function validatePinFormat(pin: string) {
  if (!/^\d{4,8}$/.test(pin.trim())) throw new Error(t('应用锁密码需为 4 至 8 位数字'))
}

export async function setAppPin(pin: string) {
  const clean = pin.trim()
  validatePinFormat(clean)
  const bytes = await randomBytes(12)
  let salt = ''
  for (let i = 0; i < bytes.length; i++) salt += bytes[i].toString(16).padStart(2, '0')
  const hash = sha256Hex(`${salt}:${clean}`)
  uni.setStorageSync(appLockKey, JSON.stringify({ salt, hash }))
  appLocked.value = false
}

export function verifyAppPin(pin: string): boolean {
  const saved = readStoredPin()
  if (!saved) return true
  const computed = sha256Hex(`${saved.salt}:${pin.trim()}`)
  return computed === saved.hash
}

export function unlockApp(pin: string): boolean {
  if (!verifyAppPin(pin)) return false
  appLocked.value = false
  return true
}

export function lockApp() {
  if (hasAppPin()) appLocked.value = true
}

export function clearAppPin(currentPin?: string) {
  const saved = readStoredPin()
  if (saved && (!currentPin || !verifyAppPin(currentPin))) {
    throw new Error(t('原密码不正确，无法关闭应用锁'))
  }
  uni.removeStorageSync?.(appLockKey)
  appLocked.value = false
}
