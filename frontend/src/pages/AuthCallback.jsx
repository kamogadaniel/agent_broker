import React, {useEffect} from 'react'
import {useNavigate} from 'react-router-dom'
import axios from 'axios'

export default function AuthCallback(){
  const navigate = useNavigate()
  useEffect(()=>{
    const params = new URLSearchParams(window.location.search)
    const token = params.get('token')
    const error = params.get('error')
    if(token){
      // safely store token (localStorage may be mocked or unavailable in some environments)
      try{
        if(typeof window !== 'undefined' && window.localStorage && typeof window.localStorage.setItem === 'function'){
          window.localStorage.setItem('bnl_token', token)
        } else if(typeof window !== 'undefined' && window.sessionStorage && typeof window.sessionStorage.setItem === 'function'){
          window.sessionStorage.setItem('bnl_token', token)
        } else {
          // last resort: store in a cookie for this session
          document.cookie = `bnl_token=${token};path=/`;
        }
      }catch(e){
        try{ document.cookie = `bnl_token=${token};path=/`; }catch(_){}
      }
      // after storing token, check whether user has Model2 unlocked
      (async ()=>{
        try{
          const me = await axios.get('/api/me', {headers: {Authorization: `Bearer ${token}`}})
          const user = me.data && me.data.user
          if(user && user.model2){
            navigate('/dashboard')
          } else {
            navigate('/packages')
          }
        }catch(e){
          console.error('AuthCallback /api/me error', e)
          // fallback
          navigate('/packages')
        }
      })()
      return
    }
    if(error){
      // keep user on this page and display a helpful error message
      // store error in location state so UI can display it (we'll render below)
      const msg = decodeURIComponent(error)
      document.getElementById('auth-callback-message').textContent = 'Authentication error: ' + msg
      return
    }
    // default redirect
    navigate('/dashboard')
  },[navigate])

  return <div style={{padding:24}}>
    <div id="auth-callback-message">Signing in... Redirecting to dashboard.</div>
    <div style={{marginTop:12}}>If you see an error here, try returning to the <a href="/auth">sign in page</a>.</div>
  </div>
}
