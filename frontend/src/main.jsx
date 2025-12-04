import React from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter, Routes, Route } from 'react-router-dom'
import App from './App'
import Home from './pages/Home'
import Listing from './pages/Listing'
import Packages from './pages/Packages'
import Dashboard from './pages/Dashboard'
import AuthCallback from './pages/AuthCallback'
import AuthPage from './pages/AuthPage'
import ListingEditor from './pages/ListingEditor'
import './style.css'
import axios from 'axios'

// Configure axios default base URL to backend during development.
// You can set VITE_BACKEND_URL in frontend/.env to override the default.
const backendUrl = import.meta.env.VITE_BACKEND_URL || (window._BNL_BACKEND_URL || 'http://localhost:4000')
axios.defaults.baseURL = backendUrl

createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <BrowserRouter>
      <Routes>
        <Route path='/' element={<App />}>
          <Route index element={<Home />} />
          <Route path='listing/:id' element={<Listing />} />
          <Route path='listing/new' element={<ListingEditor />} />
          <Route path='packages' element={<Packages />} />
          <Route path='dashboard' element={<Dashboard />} />
          <Route path='auth' element={<AuthPage />} />
          <Route path='auth/callback' element={<AuthCallback />} />
        </Route>
      </Routes>
    </BrowserRouter>
  </React.StrictMode>
)

// Global error handlers to show runtime errors on-page (helps debug white screen)
window.addEventListener('error', function (e) {
  try {
    // Create or reuse an overlay instead of replacing the React root
    let overlay = document.getElementById('bnl-error-overlay');
    if(!overlay){
      overlay = document.createElement('div');
      overlay.id = 'bnl-error-overlay';
      overlay.style.position = 'fixed';
      overlay.style.top = '12px';
      overlay.style.right = '12px';
      overlay.style.left = '12px';
      overlay.style.zIndex = 99999;
      overlay.style.padding = '16px';
      overlay.style.background = '#fff6f6';
      overlay.style.border = '1px solid #f2c2c2';
      overlay.style.color = '#900';
      overlay.style.fontFamily = 'Arial, sans-serif';
      overlay.style.maxHeight = '70vh';
      overlay.style.overflow = 'auto';
      document.body.appendChild(overlay);
    }
    overlay.innerHTML = '<h2 style="margin:0 0 8px 0">Runtime error</h2>' +
      '<pre style="white-space:pre-wrap;color:#000;margin:0">' + (e && (e.error && e.error.stack ? e.error.stack : e.message || String(e))) + '</pre>';
  } catch (err) { console.error('Error rendering runtime error', err); }
});
window.addEventListener('unhandledrejection', function (e) {
  try {
    let overlay = document.getElementById('bnl-error-overlay');
    if(!overlay){
      overlay = document.createElement('div');
      overlay.id = 'bnl-error-overlay';
      overlay.style.position = 'fixed';
      overlay.style.top = '12px';
      overlay.style.right = '12px';
      overlay.style.left = '12px';
      overlay.style.zIndex = 99999;
      overlay.style.padding = '16px';
      overlay.style.background = '#fff6f6';
      overlay.style.border = '1px solid #f2c2c2';
      overlay.style.color = '#900';
      overlay.style.fontFamily = 'Arial, sans-serif';
      overlay.style.maxHeight = '70vh';
      overlay.style.overflow = 'auto';
      document.body.appendChild(overlay);
    }
    overlay.innerHTML = '<h2 style="margin:0 0 8px 0">Unhandled promise rejection</h2>' +
      '<pre style="white-space:pre-wrap;color:#000;margin:0">' + (e && e.reason ? (e.reason.stack || e.reason) : String(e)) + '</pre>';
  } catch (err) { console.error('Error rendering rejection', err); }
});
