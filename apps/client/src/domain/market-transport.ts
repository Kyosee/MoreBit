import { t } from './i18n.ts'
import { marketUrl, type MarketResource } from './market.ts'

export async function requestMarket(resource: MarketResource, code: string): Promise<unknown> {
  const url = marketUrl(resource, code)
  // #ifdef H5
  const native = (window as any).__TAURI__?.core
  if (native) {
    try { return JSON.parse(await native.invoke('market_request', { resource, code })) }
    catch (error) { throw Error(typeof error === 'string' ? t(error) : t('行情暂不可用，已保留原记录')) }
  }
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), 12000)
  try {
    const response = await fetch(url, { signal: controller.signal, credentials: 'omit', referrerPolicy: 'no-referrer' })
    if (!response.ok) throw Error(t('行情服务暂不可用'))
    const body = await response.text()
    if (body.length > 256 * 1024) throw Error(t('行情响应异常'))
    return JSON.parse(body)
  } catch { throw Error(t('行情暂不可用，请检查网络或稍后重试；可手动填写')) }
  finally { clearTimeout(timeout) }
  // #endif
  // #ifndef H5
  return new Promise((resolve, reject) => uni.request({
    url, method: 'GET', timeout: 12000,
    success(response) {
      if (response.statusCode !== 200) { reject(Error(t('行情服务暂不可用'))); return }
      try {
        const body = typeof response.data === 'string' ? response.data : JSON.stringify(response.data)
        if (body.length > 256 * 1024) throw Error(t('行情响应异常'))
        resolve(JSON.parse(body))
      } catch { reject(Error(t('行情响应异常，已保留原记录'))) }
    },
    fail() { reject(Error(t('无法连接行情，请检查网络及小程序合法域名配置'))) },
  }))
  // #endif
}
