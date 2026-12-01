/**
 * Browser bridge for the public web build.
 *
 * The desktop workbench talks to Electron through window.jeeWeaveDesktop. This
 * file provides the narrowest compatible subset: the assistant and public-page
 * capture are forwarded to the same-origin site function, while local data keeps
 * using the browser's own localStorage workspace.
 */
(() => {
  if (window.jeeWeaveDesktop) return
  document.documentElement.dataset.jiweiWeb = '1'
  const endpoint = () => window.__JIWEI_WEB_FUNCTION__ || '/functions/v1/app'

  async function callService (action, payload) {
    let response
    try {
      response = await fetch(endpoint(), {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ ...payload, action }),
      })
    } catch {
      throw new Error('无法连接站点服务，请检查网络后重试。')
    }
    let result
    try { result = await response.json() } catch { throw new Error('站点服务返回异常，请稍后再试。') }
    if (!result || typeof result !== 'object') throw new Error('站点服务返回异常，请稍后再试。')
    return result
  }

  function patchAssistantSettings () {
    const section = document.querySelector('#desktop-ai-settings')
    if (!section) return
    const status = section.querySelector('[data-config-status]')
    if (status && !status.textContent.trim()) status.textContent = '网页版由站点统一提供 DeepSeek 文本模型，密钥保存在服务器端，不在浏览器中保存。'
    const hint = section.querySelector('.assistant-hint')
    if (hint) hint.textContent = '网页版不保存 API 密钥；助手请求经本站服务转发，并受站点用量限额约束。图片识别与系统提醒暂未在网页版提供。'
  }

  function patchWebCopy () {
    const dataPath = document.querySelector('#desktop-data-path')
    if (dataPath) dataPath.textContent = '网页版资料保存在当前浏览器。换设备或换浏览器前，请先导出迁移包，再到新版导入。'
    const intro = dataPath?.closest('.desktop-page-panel')?.querySelector('.desktop-page-head p')
    if (intro) intro.textContent = '管理网页版的外观和本机数据。'
    const captureHint = document.querySelector('.desktop-web-hint')
    if (captureHint) captureHint.textContent = '公开静态网页 · 在当前浏览器整理 · 正文随记录保存'
    // Developer tools (examples, reset) depend on the desktop app; drop the
    // section and let the settings subnavigation rebuild without it.
    const developer = document.querySelector('#desktop-developer-mode')?.closest('.desktop-settings-section')
    if (developer && !developer.hidden) {
      developer.hidden = true
      const settings = developer.parentElement
      if (settings) { const nudge = document.createComment('web'); settings.append(nudge); nudge.remove() }
    }
    patchAssistantSettings()
  }

  async function collectPage (value) {
    let url
    try { url = new URL(String(value || '').trim()) } catch { return { ok: false, message: '网页地址必须是 HTTP 或 HTTPS 地址。' } }
    if (!['http:', 'https:'].includes(url.protocol)) return { ok: false, message: '网页地址必须是 HTTP 或 HTTPS 地址。' }
    if (url.href.length > 2048) return { ok: false, message: '网页地址过长。' }
    let result
    try { result = await callService('collect', { url: url.href }) } catch (error) { return { ok: false, message: error.message } }
    return result
  }

  function voice () {
    const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition
    if (!Recognition) return Promise.resolve({ ok: true, cancelled: true, message: '当前浏览器不支持语音听写，请使用文字输入。' })
    return new Promise(resolve => {
      const recognition = new Recognition()
      let settled = false
      const finish = value => {
        if (settled) return
        settled = true
        try { recognition.stop() } catch {}
        resolve(value)
      }
      recognition.lang = 'zh-CN'
      recognition.interimResults = false
      recognition.maxAlternatives = 1
      recognition.onresult = event => {
        const text = Array.from(event.results).map(row => row[0]?.transcript || '').join('').trim()
        finish({ ok: true, text, message: text ? '语音已填入，可修改后生成草稿' : '没有识别到语音，请重试。' })
      }
      recognition.onerror = event => finish({ ok: true, cancelled: true, message: '语音输入未完成：' + (event.error || '未知原因') })
      recognition.onend = () => finish({ ok: true, cancelled: true, message: '语音输入已结束。' })
      try { recognition.start() } catch (error) { finish({ ok: false, message: '无法启动语音输入：' + (error?.message || error) }) }
    })
  }

  async function assistant (action, payload = {}) {
    if (action === 'settings-get') {
      patchAssistantSettings()
      return { ok: true, textModel: '站点共享', visionUrl: '', visionModel: '', textKeySaved: true }
    }
    if (action === 'settings-save' || action === 'settings-clear') return { ok: false, message: '网页版由站点统一提供 AI 服务，无需在浏览器配置密钥。' }
    if (action === 'parse') {
      if (!String(payload.text || '').trim()) return { ok: false, message: '先输入文字描述。' }
      const result = await callService('assistant', { text: String(payload.text || ''), catalog: payload.catalog || [], context: payload.context || [] })
      return result
    }
    if (action === 'voice') return voice()
    if (action === 'image') return { ok: false, message: '网页版暂不支持图片识别，请用文字描述。' }
    if (String(action).startsWith('reminder')) return { ok: false, message: '网页版暂不支持系统提醒，请在桌面端使用。' }
    return { ok: false, message: '不支持的助手操作。' }
  }

  window.jeeWeaveDesktop = {
    platform: 'web',
    assistant,
    collectPage,
    openCollectorFolder: async () => ({ ok: false, error: '网页版把采集内容保存在当前浏览器，没有本地原文目录。' }),
  }

  document.addEventListener('DOMContentLoaded', () => {
    patchWebCopy()
    setTimeout(patchAssistantSettings, 300)
  }, { once: true })
})()
