import { t } from './i18n.ts'
import { ctr, gcm } from '@noble/ciphers/aes'
import { hmac } from '@noble/hashes/hmac'
import { pbkdf2Async } from '@noble/hashes/pbkdf2'
import { sha256 } from '@noble/hashes/sha256'
import { bytesToHex } from '@noble/hashes/utils'
import { DavError } from './webdav.ts'

export type EncryptedDavEnvelope = {
  format: 'morebit-webdav-e2e'
  version: 1
  alg?: 'AES-256-GCM' | 'AES-256-CTR-HMAC-PBKDF2'
  kdf: 'PBKDF2-SHA256'
  iterations: number
  salt: string
  iv: string
  ciphertext: string
  mac?: string
}

const textEncoder = typeof TextEncoder !== 'undefined' ? new TextEncoder() : null
const textDecoder = typeof TextDecoder !== 'undefined' ? new TextDecoder() : null

export function encodeUtf8(value: string): Uint8Array {
  if (textEncoder) return textEncoder.encode(value)
  const hex = unescape(encodeURIComponent(value))
  const out = new Uint8Array(hex.length)
  for (let i = 0; i < hex.length; i++) out[i] = hex.charCodeAt(i)
  return out
}

export function decodeUtf8(bytes: Uint8Array): string {
  if (textDecoder) return textDecoder.decode(bytes)
  let raw = ''
  for (let i = 0; i < bytes.length; i++) raw += String.fromCharCode(bytes[i])
  return decodeURIComponent(escape(raw))
}

const b64Alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'

function toBase64(bytes: Uint8Array): string {
  let out = ''
  for (let i = 0; i < bytes.length; i += 3) {
    const a = bytes[i]
    const b = i + 1 < bytes.length ? bytes[i + 1] : NaN
    const c = i + 2 < bytes.length ? bytes[i + 2] : NaN
    out += b64Alphabet[a >> 2]
      + b64Alphabet[((a & 3) << 4) | (Number.isNaN(b) ? 0 : b >> 4)]
      + (Number.isNaN(b) ? '=' : b64Alphabet[((b & 15) << 2) | (Number.isNaN(c) ? 0 : c >> 6)])
      + (Number.isNaN(c) ? '=' : b64Alphabet[c & 63])
  }
  return out
}

function fromBase64(encoded: string): Uint8Array {
  const clean = encoded.replace(/[\r\n\s]/g, '')
  const out: number[] = []
  for (let i = 0; i < clean.length; i += 4) {
    const c0 = b64Alphabet.indexOf(clean[i])
    const c1 = b64Alphabet.indexOf(clean[i + 1])
    const c2 = clean[i + 2] === '=' ? -1 : b64Alphabet.indexOf(clean[i + 2])
    const c3 = clean[i + 3] === '=' ? -1 : b64Alphabet.indexOf(clean[i + 3])
    if (c0 < 0 || c1 < 0 || (clean[i + 2] !== '=' && c2 < 0) || (clean[i + 3] !== '=' && c3 < 0)) {
      throw new DavError(t('密文格式损坏'))
    }
    out.push((c0 << 2) | (c1 >> 4))
    if (c2 >= 0) out.push(((c1 & 15) << 4) | (c2 >> 2))
    if (c3 >= 0) out.push(((c2 & 3) << 6) | c3)
  }
  return new Uint8Array(out)
}

type WeChatCrypto = {
  getRandomValues(options: { length: number; success(result: { randomValues: ArrayBuffer }): void; fail(): void }): void
}
declare const wx: WeChatCrypto | undefined

export async function randomBytes(length: number): Promise<Uint8Array> {
  if (globalThis.crypto?.getRandomValues) return globalThis.crypto.getRandomValues(new Uint8Array(length))
  const unavailable = () => new DavError(t('设备无法提供安全随机数，请更新客户端后重试'))
  if (typeof wx === 'undefined' || !wx?.getRandomValues) throw unavailable()
  return new Promise((resolve, reject) => wx.getRandomValues({
    length,
    success: ({ randomValues }) => randomValues?.byteLength === length ? resolve(new Uint8Array(randomValues)) : reject(unavailable()),
    fail: () => reject(unavailable()),
  }))
}

export function sha256Hex(value: string): string {
  return bytesToHex(sha256(encodeUtf8(value)))
}

function constantTimeEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false
  let diff = 0
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i]
  return diff === 0
}

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const copy = new Uint8Array(bytes.byteLength)
  copy.set(bytes)
  return copy.buffer
}

async function deriveAesKey(passphrase: string, salt: Uint8Array, iterations: number, usage: ('encrypt' | 'decrypt')[]): Promise<CryptoKey> {
  const subtle = globalThis.crypto!.subtle
  const baseKey = await subtle.importKey('raw', toArrayBuffer(encodeUtf8(passphrase)), 'PBKDF2', false, ['deriveKey'])
  return subtle.deriveKey(
    { name: 'PBKDF2', salt: toArrayBuffer(salt), iterations, hash: 'SHA-256' },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    usage,
  )
}

export function isEncryptedDav(raw: string): boolean {
  try {
    const parsed = JSON.parse(raw)
    return !!parsed && parsed.format === 'morebit-webdav-e2e'
  } catch {
    return false
  }
}

export async function encryptDavPayload(
  plaintext: string,
  passphrase: string,
  iterations?: number,
  options?: { forcePureJs?: boolean },
): Promise<string> {
  if (!passphrase || !passphrase.trim()) throw new DavError(t('请输入端到端加密口令'))
  const subtle = !options?.forcePureJs ? globalThis.crypto?.subtle : undefined
  const salt = await randomBytes(16)

  if (subtle) {
    const kdfIterations = iterations ?? 310000
    const iv = await randomBytes(12)
    const key = await deriveAesKey(passphrase, salt, kdfIterations, ['encrypt'])
    const encrypted = await subtle.encrypt({ name: 'AES-GCM', iv: toArrayBuffer(iv) }, key, toArrayBuffer(encodeUtf8(plaintext)))
    const envelope: EncryptedDavEnvelope = {
      format: 'morebit-webdav-e2e',
      version: 1,
      alg: 'AES-256-GCM',
      kdf: 'PBKDF2-SHA256',
      iterations: kdfIterations,
      salt: toBase64(salt),
      iv: toBase64(iv),
      ciphertext: toBase64(new Uint8Array(encrypted)),
    }
    return JSON.stringify(envelope)
  }

  // Pure-JS Encrypt-then-MAC fallback for environments without WebCrypto (e.g. WeChat Mini Program)
  const kdfIterations = iterations ?? 100000
  const iv = await randomBytes(16)
  const keyMaterial = await pbkdf2Async(sha256, encodeUtf8(passphrase), salt, { c: kdfIterations, dkLen: 64 })
  const encKey = keyMaterial.subarray(0, 32)
  const macKey = keyMaterial.subarray(32, 64)
  const ciphertext = ctr(encKey, iv).encrypt(encodeUtf8(plaintext))
  const authInput = new Uint8Array(salt.length + iv.length + ciphertext.length)
  authInput.set(salt)
  authInput.set(iv, salt.length)
  authInput.set(ciphertext, salt.length + iv.length)
  const mac = hmac(sha256, macKey, authInput)
  const envelope: EncryptedDavEnvelope = {
    format: 'morebit-webdav-e2e',
    version: 1,
    alg: 'AES-256-CTR-HMAC-PBKDF2',
    kdf: 'PBKDF2-SHA256',
    iterations: kdfIterations,
    salt: toBase64(salt),
    iv: toBase64(iv),
    ciphertext: toBase64(ciphertext),
    mac: toBase64(mac),
  }
  return JSON.stringify(envelope)
}

export async function decryptDavPayload(raw: string, passphrase: string): Promise<string> {
  if (!passphrase || !passphrase.trim()) throw new DavError(t('云端账本已加密，请输入端到端加密口令'))
  let envelope: EncryptedDavEnvelope
  try {
    envelope = JSON.parse(raw)
  } catch {
    throw new DavError(t('云端密文不是有效 JSON，未改动本机数据'))
  }
  if (!envelope || envelope.format !== 'morebit-webdav-e2e' || envelope.version !== 1
    || !Number.isSafeInteger(envelope.iterations) || envelope.iterations < 10000 || envelope.iterations > 2000000
    || typeof envelope.salt !== 'string' || typeof envelope.iv !== 'string' || typeof envelope.ciphertext !== 'string') {
    throw new DavError(t('云端加密账本格式不兼容，未改动本机数据'))
  }

  const salt = fromBase64(envelope.salt)
  const iv = fromBase64(envelope.iv)
  const ciphertext = fromBase64(envelope.ciphertext)

  if (envelope.alg === 'AES-256-CTR-HMAC-PBKDF2') {
    if (typeof envelope.mac !== 'string') throw new DavError(t('云端密文缺少完整性校验，未改动本机数据'))
    const keyMaterial = await pbkdf2Async(sha256, encodeUtf8(passphrase), salt, { c: envelope.iterations, dkLen: 64 })
    const encKey = keyMaterial.subarray(0, 32)
    const macKey = keyMaterial.subarray(32, 64)
    const authInput = new Uint8Array(salt.length + iv.length + ciphertext.length)
    authInput.set(salt)
    authInput.set(iv, salt.length)
    authInput.set(ciphertext, salt.length + iv.length)
    const expectedMac = hmac(sha256, macKey, authInput)
    if (!constantTimeEqual(expectedMac, fromBase64(envelope.mac))) {
      throw new DavError(t('端到端加密口令不正确或云端密文已损坏，未改动本机数据'))
    }
    return decodeUtf8(ctr(encKey, iv).decrypt(ciphertext))
  }

  if (envelope.alg && envelope.alg !== 'AES-256-GCM') throw new DavError(t('不支持的云端加密格式'))
  try {
    if (!globalThis.crypto?.subtle) {
      const key = await pbkdf2Async(sha256, encodeUtf8(passphrase), salt, { c: envelope.iterations, dkLen: 32 })
      return decodeUtf8(gcm(key, iv).decrypt(ciphertext))
    }
    const key = await deriveAesKey(passphrase, salt, envelope.iterations, ['decrypt'])
    const decrypted = await globalThis.crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: toArrayBuffer(iv) },
      key,
      toArrayBuffer(ciphertext),
    )
    return decodeUtf8(new Uint8Array(decrypted))
  } catch (error) {
    if (error instanceof DavError) throw error
    throw new DavError(t('端到端加密口令不正确或云端密文已损坏，未改动本机数据'))
  }
}
