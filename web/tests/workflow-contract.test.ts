import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import yaml from 'js-yaml'

/**
 * 用测试锁定 frontend-ci.yml 的硬性约束：权限最小化、action 固定 SHA、
 * 并发取消、路径过滤、步骤顺序、缓存与 artifact 保留期。
 * 这些约束一旦被改坏，CI 会先在 pnpm test 里红，而不是等到线上出事故。
 */

type Dict = Record<string, unknown>

const asRecord = (value: unknown): Dict =>
  typeof value === 'object' && value !== null ? (value as Dict) : {}
const asArray = (value: unknown): unknown[] => (Array.isArray(value) ? value : [])
const asString = (value: unknown): string => (typeof value === 'string' ? value : '')

// vitest 的 cwd 就是 web/，流水线文件在仓库根下的 .github/workflows/。
const workflowPath = resolve(process.cwd(), '..', '.github/workflows/frontend-ci.yml')
const rawWorkflow = readFileSync(workflowPath, 'utf8')
const workflow = asRecord(yaml.load(rawWorkflow) as unknown)
const jobs = asRecord(workflow.jobs)
const jobSteps = (jobId: string): Dict[] => asArray(asRecord(jobs[jobId]).steps).map(asRecord)
const runScripts = (jobId: string): string[] =>
  jobSteps(jobId).map((step) => asString(step.run))
const usesList = (jobId: string): string[] =>
  jobSteps(jobId).map((step) => asString(step.uses)).filter((uses) => uses !== '')

// js-yaml 4 把键 on 当字符串；这里同时兼容被当成布尔 true 的解析器。
const triggers = asRecord(workflow.on ?? workflow[String(true)])
const pullRequestPaths = asArray(asRecord(triggers.pull_request).paths).map(asString)
const allScripts = Object.keys(jobs).flatMap((jobId) => runScripts(jobId))

describe('frontend-ci.yml contract', () => {
  it('触发条件：PR 按四个路径过滤，main 推送与手工触发也覆盖', () => {
    expect(pullRequestPaths).toEqual(
      expect.arrayContaining([
        'web/**',
        'miniprogram/**',
        'scripts/ci/**',
        // 整个 .github/workflows/ 都要触发，口径与 path-filter.mjs 的 INFRA_PREFIXES 一致
        '.github/workflows/**',
      ]),
    )
    expect(asArray(asRecord(triggers.push).branches)).toContain('main')
    expect(triggers).toHaveProperty('workflow_dispatch')
  })

  it('权限只给 contents: read，没有多余写权限', () => {
    expect(workflow.permissions).toEqual({ contents: 'read' })
  })

  it('同分支新提交取消旧运行', () => {
    const concurrency = asRecord(workflow.concurrency)
    expect(asString(concurrency.group)).toMatch(/frontend-ci/)
    expect(asString(concurrency.group)).toContain('github.ref')
    expect(concurrency['cancel-in-progress']).toBe(true)
  })

  it('所有第三方 action 固定到 40 位提交 SHA，且写清版本注释', () => {
    const uses = Object.keys(jobs).flatMap((jobId) => usesList(jobId))
    expect(uses.length).toBeGreaterThan(0)
    for (const ref of uses) {
      expect(ref, `${ref} 未固定 SHA`).toMatch(/^[\w.-]+\/[\w.-]+@[0-9a-f]{40}$/)
    }
    const comments = rawWorkflow.match(/uses:\s*[^\s#]+\s*#\s*v[0-9]/g) ?? []
    expect(comments.length).toBe(uses.length)
  })

  it('日志里不打印环境变量：没有 printenv / set -x / env 转储 / toJSON', () => {
    for (const script of allScripts) {
      expect(script).not.toMatch(/\bprintenv\b/)
      expect(script).not.toMatch(/\bset\s+-[a-z]*x[a-z]*\b/)
      expect(script).not.toMatch(/(^|\n)\s*env\s*(\||>|$)/)
      expect(script).not.toMatch(/toJSON\(/)
      expect(script).not.toMatch(/process\.env\s*(\)|,|$)/m)
    }
  })

  it('web 与 miniprogram 作业都依赖路径过滤作业', () => {
    for (const jobId of ['web', 'miniprogram']) {
      expect(asArray(asRecord(jobs[jobId]).needs)).toContain('changes')
      expect(asString(asRecord(jobs[jobId])['if'])).toContain(`needs.changes.outputs`)
    }
    expect(Object.keys(asRecord(asRecord(jobs.changes).outputs))).toEqual(
      expect.arrayContaining(['web', 'miniprogram']),
    )
  })

  it('web 作业：Node 20、pnpm lockfile 缓存、lint → typecheck → test --run → build 顺序', () => {
    const scripts = runScripts('web')
    const steps = jobSteps('web')
    const setupNode = steps.find((step) => asString(step.uses).startsWith('actions/setup-node@'))
    expect(asString(asRecord(setupNode?.with)['node-version'])).toBe('20')
    expect(asString(asRecord(setupNode?.with).cache)).toBe('pnpm')
    expect(asString(asRecord(setupNode?.with)['cache-dependency-path'])).toBe('web/pnpm-lock.yaml')

    const installIndex = scripts.findIndex((script) => script.includes('pnpm install'))
    const lintIndex = scripts.findIndex((script) => /pnpm lint\b/.test(script))
    const typecheckIndex = scripts.findIndex((script) => /pnpm typecheck\b/.test(script))
    const testIndex = scripts.findIndex((script) => /pnpm (run )?test --run\b/.test(script))
    const buildIndex = scripts.findIndex((script) => /pnpm build\b/.test(script))
    for (const index of [installIndex, lintIndex, typecheckIndex, testIndex, buildIndex]) {
      expect(index).toBeGreaterThanOrEqual(0)
    }
    expect(installIndex).toBeLessThan(lintIndex)
    expect(lintIndex).toBeLessThan(typecheckIndex)
    expect(typecheckIndex).toBeLessThan(testIndex)
    expect(testIndex).toBeLessThan(buildIndex)
    expect(runScripts('web').some((script) => script.includes('--frozen-lockfile'))).toBe(true)
  })

  it('构建后统计 chunk 体积，主包上限来自 BUNDLE_MAX_KB（默认 800）', () => {
    const scripts = runScripts('web')
    const buildIndex = scripts.findIndex((script) => /pnpm build\b/.test(script))
    const sizeIndex = scripts.findIndex((script) => script.includes('check-bundle-size.mjs'))
    expect(sizeIndex).toBeGreaterThan(buildIndex)
    const sizeStep = jobSteps('web').find((step) =>
      asString(step.run).includes('check-bundle-size.mjs'),
    )
    expect(asString(asRecord(sizeStep?.env)['BUNDLE_MAX_KB'])).toBe('800')
  })

  it('环境变量暴露面最小：workflow 级无 env、小程序作业零 env、全程不碰 secrets', () => {
    expect(workflow.env).toBeUndefined()
    expect(rawWorkflow).not.toContain('secrets.')

    const allowedKeys = ['BUNDLE_MAX_KB', 'BASE_SHA', 'HEAD_SHA', 'BEFORE_SHA', 'AFTER_SHA']
    const declaredKeys = Object.keys(jobs)
      .flatMap((jobId) => jobSteps(jobId))
      .flatMap((step) => Object.keys(asRecord(step.env)))
    expect(declaredKeys.length).toBeGreaterThan(0)
    for (const key of declaredKeys) {
      expect(allowedKeys).toContain(key)
    }
    // 小程序作业一个 env 都不需要
    expect(jobSteps('miniprogram').every((step) => step.env === undefined)).toBe(true)
  })

  it('pnpm install 只重试网络型失败：确定性失败（锁文件不一致等）第一次就退出', () => {
    for (const jobId of ['web', 'miniprogram']) {
      const install = jobSteps(jobId).find((step) => asString(step.run).includes('pnpm install'))
      expect(install, `${jobId} 作业缺少 install 步骤`).toBeDefined()
      const script = asString(install?.run)
      expect(script).toContain('--frozen-lockfile')
      // 必须真的按错误内容分流，而不是无条件重试三次
      expect(script).toMatch(/grep -qiE/)
      expect(script).toMatch(/ECONNRESET/)
      expect(script).toMatch(/ENOTFOUND/)
      expect(script).toContain('不重试')
      // 重试上限仍是 3 次、退避 10s/20s
      expect(script).toContain('for attempt in 1 2 3')
      expect(script).toContain('sleep $((attempt * 10))')
    }
  })

  it('dist/ 作为 artifact 保留 7 天，且失败时也上传', () => {
    const upload = jobSteps('web').find((step) =>
      asString(step.uses).startsWith('actions/upload-artifact@'),
    )
    expect(upload).toBeDefined()
    expect(Number(asRecord(upload?.with)['retention-days'])).toBe(7)
    expect(asString(asRecord(upload?.with).path)).toContain('web/dist')
    expect(asString(upload?.['if'])).toContain('always()')
  })

  it('miniprogram 作业：tsc --noEmit、ESLint、appid 占位值检查', () => {
    const scripts = runScripts('miniprogram')
    const typecheckIndex = scripts.findIndex((script) => /pnpm typecheck\b/.test(script))
    const lintIndex = scripts.findIndex((script) => /pnpm lint\b/.test(script))
    const appidIndex = scripts.findIndex((script) => script.includes('check-appid.mjs'))
    expect(typecheckIndex).toBeGreaterThanOrEqual(0)
    expect(lintIndex).toBeGreaterThanOrEqual(0)
    expect(appidIndex).toBeGreaterThan(lintIndex)
    expect(Number(asRecord(jobs.miniprogram)['timeout-minutes'])).toBe(20)
  })
})
