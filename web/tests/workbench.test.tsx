import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { App } from '../src/App'

describe('workbench page', () => {
  it('渲染标题与会员卡片', () => {
    render(<App />)
    expect(screen.getByText(/招商业务员工作台/)).toBeInTheDocument()
    expect(screen.getByText('示例智造科技')).toBeInTheDocument()
    expect(screen.getByTestId('member-stats')).toHaveTextContent('会员企业 5 家')
  })

  it('搜索能收窄结果，重置能还原', async () => {
    const user = userEvent.setup()
    render(<App />)

    await user.type(screen.getByPlaceholderText('按企业名 / 行业 / 园区搜索'), '临港')
    expect(screen.getByTestId('member-stats')).toHaveTextContent('会员企业 2 家')
    expect(screen.queryByText('示例智造科技')).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: '重置' }))
    expect(screen.getByTestId('member-stats')).toHaveTextContent('会员企业 5 家')
  })

  it('无匹配时给出空态提示', async () => {
    const user = userEvent.setup()
    render(<App />)
    await user.type(screen.getByPlaceholderText('按企业名 / 行业 / 园区搜索'), 'zzz-not-exist')
    expect(screen.getByTestId('empty-hint')).toBeInTheDocument()
  })

  // TDesign 的 Tag 渲染成 <div>；如果外层用 <p> 包住，就是 <div> 嵌套在 <p> 里，
  // React 会报 validateDOMNesting（浏览器解析时还会把 <p> 提前闭合）。
  // 这里直接断言结构，而不是去抓 console.error：React 对同一对标签只警告一次，
  // 抓 warning 的测试会依赖执行顺序，结构断言不会。
  it('会员卡片里的 Tag 不被 <p> 包住（DOM 嵌套合法）', () => {
    render(<App />)
    const meta = document.querySelector('.workbench__meta') as HTMLElement | null
    expect(meta).not.toBeNull()
    expect(meta!.tagName).not.toBe('P')
    const tags = [...meta!.querySelectorAll('div')]
    expect(tags.length).toBeGreaterThan(0)
    for (const tag of tags) {
      expect(tag.closest('p')).toBeNull()
    }
  })
})
