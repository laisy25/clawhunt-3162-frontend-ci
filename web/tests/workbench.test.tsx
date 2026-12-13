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
})
