import shell from './shell.ts'
import overview from './overview.ts'
import accounts from './accounts.ts'
import ledger from './ledger.ts'
import plan from './plan.ts'
import settings from './settings.ts'
import assets from './assets.ts'
import values from './values.ts'
import native from './native.ts'

/** English text keyed by the Chinese source text. A missing key falls back to Chinese. */
export default { ...values, ...native, ...shell, ...overview, ...accounts, ...ledger, ...plan, ...settings, ...assets } as Record<string, string>
