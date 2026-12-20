import './studio-ui.js'
import '@/styles.css'
import '@/design-system.css'
import {createRoot} from 'react-dom/client'
import {useEffect} from 'react'
import {BrowserRouter, Route, Routes} from 'react-router-dom'
import LicenseGate from '@/components/LicenseGate'
import Gallery from './Gallery'
import './gallery.css'

function WorkspaceRoute() {
  useEffect(() => { window.location.reload() }, [])
  return null
}

async function start() {
  const session = await fetch('/session-bootstrap', {credentials:'same-origin'})
  if (!session.ok) throw Error('本机服务未就绪')
  // 本机目录在导入预览后会变化。只更新对应的索引，保留收藏、使用记录与其他来源缓存。
  try { localStorage.removeItem('yingxu-library-source-v2:engineering-v2') } catch { /* 存储不可用时仍可读取本机目录 */ }
  createRoot(document.getElementById('root')!).render(
    <BrowserRouter>
      <LicenseGate>
        <Routes>
          <Route path="/library/:category" element={<Gallery />} />
          <Route path="*" element={<WorkspaceRoute />} />
        </Routes>
      </LicenseGate>
    </BrowserRouter>
  )
}
start().catch(() => { document.getElementById('root')!.textContent = '本机素材库连接中断，请检查本机工作台。' })
