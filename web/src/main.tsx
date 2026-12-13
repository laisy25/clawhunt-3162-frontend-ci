import React from 'react'
import ReactDOM from 'react-dom/client'
import 'tdesign-react/es/style/index.css'
import './styles/global.css'
import { App } from './App'

const container = document.getElementById('root')
if (container === null) {
  throw new Error('#root not found in index.html')
}

ReactDOM.createRoot(container).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
)
