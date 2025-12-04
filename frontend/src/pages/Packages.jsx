import React from 'react'
import axios from 'axios'
import { getToken } from '../lib/token'

const PACKAGES = [
  {id: 'p1', title: 'Go', price: 50000, duration: '6 months', benefits: ['List property for 6 months', 'Unlimited images', 'Basic placement']},
  {id: 'p2', title: 'Pro', price: 100000, duration: '1 year', benefits: ['List property for 1 year', 'Unlimited images', 'Priority placement']},
  {id: 'p3', title: 'Premium', price: 150000, duration: '1.5 years', benefits: ['List property for 18 months', 'Unlimited images', 'Featured card + priority placement']},
  {id: 'p4', title: 'Elite', price: 200000, duration: '2 years', benefits: ['All Premium benefits', 'Unlimited images', 'Top-of-site featured slot', 'Unlock Model 2 (withdrawals)']}
]

export default function Packages(){
  const [showModal, setShowModal] = React.useState(false)
  const [selectedPkg, setSelectedPkg] = React.useState(null)
  const [mode, setMode] = React.useState('signin') // signin | signup
  const [email, setEmail] = React.useState('')
  const [password, setPassword] = React.useState('')

  const selectPackage = (pkg) => {
    // If user is signed in, check ownership; if owner -> create listing; otherwise prompt for payment amount
    const token = getToken()
    setSelectedPkg(pkg)
    if(token){
      (async ()=>{
        try{
          const me = await axios.get('/api/me', {headers: {Authorization: `Bearer ${token}`}})
          const user = me.data && me.data.user
          const owns = user && Array.isArray(user.packages) && user.packages.some(p=>p.packageId === pkg.id && p.paid)
          if(owns){
            // already bought this package — allow creating listing
            window.location.href = '/listing/new'
            return
          }
        }catch(e){
          // ignore and continue to show modal
        }
        // ask for amount (prefilled) before payment
        setShowModal(true)
      })()
    } else {
      // anonymous: prompt them to create an account first
      setShowModal(true)
    }
  }

  const startPayment = async (pkg) => {
    // ensure we have email from token or state
    let token = getToken()
    let emailToUse = email
    if(token){
      try{
        const me = await axios.get('/api/me', {headers: {Authorization: `Bearer ${token}`}})
        emailToUse = me.data.user.email
      }catch(e){}
    }
    if(!emailToUse) return alert('No email available. Please sign in or create an account.')
    try{
      const amountToUse = pkg.price || 0
      const r = await axios.post('/api/payment/initiate', {email: emailToUse, name:'', amount: amountToUse, packageId: pkg.id, provider: 'MTN'})
      if(r.data && r.data.link){
        window.location.href = r.data.link
      } else {
        alert('Payment link not available')
      }
    }catch(err){
      alert('Failed to start payment')
    }
  }

  const handleGoogle = async () => {
    try{
      const cfg = await axios.get('/api/auth/google/config')
      if(!cfg.data || !cfg.data.clientId || !cfg.data.clientSecretPresent){
        const pretty = cfg && cfg.data ? JSON.stringify(cfg.data, null, 2) : JSON.stringify(cfg, null, 2)
        return alert('Google OAuth not configured on server. Server config: ' + pretty)
      }
      const r = await axios.get('/api/auth/google/url')
      if(r.data && r.data.url) window.location.href = r.data.url
      else alert('Google sign-in URL not returned by server')
    }catch(err){
      console.error('Google sign-in start error', err && err.response && err.response.data ? err.response.data : err.message || err)
      alert('Failed to start Google sign-in — check server logs')
    }
  }

  return (
    <div className="container">
      <h2>Advertise / Sell — Packages</h2>
      <div className="package-grid">
        {PACKAGES.map(p=> (
          <div key={p.id} className={`pkg-card ${p.price>=200000? 'highlight':''}`}>
            {p.price>=200000 && <div className="pkg-badge">Best Value</div>}
            <div className="pkg-title">{p.title}</div>
            <div className="pkg-price">UGX {p.price.toLocaleString()}</div>
            <div className="pkg-duration" style={{color:'#4b5563',marginBottom:8}}>{p.duration}</div>
            <ul className="pkg-benefits">
              {p.benefits.map((b,i)=> <li key={i}>• {b}</li>)}
            </ul>
            <div className="pkg-actions">
              <button onClick={()=>{ selectPackage(p) }} className="pkg-buy">Buy / Advertise</button>
              <button onClick={()=>{ const token = getToken(); if(token) startPayment(p); else { setSelectedPkg(p); setShowModal(true); } }} className="pkg-cta-secondary">Pay now</button>
            </div>
          </div>
        ))}
      </div>
      <div style={{marginTop:18}}>
        <button onClick={handleGoogle} style={{background:'#4285F4',color:'#fff',padding:'8px 12px',borderRadius:6,border:'none'}}>Continue with Google</button>
      </div>

      {showModal && (
        <div style={{position:'fixed',left:0,top:0,right:0,bottom:0,background:'rgba(0,0,0,0.4)',display:'flex',alignItems:'center',justifyContent:'center'}}>
          <div style={{background:'#fff',padding:20,borderRadius:8,width:420}}>
            {/* If user is signed in, show amount entry; otherwise prompt to create account or continue with Google */}
            { getToken() ? (
              <div>
                <h3>Confirm payment</h3>
                <p style={{marginTop:8,marginBottom:12}}>Enter the amount to pay for <strong>{selectedPkg?.title}</strong> (UGX).</p>
                <div style={{marginBottom:8}}>
                  <input type="number" defaultValue={selectedPkg?.price || 0} id="pkg-amount" style={{width:'100%',padding:8,borderRadius:6,border:'1px solid #e6e6e6'}} />
                </div>
                <div style={{display:'flex',gap:8,justifyContent:'flex-end'}}>
                  <button onClick={()=>{ setShowModal(false); setSelectedPkg(null); }}>Cancel</button>
                  <button onClick={()=>{ const v = Number(document.getElementById('pkg-amount').value || 0); if(!v || v<=0) return alert('Enter a valid amount'); startPayment({...selectedPkg, price:v}) }} style={{background:'#0b7a3a',color:'#fff'}}>Pay UGX</button>
                </div>
              </div>
            ) : (
              <div>
                <h3>Create an account to continue</h3>
                <p style={{marginTop:8,marginBottom:12}}>You need an account to buy an advertising package. Create one now or continue with Google.</p>
                <div style={{display:'flex',gap:8,justifyContent:'flex-end'}}>
                  <button onClick={()=>{ setShowModal(false); setSelectedPkg(null); }}>Cancel</button>
                  <button onClick={()=>{ if(selectedPkg) window.location.href = `/auth?pkg=${encodeURIComponent(selectedPkg.id)}`; else window.location.href = '/auth' }} style={{background:'#0b7a3a',color:'#fff'}}>Create account</button>
                </div>
                <div style={{marginTop:12}}>
                  <button onClick={()=>{ handleGoogle() }} style={{background:'#4285F4',color:'#fff',padding:'8px 12px',borderRadius:6,border:'none'}}>Continue with Google</button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
