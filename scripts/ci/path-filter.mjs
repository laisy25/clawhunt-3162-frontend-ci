#!/usr/bin/env node
/**
 * 作业级路径过滤。
 *
 * 为什么不用 PR files API / 第三方 filter action：
 * - 本流水线只给 `contents: read`，调 `pulls.listFiles` 需要 `pull-requests: read`；
 * - 多引一个 action 就多一个要固定 SHA 的供应链面。
 * 所以直接用 git 自己算：pull_request 用 base...head，push 用 before..after，
 * 拿不到基线（新分支 before 全零 / 手工触发）时视为「全部命中」。
 *
 * 输出写 $GITHUB_OUTPUT，供两个作业的 `if:` 判断。
 */
import { execFileSync } from 'node:child_process'
import { appendFileSync } from 'node:fs'

const RULES = {
  web: ['web/'],
  miniprogram: ['miniprogram/'],
}

// 基础设施改动（流水线本身、过滤脚本）两个作业都要跑，否则改坏 YAML 没人验证。
const INFRA_PREFIXES = ['.github/workflows/', 'scripts/ci/']

const eventName = process.env.GITHUB_EVENT_NAME ?? 'workflow_dispatch'
const baseSha = process.env.BASE_SHA ?? ''
const headSha = process.env.HEAD_SHA ?? ''
const beforeSha = process.env.BEFORE_SHA ?? ''
const afterSha = process.env.AFTER_SHA ?? ''

const ZERO_SHA = /^0+$/

const git = (args) =>
  execFileSync('git', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim()

/**
 * 算变更文件列表。基线提交读不到时（force-push、before 已被回收、PR 的 base 没被 fetch 下来）
 * git 会直接报错；这里按「无法判定 → 全部命中」处理，绝不让路径过滤把整条流水线搞红。
 * @param {string[]} args
 * @returns {string[] | null}
 */
function changedFilesByDiff(args) {
  try {
    const output = git(args)
    return output === '' ? [] : output.split('\n')
  } catch (error) {
    console.log(
      `::warning::git ${args.join(' ')} 失败，按「无法判定 → 两个作业都跑」处理：${error.message}`,
    )
    return null
  }
}

/** @returns {string[] | null} null 表示「无法判定 → 全部命中」 */
function changedFiles() {
  if (eventName === 'workflow_dispatch') return null

  if (eventName === 'pull_request') {
    if (baseSha === '' || headSha === '' || ZERO_SHA.test(baseSha) || ZERO_SHA.test(headSha)) {
      return null
    }
    // 三点 diff：只算 PR 自己引入的改动，不含 base 分支后续提交
    return changedFilesByDiff(['diff', '--name-only', '--no-renames', `${baseSha}...${headSha}`])
  }

  if (eventName === 'push') {
    if (beforeSha === '' || ZERO_SHA.test(beforeSha)) return null
    return changedFilesByDiff(['diff', '--name-only', '--no-renames', beforeSha, afterSha])
  }

  return null
}

const files = changedFiles()
const hits = {}

for (const [job, prefixes] of Object.entries(RULES)) {
  if (files === null) {
    hits[job] = true
    continue
  }
  const relevant = files.filter(
    (file) => prefixes.some((prefix) => file.startsWith(prefix)) || INFRA_PREFIXES.some((prefix) => file.startsWith(prefix)),
  )
  hits[job] = relevant.length > 0
}

const outputFile = process.env.GITHUB_OUTPUT
for (const [job, hit] of Object.entries(hits)) {
  console.log(`${job}=${hit}`)
  if (outputFile) appendFileSync(outputFile, `${job}=${hit}\n`)
}

const summaryFile = process.env.GITHUB_STEP_SUMMARY
if (summaryFile) {
  const lines = [
    '## 路径过滤',
    '',
    `- 事件：\`${eventName}\``,
    `- 变更文件数：${files === null ? '未判定（全部命中）' : files.length}`,
    `- web 作业：${hits.web ? '运行' : '跳过（无 web/** 变更）'}`,
    `- miniprogram 作业：${hits.miniprogram ? '运行' : '跳过（无 miniprogram/** 变更）'}`,
    '',
  ]
  appendFileSync(summaryFile, `${lines.join('\n')}\n`)
}
