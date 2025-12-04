import React, {useState, useEffect} from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import axios from 'axios'

const PACKAGE_PRICES = { p1: 50000, p2: 100000, p3: 150000, p4: 200000 }

export default function AuthPage(){
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const pkg = searchParams.get('pkg')

  const [mode, setMode] = useState('signup') // signup | login
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [strength, setStrength] = useState(0)

  useEffect(()=>{
    document.title = 'Create account — Brokers Network Legitimacy'
  },[])

  useEffect(()=>{
    const p = password || ''
    let score = 0
    if(p.length >= 8) score += 1
    if(/[A-Z]/.test(p)) score += 1
    if(/[0-9]/.test(p)) score += 1
    if(/[^A-Za-z0-9]/.test(p)) score += 1
    setStrength(score)
  },[password])

  const continueWithGoogle = async ()=>{
    try{
      // check server config first to give clearer errors
      const cfg = await axios.get('/api/auth/google/config')
      if(!cfg.data || !cfg.data.clientId || !cfg.data.clientSecretPresent){
        // show the raw config to help debugging
        const pretty = cfg && cfg.data ? JSON.stringify(cfg.data, null, 2) : JSON.stringify(cfg, null, 2)
        return setError('Google sign-in not configured on server. Server config: ' + pretty)
      }
      const r = await axios.get('/api/auth/google/url')
      if(r.data && r.data.url) window.location.href = r.data.url
      else setError('Google sign-in URL not returned by server')
    }catch(e){
      console.error('Google start error', e && (e.response && e.response.data) ? e.response.data : e.message || e)
      setError('Failed to start Google sign-in — see server logs')
    }
  }

  const doAuth = async () => {
    setError('')
    if(!email || !password || (mode==='signup' && !name)) return setError('Please fill required fields')
    setLoading(true)
    try{
      const url = mode === 'signup' ? '/api/signup' : '/api/login'
      const payload = mode === 'signup' ? {name,email,password} : {email,password}
      const res = await axios.post(url, payload)
      if(res.data && res.data.token){
        // safely store token
        try{
          if(typeof window !== 'undefined' && window.localStorage && typeof window.localStorage.setItem === 'function'){
            window.localStorage.setItem('bnl_token', res.data.token)
          } else if(typeof window !== 'undefined' && window.sessionStorage && typeof window.sessionStorage.setItem === 'function'){
            window.sessionStorage.setItem('bnl_token', res.data.token)
          } else {
            document.cookie = `bnl_token=${res.data.token};path=/`;
          }
        }catch(e){ try{ document.cookie = `bnl_token=${res.data.token};path=/`; }catch(_){} }
        // if a package is present, initiate payment
        if(pkg && PACKAGE_PRICES[pkg]){
          try{
            const init = await axios.post('/api/payment/initiate', {email, name, amount: PACKAGE_PRICES[pkg], packageId: pkg, provider: 'MTN'})
            if(init.data && init.data.link) window.location.href = init.data.link
            else {
              // if payment link not returned, fall back to packages page
              navigate('/packages')
            }
          }catch(e){
            console.error(e)
            navigate('/packages')
          }
          return
        }

        // No package param: check user's model2 status before redirecting
        try{
          const me = await axios.get('/api/me', {headers: {Authorization: `Bearer ${res.data.token}`}})
          const user = me.data && me.data.user
          if(user && user.model2){
            navigate('/dashboard')
          } else {
            // not unlocked: send user to packages to purchase Elite
            navigate('/packages')
          }
        }catch(e){
          console.error('Failed to fetch /api/me after auth', e)
          navigate('/packages')
        }
      } else {
        setError('Unexpected server response')
      }
    }catch(err){
      setError(err?.response?.data?.message || 'Authentication failed')
    }finally{ setLoading(false) }
  }

  return (
    <div className="auth-root">
      <div className="auth-card shadow-raise">
        <div className="auth-left">
          <div className="brand">
            <div className="logo-badge">BNL</div>
            <h2>{mode === 'signup' ? 'Create your account' : 'Welcome back'}</h2>
          </div>
          <p className="muted">Create an account to access the dashboard, manage ads, and complete purchases.</p>

          {mode === 'signup' && (
            <input className="input" placeholder="Full name" value={name} onChange={e=>setName(e.target.value)} />
          )}

          <input className="input" placeholder="Email address" value={email} onChange={e=>setEmail(e.target.value)} />

          <div className="password-row">
            <input className="input password" placeholder="Password" value={password} onChange={e=>setPassword(e.target.value)} type={showPassword ? 'text' : 'password'} />
            <button className="icon-btn" onClick={()=>setShowPassword(s=>!s)} aria-label="toggle password">
              {showPassword ? '🙈' : '👁️'}
            </button>
          </div>

          <div className="strength-row">
            <div className={`strength-bar s-${strength}`} aria-hidden="true">
              <div className="fill" style={{width: `${(strength/4)*100}%`}} />
            </div>
            <div className="strength-label">{['Very weak','Weak','Fair','Good','Strong'][strength]}</div>
          </div>

          <div style={{height:10}} />
          {error && <div className="error">{error}</div>}

          <button className="btn primary" onClick={doAuth} disabled={loading}>{loading ? 'Please wait...' : (mode === 'signup' ? 'Create account' : 'Sign in')}</button>

          <div style={{height:12}} />
          <div className="muted">Or</div>
          <div style={{height:12}} />

          <button className="btn outline" onClick={continueWithGoogle}>Continue with Google</button>

          <div style={{height:18}} />
          <div className="muted small">By continuing you agree to our terms and privacy policy.</div>

          <div style={{height:14}} />
          <div className="muted small">{mode === 'signup' ? 'Already have an account?' : 'Need an account?'} <a href="#" onClick={e=>{e.preventDefault(); setMode(mode === 'signup' ? 'login' : 'signup')}}>{mode === 'signup' ? 'Sign in' : 'Create one'}</a></div>
        </div>

        <div className="auth-right">
          <div className="illustration">
            <svg className="ill-svg" viewBox="0 0 600 400" xmlns="http://www.w3.org/2000/svg" aria-hidden>
              <defs>
                <linearGradient id="g1" x1="0" x2="1">
                  <stop offset="0%" stopColor="#5eead4"/>
                  <stop offset="100%" stopColor="#06b6d4"/>
                </linearGradient>
              </defs>
              <rect x="0" y="0" width="600" height="400" rx="20" fill="url(#g1)" opacity="0.08" />
              <g className="floating" transform="translate(40,30)">
                <ellipse cx="120" cy="260" rx="110" ry="40" fill="#fff" opacity="0.06"/>
                <rect x="60" y="40" width="240" height="140" rx="12" fill="#fff" opacity="0.9"/>
                <circle cx="120" cy="110" r="36" fill="#06b6d4" opacity="0.95"/>
                <rect x="140" y="80" width="110" height="20" rx="8" fill="#e6fffa"/>
                <rect x="140" y="110" width="180" height="12" rx="6" fill="#ecfeff"/>
              </g>
            </svg>
            <div className="ill-caption">Secure accounts. Fast payments. Beautiful ads.</div>
          </div>
        </div>
      </div>
    </div>
  )
}
