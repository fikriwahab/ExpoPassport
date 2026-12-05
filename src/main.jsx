import { createRoot } from 'react-dom/client'
import PageBackground from './page-background'
import Dashboard from './dashboard'
import Passport from './passport'
import './styles.css'

const route = /^\/event\/([\w-]+)(?:\/scan\/([\w-]+))?\/?$/.exec(window.location.pathname)
createRoot(document.getElementById('root')).render(<>
  <PageBackground />
  {route ? <Passport slug={route[1]} stamp={route[2]} /> : <Dashboard />}
</>)
