import React, {useEffect, useState} from 'react'
import { Outlet, Link, useNavigate } from 'react-router-dom'
import axios from 'axios'
import { getToken } from './lib/token'

export default function App(){
  const navigate = useNavigate()
  const [canAccessDashboard, setCanAccessDashboard] = useState(false)

  useEffect(()=>{
    async function check(){
      const token = getToken()
      if(!token) return setCanAccessDashboard(false)
      try{
        const r = await axios.get('/api/me', {headers: {Authorization: `Bearer ${token}`}})
        const user = r.data && r.data.user
        setCanAccessDashboard(!!(user && user.model2))
      }catch(e){ setCanAccessDashboard(false) }
    }
    check()
  },[])

  const goDashboard = (e) => {
    e.preventDefault()
    if(canAccessDashboard) navigate('/dashboard')
    else navigate('/packages?pkg=p4')
  }

  return (
    <div>
      <header className="site-header">
        <div className="brand"><Link to="/">Brokers Network Legitimacy</Link></div>
        <nav>
          <Link to="/packages">Advertise / Sell</Link>
          <a href="#dashboard" onClick={goDashboard} style={{marginLeft:12}}>{canAccessDashboard ? 'Dashboard' : 'Get Dashboard'}</a>
        </nav>
      </header>
      <main>
        <Outlet />
      </main>
    </div>
  )
}
