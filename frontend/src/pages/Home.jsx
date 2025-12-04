import React, {useEffect, useState} from 'react'
import axios from 'axios'
import { Link } from 'react-router-dom'
import { useNavigate } from 'react-router-dom'
import { getToken } from '../lib/token'

export default function Home(){
  const [listings, setListings] = useState([])
  const navigate = useNavigate()
  useEffect(()=>{
    // handle payment redirect from mock payment provider: ?payment=success&tx_ref=...
    const params = new URLSearchParams(window.location.search)
    if(params.get('payment') === 'success'){
      (async ()=>{
        try{
          // If packageId is present in redirect, send the user to create listing
          const pkgId = params.get('packageId')
          const token = getToken()
          if(pkgId){
            // If this was a repay/deposit payment, take user to dashboard
            if(pkgId === 'repay'){
              return navigate('/dashboard')
            }
            // ensure the user is signed in or try to fetch user; then go to listing page
            if(!token) return navigate('/auth?pkg=' + encodeURIComponent(pkgId))
            return navigate('/listing/new')
          }
          if(!token) return navigate('/packages')
          const me = await axios.get('/api/me', {headers: {Authorization: `Bearer ${token}`}})
          const user = me.data && me.data.user
          if(user && user.model2){
            // Elite purchased: go to post listing
            navigate('/listing/new')
          } else {
            // Not elite: show packages
            navigate('/packages')
          }
        }catch(e){
          console.error('Post-payment redirect handling failed', e)
          navigate('/packages')
        }
      })()
    }
    axios.get('/api/listings')
      .then(r => {
        const data = r && r.data
        if (Array.isArray(data)) setListings(data)
        else {
          console.error('Unexpected /api/listings response', data)
          setListings([])
        }
      })
      .catch(err => {
        console.error('Failed to fetch listings', err)
        setListings([])
      })
  },[])

  return (
    <div className="container">
      <div className="ads-top">Top banner ad — promotions here</div>
      <div className="grid">
        {Array.isArray(listings) && listings.length > 0 ? listings.map(l => (
          <div key={l.id} className="card">
            <img src={l.images[0] || '/images/placeholder.jpg'} alt={l.title} />
            <div className="card-body">
              <h3>{l.title}</h3>
              <p className="brief">{l.brief}</p>
              <div className="meta">Price: UGX {l.price.toLocaleString()} • {l.size}</div>
              <div className="card-actions">
                <a className="loc-btn" href={`https://www.google.com/maps/search/?api=1&query=${l.lat},${l.lng}`} target="_blank" rel="noreferrer">Location</a>
                <Link to={`/listing/${l.id}`} className="view-btn">View</Link>
              </div>
            </div>
          </div>
        )) : <div style={{padding:20}}>No listings available.</div>}
      </div>
    </div>
  )
}
