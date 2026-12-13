import { Workbench } from './pages/Workbench'
import { LARGE_FIXTURE } from './lib/large-fixture'

export function App() {
  return (
    <div className="app">
      <header className="app__header">
        <h1>会员空间平台 · 招商业务员工作台</h1>
        <p className="app__subtitle">工作台示例页面（虚构测试数据，仅用于验证前端 CI 流水线）</p>
        <p hidden>{LARGE_FIXTURE.slice(0, 12)}</p>
      </header>
      <main className="app__main">
        <Workbench />
      </main>
    </div>
  )
}
