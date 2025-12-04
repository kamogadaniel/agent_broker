export function getToken(){
  try{
    if(typeof window !== 'undefined'){
      if(window.localStorage && typeof window.localStorage.getItem === 'function'){
        const t = window.localStorage.getItem('bnl_token'); if(t) return t
      }
      if(window.sessionStorage && typeof window.sessionStorage.getItem === 'function'){
        const t = window.sessionStorage.getItem('bnl_token'); if(t) return t
      }
      // check cookie
      const m = document.cookie.match(/(?:^|; )bnl_token=([^;]+)/);
      if(m) return decodeURIComponent(m[1])
    }
  }catch(e){/* ignore */}
  return null
}

export function setToken(token){
  try{
    if(typeof window !== 'undefined'){
      if(window.localStorage && typeof window.localStorage.setItem === 'function'){
        window.localStorage.setItem('bnl_token', token); return
      }
      if(window.sessionStorage && typeof window.sessionStorage.setItem === 'function'){
        window.sessionStorage.setItem('bnl_token', token); return
      }
      document.cookie = `bnl_token=${encodeURIComponent(token)};path=/`;
    }
  }catch(e){ try{ document.cookie = `bnl_token=${encodeURIComponent(token)};path=/` }catch(_){} }
}
