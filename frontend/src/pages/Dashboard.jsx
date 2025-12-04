import React, {useEffect, useState} from 'react'
import axios from 'axios'
import { getToken } from '../lib/token'

function Pie({percent=0}){
  const radius = 60
  const circumference = 2 * Math.PI * radius
  const dash = (percent/100) * circumference
  return (
    <svg width="140" height="140" viewBox="0 0 140 140">
      <defs>
        <linearGradient id="g1" x1="0" x2="1">
          <stop offset="0%" stopColor="#16a34a" />
          <stop offset="100%" stopColor="#059669" />
        </linearGradient>
      </defs>
      <g transform="translate(70,70)">
        <circle r={radius} fill="#f87171" />
        <circle r={radius} fill="none" stroke="#f87171" strokeWidth="0" />
        <circle r={radius} fill="none" stroke="url(#g1)" strokeWidth="120" strokeDasharray={`${dash} ${circumference-dash}`} strokeLinecap="butt" transform="rotate(-90)" />
        <text x="0" y="6" fontSize="18" fontWeight="700" fill="#fff" textAnchor="middle">{percent}%</text>
      </g>
    </svg>
  )
}

export default function Dashboard(){
  const [user, setUser] = useState(null)
  const [txs, setTxs] = useState([])
  const [amount, setAmount] = useState('')
  const [method, setMethod] = useState('mobile')
  const [recipient, setRecipient] = useState('')
  const [principal, setPrincipal] = useState('')
  const [repayInfo, setRepayInfo] = useState(null)
  const [depositAmount, setDepositAmount] = useState('')

  useEffect(()=>{
    const token = getToken()
    if(token){
      axios.get('/api/me', {headers: {Authorization: `Bearer ${token}`}}).then(async r=>{
        const u = r.data.user
        setUser(u)
        // fetch transactions
        try{
          const t = await axios.get(`/api/transactions/${encodeURIComponent(u.email)}`, {headers: {Authorization: `Bearer ${token}`}})
          setTxs(t.data)
        }catch(e){setTxs([])}
      }).catch(()=>{
        setUser(null)
      })
    }
  },[])

  const doWithdraw = async () => {
    if(!amount) return alert('Enter amount')
    const token = getToken()
    try{
      const payload = {amount, method}
      if(recipient) payload.recipient = recipient
      const r = await axios.post('/api/withdraw', payload, {headers: {Authorization: `Bearer ${token}`}})
      alert('Withdraw processed: ' + JSON.stringify(r.data))
      // refresh user + txs
      const me = await axios.get('/api/me', {headers: {Authorization: `Bearer ${token}`}})
      setUser(me.data.user)
      const t = await axios.get(`/api/transactions/${encodeURIComponent(me.data.user.email)}`, {headers: {Authorization: `Bearer ${token}`}})
      setTxs(t.data)
    }catch(err){
      // show server-provided error when available
      const serverMsg = err?.response?.data?.error || err?.response?.data?.message || err?.message || 'Withdraw failed'
      console.error('Withdraw error', err)
      alert(`Withdraw failed: ${serverMsg}`)
    }
  }

  const computeRequired = async () => {
    if(!principal) return alert('Enter principal to clear')
    try{
      const r = await axios.get(`/api/repay/required?principal=${encodeURIComponent(principal)}`)
      setRepayInfo(r.data)
    }catch(e){
      alert('Failed to compute required deposit')
    }
  }

  const doRepay = async () => {
    if(!repayInfo) return alert('Compute required deposit first')
    const token = getToken()
    try{
      // Initiate mobile-money payment for the required deposit using the payment/initiate endpoint
      const r = await axios.post('/api/payment/initiate', {email: user.email, name: user.name||'', amount: repayInfo.requiredDeposit, packageId: 'repay', provider: 'MTN'})
      if(r.data && r.data.link){
        // redirect user to mock payment link to complete payment (mock returns to /?payment=success&packageId=...)
        window.location.href = r.data.link
      } else {
        alert('Failed to start payment')
      }
    }catch(err){
      console.error('Repay initiation failed', err)
      alert('Repay initiation failed')
    }
  }

  const doDeposit = async () => {
    const amt = Number(depositAmount || 0)
    if(!amt || amt <= 0) return alert('Enter a valid deposit amount')
    try{
      const r = await axios.post('/api/payment/initiate', {email: user.email, name: user.name||'', amount: amt, packageId: 'repay', provider: 'MTN'})
      if(r.data && r.data.link){
        window.location.href = r.data.link
      } else {
        alert('Failed to start deposit payment')
      }
    }catch(e){
      console.error('Deposit initiation failed', e)
      alert('Deposit initiation failed')
    }
  }

  return (
    <div className="container">
      <h2>Dashboard</h2>
      {!user && (
        <div>
          <p>To access the dashboard you must sign in with Google (Model 2 accounts).</p>
          <a href="/packages">Buy package</a>
        </div>
      )}
      {user && (
        <>
          <div className="dashboard-hero">
            <div className="summary-cards">
              <div className="summary-card">
                <div>
                  <h3>Account balance</h3>
                  <div className="value">UGX {Number(user.balance || 0).toLocaleString()}</div>
                  <div className="muted">Available for withdraw</div>
                </div>
                <div className="summary-actions">
                  <button className="btn primary" onClick={()=>{ document.querySelector('.withdraw-panel input')?.focus() }}>Withdraw</button>
                  <button className="btn" onClick={()=>{ document.querySelector('.repay-box input')?.focus() }}>Deposit</button>
                </div>
              </div>

              <div className="summary-card">
                <div>
                  <h3>Ownership</h3>
                  <div className="value">{user.ownership && user.ownership.userPercent}%</div>
                  <div className="muted">You • Company {user.ownership && user.ownership.companyPercent}%</div>
                </div>
                <div className="summary-actions">
                  <div className="muted">Property value</div>
                </div>
              </div>

              <div className="summary-card">
                <div>
                  <h3>Packages</h3>
                  <div className="value">{(user.packages||[]).filter(p=>p.paid).length}</div>
                  <div className="muted">Active packages</div>
                </div>
                <div className="summary-actions">
                  <div className="packages-list">
                    {(user.packages||[]).slice(0,3).map((p,i)=> <span key={i} className="package-pill">{p.packageId} — UGX {Number(p.packageAmount).toLocaleString()}</span>)}
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div className="dashboard-grid">
            <div>
              <div style={{display:'flex',alignItems:'center',gap:16}}>
                <Pie percent={user.ownership && user.ownership.userPercent ? user.ownership.userPercent : 0} />
                <div>
                  <h3 style={{margin:0}}>{user.name || user.email}</h3>
                  <div className="muted small">Property value: UGX {Number(user.propertyValue || (user.ownership && user.ownership.propertyValue) || 1000000).toLocaleString()}</div>
                </div>
              </div>

              <div style={{marginTop:18}}>
                <h4>Transaction history</h4>
                <table className="tx-table">
                  <thead><tr><th>Date</th><th>Type</th><th>Amount</th><th>Fee</th><th>Method</th><th>Status</th></tr></thead>
                  <tbody>
                    {txs.map(tx=> (
                      <tr key={tx.id} className="tx-row-small"><td>{new Date(tx.date).toLocaleString()}</td><td className={tx.type==='withdraw'?'tx-type-withdraw':tx.type==='repay'?'tx-type-repay':''}>{tx.type}</td><td>UGX {Number(tx.amount).toLocaleString()}</td><td>{tx.fee? 'UGX '+Number(tx.fee).toLocaleString() : '-'}</td><td>{tx.method||'-'}</td><td>{tx.status || 'n/a'}</td></tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div style={{marginTop:18}}>
                <h4>Paid purchases</h4>
                <ul>
                  {(user.packages||[]).filter(p=>p.paid).map((p,i)=> <li key={i}>{p.packageId} — UGX {Number(p.packageAmount).toLocaleString()} — paid on {p.date}</li>)}
                </ul>
              </div>
            </div>

            <div>
              <div className="withdraw-panel">
                <h4>Withdraw</h4>
                <div className="row">
                  <input placeholder="Amount" value={amount} onChange={e=>setAmount(e.target.value)} />
                </div>
                <div className="row">
                  <select value={method} onChange={e=>setMethod(e.target.value)}>
                    <option value="mobile">Mobile money</option>
                    <option value="bank">Bank account</option>
                  </select>
                </div>
                <div className="row">
                  <input placeholder={method==='mobile' ? 'Recipient mobile number (e.g. 25677...)' : 'Recipient bank account number'} value={recipient} onChange={e=>setRecipient(e.target.value)} />
                </div>
                <div className="row">
                  <button onClick={doWithdraw} style={{background:'#0b7a3a',color:'#fff',padding:'8px 10px',borderRadius:6}}>Withdraw</button>
                </div>
                <div className="withdraw-note">Fee: 5% of withdrawal amount. Total deducted = amount + fee.</div>
              </div>

              <div className="withdraw-panel" style={{marginTop:12}}>
                <h4>Deposit / Repay</h4>
                <div className="repay-box">
                  <div style={{display:'flex',gap:8}}>
                    <input placeholder="Principal to repay (UGX)" value={principal} onChange={e=>setPrincipal(e.target.value)} />
                    <button onClick={computeRequired} className="btn">Compute</button>
                  </div>
                  {repayInfo && (
                    <div style={{marginTop:8}}>
                      <div className="muted">Required deposit: <strong>UGX {repayInfo.requiredDeposit.toLocaleString()}</strong> (includes fee UGX {repayInfo.fee.toLocaleString()})</div>
                      <div style={{marginTop:8}}><button onClick={doRepay} className="btn primary">Pay UGX {repayInfo.requiredDeposit.toLocaleString()}</button></div>
                    </div>
                  )}
                  <div style={{height:12}} />
                  <div className="muted">Or pay any amount now (partial payments allowed):</div>
                  <div style={{display:'flex',gap:8,marginTop:8}}>
                    <input placeholder="Deposit amount (UGX)" value={depositAmount} onChange={e=>setDepositAmount(e.target.value)} />
                    <button onClick={doDeposit} className="btn primary">Pay deposit</button>
                  </div>
                  <div style={{marginTop:8}} className="muted">You can make multiple partial deposits. After each deposit we'll show the remaining principal and required deposit to clear.</div>
                </div>
                {user.companyClaim > 0 && (
                  <div style={{marginTop:10}} className="muted">Remaining principal to clear: <strong>UGX {Number(user.companyClaim).toLocaleString()}</strong>. Required deposit to clear: <strong>UGX {Math.ceil(Number(user.companyClaim) * 1.05).toLocaleString()}</strong>.</div>
                )}
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  )
}
