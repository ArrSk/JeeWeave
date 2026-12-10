import { mkdir } from 'node:fs/promises'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { startWorkbench } from './preview.mjs'

export const standardMonth = Object.freeze({
  skuId: 'sku_01m97pxsczhbrf51tcgqpaz070',
  entitlementId: 'ent_01m97pxsczxzgvks3gjc3k0n08',
})

export function liveOptions(env) {
  const publicOrigin = env.JEEWEAVE_PUBLIC_ORIGIN
  const origin = new URL(publicOrigin || 'http://localhost')
  if (origin.protocol !== 'https:' || publicOrigin !== origin.origin) {
    throw Error('JEEWEAVE_PUBLIC_ORIGIN 需要完整的 HTTPS 源，末尾不带斜杠。')
  }
  const directory = env.JEEWEAVE_DATA_DIR || ''
  if (!path.isAbsolute(directory)) throw Error('JEEWEAVE_DATA_DIR 需要持久卷的绝对路径。')
  const key = env.JEEWEAVE_WATCHA_LIVE_KEY
  if (!key?.trim()) throw Error('请配置几微应用的爱猹收正式服务端 Key。')
  const password = /^([a-f0-9]{32}):([a-f0-9]{64})$/.exec(env.JEEWEAVE_ADMIN_PASSWORD_HASH || '')
  if (!password) throw Error('请配置管理员密码的 scrypt 盐与摘要。')
  const port = Number(env.JEEWEAVE_PORT || '8788')
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw Error('JEEWEAVE_PORT 无效。')

  return {
    port, publicOrigin,
    account: { email: '13@7891.com', salt: password[1], digest: Buffer.from(password[2], 'hex') },
    accountsDirectory: path.join(directory, 'accounts'),
    accountStateFile: path.join(directory, 'account-state.sqlite'),
    watchaOptions: {
      key,
      plans: { standard: { entitlementId: standardMonth.entitlementId } },
      modelKey: env.JEEWEAVE_MEMBER_DEEPSEEK_KEY,
      directory: path.join(directory, 'watcha'),
    },
  }
}

export async function verifyLiveSku(token, request = fetch) {
  if (!token?.trim()) throw Error('请通过环境变量配置 JEEWEAVE_WATCHA_AGENT_TOKEN。')
  async function get(route) {
    const response = await request('https://pay.watcha.cn/api/console/v1' + route, {
      headers: { Authorization: 'Bearer ' + token }, redirect: 'error', signal: AbortSignal.timeout(10_000),
    })
    if (!response.ok) throw Error('爱猹收管理查询失败，HTTP ' + response.status)
    return response.json()
  }
  const sku = await get('/skus/' + standardMonth.skuId)
  if (sku.id !== standardMonth.skuId || sku.environment !== 'live' ||
      sku.entitlement?.id !== standardMonth.entitlementId || !/^app_[\w-]+$/.test(sku.application_id)) {
    throw Error('正式商品返回的应用、环境或权益与绑定不符。')
  }
  const route = '/applications/' + sku.application_id
  const [activation, channel, application] = await Promise.all([
    get(route + '/activation'), get(route + '/skus/' + sku.id + '/alipay-state'), get(route),
  ])
  const priceMatches = channel.charging_options?.some(option =>
    Number(option.price) === 9.9 && option.currency === 'CNY') === true
  return {
    applicationId: sku.application_id,
    activation: activation.state,
    channel: channel.status,
    amountMatches: priceMatches,
    durationBilling: channel.billing_mode === 'one_time_duration',
    applicationUrlConfigured: Boolean(application.application_url),
  }
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  if (process.argv[2] === '--verify-sku') {
    console.log(await verifyLiveSku(process.env.JEEWEAVE_WATCHA_AGENT_TOKEN))
  } else {
    const options = liveOptions(process.env)
    await mkdir(options.accountsDirectory, { recursive: true, mode: 0o700 })
    await mkdir(options.watchaOptions.directory, { recursive: true, mode: 0o700 })
    const server = await startWorkbench(options)
    const stop = () => {
      process.removeListener('SIGTERM', stop)
      process.removeListener('SIGINT', stop)
      server.close()
    }
    process.once('SIGTERM', stop)
    process.once('SIGINT', stop)
    console.log('live workbench listening on loopback port ' + options.port)
  }
}
