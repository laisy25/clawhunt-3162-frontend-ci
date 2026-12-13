#!/usr/bin/env node
/**
 * 小程序 appid 占位值检查。
 *
 * 约定：仓库里只允许出现占位 appid（wx + 16 个 0 / touristappid），
 * 真实 appid 由发布流程注入（见 README「发布流程注入 appid」）。
 * 一旦有人把真 appid 提交进仓库，本步骤以退出码 1 失败。
 *
 * 同时拒绝 project.private.config.json 携带 appid —— 微信开发者工具会用
 * 私有配置覆盖 project.config.json，等于绕过了本检查。
 */
import { existsSync, readFileSync, appendFileSync } from 'node:fs'

const CONFIG_PATH = 'project.config.json'
const PRIVATE_CONFIG_PATH = 'project.private.config.json'
const PLACEHOLDERS = new Set(['wx0000000000000000', 'touristappid', 'wxPLACEHOLDERAPPID'])

const lines = []
const report = (message) => {
  lines.push(message)
  console.log(message)
}
const fail = (message) => {
  report(`::error::${message}`)
  const summaryFile = process.env.GITHUB_STEP_SUMMARY
  if (summaryFile) {
    appendFileSync(summaryFile, `\n### appid 检查：FAIL\n\n${lines.join('\n')}\n`)
  }
  process.exit(1)
}

if (!existsSync(CONFIG_PATH)) {
  fail(`${CONFIG_PATH} 不存在，无法校验 appid`)
}

let config
try {
  config = JSON.parse(readFileSync(CONFIG_PATH, 'utf8'))
} catch (error) {
  fail(`${CONFIG_PATH} 不是合法 JSON：${error.message}`)
}

if (existsSync(PRIVATE_CONFIG_PATH)) {
  let privateConfig = {}
  try {
    privateConfig = JSON.parse(readFileSync(PRIVATE_CONFIG_PATH, 'utf8'))
  } catch (error) {
    fail(`${PRIVATE_CONFIG_PATH} 不是合法 JSON：${error.message}`)
  }
  if (typeof privateConfig.appid === 'string' && privateConfig.appid.trim() !== '') {
    fail(`${PRIVATE_CONFIG_PATH} 里出现 appid，会覆盖 ${CONFIG_PATH}，请移除后再提交`)
  }
}

const appid = typeof config.appid === 'string' ? config.appid.trim() : ''

if (appid === '') {
  fail(`${CONFIG_PATH} 缺少 appid 字段（应填占位值 wx0000000000000000）`)
}

if (PLACEHOLDERS.has(appid)) {
  report(`appid 检查通过：${appid} 是约定占位值（真实 appid 只在发布流程注入）`)
  const summaryFile = process.env.GITHUB_STEP_SUMMARY
  if (summaryFile) {
    appendFileSync(summaryFile, `\n### appid 检查：PASS\n\n- appid \`${appid}\` 命中占位值白名单\n`)
  }
  process.exit(0)
}

if (/^wx[0-9a-f]{16}$/i.test(appid)) {
  fail(
    `检测到非占位 appid（${appid}，形如真实 appid）。真实 appid 只能在发布流程注入，` +
      `仓库内请改回占位值 wx0000000000000000`,
  )
}

fail(`appid（${appid}）既不是占位值也不像合法 appid，请改回占位值 wx0000000000000000`)
