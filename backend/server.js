const express = require('express');
const cors = require('cors');
const fs = require('fs');
const path = require('path');
const nodemailer = require('nodemailer');
const {OAuth2Client} = require('google-auth-library');
const jwt = require('jsonwebtoken');
const axios = require('axios');
const bcrypt = require('bcryptjs');
const multer = require('multer');
require('dotenv').config();

const app = express();
app.use(cors());
app.use(express.json());

// static uploads folder served back to clients
const UPLOADS_DIR = path.join(__dirname, 'uploads');
if(!fs.existsSync(UPLOADS_DIR)) fs.mkdirSync(UPLOADS_DIR, {recursive:true});
app.use('/uploads', express.static(UPLOADS_DIR));

// multer storage (local files)
const storage = multer.diskStorage({
  destination: function (req, file, cb) {
    cb(null, UPLOADS_DIR)
  },
  filename: function (req, file, cb) {
    // keep a unique filename to avoid collisions
    const safe = `${Date.now()}-${Math.random().toString(36).slice(2,9)}-${file.originalname.replace(/[^a-zA-Z0-9.\-]/g,'')}`
    cb(null, safe)
  }
})
const upload = multer({ storage })

const DATA_DIR = path.join(__dirname, 'data');
const LISTINGS_FILE = path.join(DATA_DIR, 'listings.json');
const USERS_FILE = path.join(DATA_DIR, 'users.json');
const PURCHASES_FILE = path.join(DATA_DIR, 'purchases.json');
const TX_FILE = path.join(DATA_DIR, 'transactions.json');

function readJson(file) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (e) {
    return null;
  }
}

function writeJson(file, obj) {
  fs.writeFileSync(file, JSON.stringify(obj, null, 2));
}

// Provider payout helper: attempts to call a configured provider payout endpoint.
async function performProviderPayout(tx, user, recipient){
  try{
    const provider = (process.env.PAYMENT_PROVIDER || 'MTN').toUpperCase();
    const backendBase = process.env.BACKEND_URL || `http://localhost:${process.env.PORT||4000}`;

    let payoutUrl = null;
    let token = null;
    const headers = {'Content-Type':'application/json'};

    if(provider === 'MTN'){
      payoutUrl = process.env.MTN_PAYOUT_URL || process.env.MTN_MOMO_PAYOUT_URL;
      // optional token endpoint
      const tokenUrl = process.env.MTN_TOKEN_URL;
      if(tokenUrl){
        try{
          const tokRes = await axios.post(tokenUrl, {
            client_id: process.env.MTN_CLIENT_ID,
            client_secret: process.env.MTN_CLIENT_SECRET
          });
          token = tokRes.data && tokRes.data.access_token;
        }catch(e){ console.warn('MTN token fetch failed', e.message || e); }
      }
      if(process.env.MTN_API_KEY) headers['Ocp-Apim-Subscription-Key'] = process.env.MTN_API_KEY;
    } else if(provider === 'AIRTEL'){
      payoutUrl = process.env.AIRTEL_PAYOUT_URL || process.env.AIRTEL_PAYOUT;
      const tokenUrl = process.env.AIRTEL_TOKEN_URL;
      if(tokenUrl){
        try{
          const tokRes = await axios.post(tokenUrl, {client_id: process.env.AIRTEL_CLIENT_ID, client_secret: process.env.AIRTEL_CLIENT_SECRET});
          token = tokRes.data && tokRes.data.access_token;
        }catch(e){ console.warn('Airtel token fetch failed', e.message || e); }
      }
      if(process.env.AIRTEL_API_KEY) headers['X-API-Key'] = process.env.AIRTEL_API_KEY;
    }

    if(!payoutUrl){
      throw new Error('PAYOUT_URL not configured for provider: ' + provider);
    }

    if(token) headers['Authorization'] = `Bearer ${token}`;

    // Build provider payload. Providers differ; we send a generic body and provider-specific keys can be configured in env.
    const payload = {
      amount: tx.amount,
      currency: 'UGX',
      externalId: tx.payout_ref,
      customer: recipient || {email: user.email, phone: user.phone || null},
      callbackUrl: `${backendBase}/api/payment/payout/webhook`
    };

    // Send payout request. Providers generally return 200/201/202; if accepted we wait for webhook.
    const r = await axios.post(payoutUrl, payload, {headers, timeout: 15000});
    // If provider accepted the request, keep tx pending and rely on webhook to confirm
    if(r.status >=200 && r.status < 300){
      return {ok:true, accepted:true, data: r.data};
    }
    return {ok:false, accepted:false, status: r.status, data: r.data};
  }catch(err){
    return {ok:false, error: err.message || String(err)};
  }
}

app.get('/api/listings', (req, res) => {
  const data = readJson(LISTINGS_FILE) || [];
  res.json(data);
});

// helper: ensure user has propertyValue and normalized fields
function ensureUserDefaults(user){
  if(typeof user.balance === 'undefined') user.balance = 0;
  if(typeof user.packages === 'undefined') user.packages = [];
  if(typeof user.propertyValue === 'undefined') user.propertyValue = 1000000; // default valuation
  if(typeof user.companyClaim === 'undefined') user.companyClaim = 0; // monetary claim by company against property
  if(typeof user.model2 === 'undefined') user.model2 = false;
  return user;
}

// Google OAuth: return url to redirect user to
app.get('/api/auth/google/url', (req, res) => {
  const clientId = process.env.GOOGLE_CLIENT_ID;
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET;
  const redirectUri = `${process.env.BACKEND_URL || `http://localhost:${process.env.PORT||4000}`}/api/auth/google/callback`;
  if(!clientId || !clientSecret) return res.status(500).json({error:'Google client not configured'});
  const oauth2Client = new OAuth2Client(clientId, clientSecret, redirectUri);
  const authUrl = oauth2Client.generateAuthUrl({
    access_type: 'offline',
    scope: ['openid','profile','email']
  });
  res.json({url: authUrl});
});

// Google OAuth callback: exchanges code for tokens and issues JWT for frontend
app.get('/api/auth/google/callback', async (req, res) => {
  const code = req.query.code;
  const clientId = process.env.GOOGLE_CLIENT_ID;
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET;
  const redirectUri = `${process.env.BACKEND_URL || `http://localhost:${process.env.PORT||4000}`}/api/auth/google/callback`;
  if(!code) return res.status(400).send('Missing code');
  try{
    const oauth2Client = new OAuth2Client(clientId, clientSecret, redirectUri);
    const {tokens} = await oauth2Client.getToken(code);
    // verify id_token
    const ticket = await oauth2Client.verifyIdToken({idToken: tokens.id_token, audience: clientId});
    const payload = ticket.getPayload();
    const email = payload.email;
    const name = payload.name || '';

    // upsert user
    const users = readJson(USERS_FILE) || [];
    let user = users.find(u=>u.email === email);
    if(!user){
      user = {email, name, balance:1000000, packages: [], shares:0, companyShares:100, propertyValue:1000000, model2:false};
      users.push(user);
    } else {
      user.name = name;
    }
    ensureUserDefaults(user);
    writeJson(USERS_FILE, users);

    // sign JWT
    const token = jwt.sign({email, name, model2: !!user.model2}, process.env.JWT_SECRET || 'secret', {expiresIn: '7d'});

    // redirect back to frontend with token
    const frontendUrl = req.query.state || (process.env.FRONTEND_URL || 'http://localhost:5173');
    const redirectTo = `${frontendUrl}/auth/callback?token=${token}`;
    return res.redirect(redirectTo);
  }catch(err){
    // log detailed error to server console for debugging
    console.error('Google OAuth callback error:', err && (err.response && err.response.data) ? err.response.data : err.message || err);
    // redirect back to frontend with error message so UI can show it
    const frontend = process.env.FRONTEND_URL || 'http://localhost:5173';
    const msg = encodeURIComponent((err && err.message) || 'Authentication failed');
    try{
      return res.redirect(`${frontend}/auth/callback?error=${msg}`);
    }catch(e){
      return res.status(500).send('Authentication failed');
    }
  }
});

// Quick endpoint to inspect Google OAuth configuration on the server
app.get('/api/auth/google/config', (req, res) => {
  const clientId = process.env.GOOGLE_CLIENT_ID || null;
  const clientSecretPresent = !!process.env.GOOGLE_CLIENT_SECRET;
  const redirectUri = `${process.env.BACKEND_URL || `http://localhost:${process.env.PORT||4000}`}/api/auth/google/callback`;
  res.json({clientId, clientSecretPresent, redirectUri});
});

// Legacy Flutterwave endpoint (kept for compatibility). New mobile-money endpoints (/api/payment/*) prefer MTN/Airtel.
// Flutterwave: initiate payment (uses real Flutterwave if FLW_SECRET_KEY provided, otherwise returns mock link)
app.post('/api/flutterwave/initiate', async (req, res) => {
  const {email, name, amount, packageId} = req.body;
  if(!email || !amount) return res.status(400).json({error:'Missing fields'});

  const purchases = readJson(PURCHASES_FILE) || [];
  const tx_ref = `bnl_${Date.now()}`;
  const purchase = {id: Date.now().toString(), email, name: name||'', packageId, packageAmount: amount, date: new Date().toISOString(), status: 'pending', tx_ref };
  purchases.push(purchase);
  writeJson(PURCHASES_FILE, purchases);

  const flwKey = process.env.FLW_SECRET_KEY;
  const redirectUrl = `${process.env.BACKEND_URL || `http://localhost:${process.env.PORT||4000}`}/api/flutterwave/callback`;
  // Attempt real Flutterwave init if key available
  if(flwKey){
    try{
      const payload = {
        tx_ref,
        amount: amount,
        currency: 'UGX',
        redirect_url: redirectUrl,
        customer: {email, name: name||''},
        meta: {packageId}
      };
      const r = await axios.post('https://api.flutterwave.com/v3/payments', payload, {headers: {Authorization: `Bearer ${flwKey}`}});
      // prefer data.link or data.authorization_url or data.data.link depending on response
      const link = (r.data && (r.data.data && (r.data.data.link || r.data.data.authorization_url))) || r.data.link || null;
      if(link) return res.json({ok:true, link, tx_ref});
      // fallback to returning whole response
      return res.json({ok:true, data: r.data, tx_ref});
    }catch(err){
      console.error('Flutterwave init error', err && err.response && err.response.data || err.message);
      // continue to provide mock link below
    }
  }

  // Mock sandbox: return link to our mock payment page which simulates success
  const mockLink = `${process.env.BACKEND_URL || `http://localhost:${process.env.PORT||4000}`}/api/flutterwave/mockpay?tx_ref=${tx_ref}`;
  res.json({ok:true, link: mockLink, tx_ref});
});

// Generic mobile money payment initiate (MTN / Airtel)
// Accepts: {email, name, amount, packageId, provider} where provider is 'MTN' or 'AIRTEL' (optional)
app.post('/api/payment/initiate', async (req, res) => {
  const {email, name, amount, packageId, provider} = req.body;
  if(!email || !amount) return res.status(400).json({error:'Missing fields'});

  const purchases = readJson(PURCHASES_FILE) || [];
  const tx_ref = `bnl_mm_${Date.now()}`;
  const purchase = {id: Date.now().toString(), email, name: name||'', packageId, packageAmount: amount, date: new Date().toISOString(), status: 'pending', tx_ref, provider: provider || 'MTN'};
  purchases.push(purchase);
  writeJson(PURCHASES_FILE, purchases);

  // In production, integrate with MTN MoMo or Airtel Money APIs here (obtain payment token, checkout URL or prompt),
  // for now return a mock link that simulates a successful mobile-money payment which calls our mockpay endpoint.
  const mockLink = `${process.env.BACKEND_URL || `http://localhost:${process.env.PORT||4000}`}/api/payment/mockpay?tx_ref=${tx_ref}`;
  return res.json({ok:true, link: mockLink, tx_ref});
});

// Mock payment page to simulate a successful mobile-money payment
app.get('/api/payment/mockpay', (req, res) => {
  const tx_ref = req.query.tx_ref;
  if(!tx_ref) return res.status(400).send('Missing tx_ref');
  const purchases = readJson(PURCHASES_FILE) || [];
  const p = purchases.find(x=>x.tx_ref === tx_ref);
  if(!p) return res.status(404).send('Purchase not found');

  // mark as paid
  p.status = 'paid';
  writeJson(PURCHASES_FILE, purchases);

  // ensure user exists and grant package
  const users = readJson(USERS_FILE) || [];
  let user = users.find(u=>u.email === p.email);
  if(!user){
    user = {email: p.email, name: p.name||'', balance:1000000, packages: [], shares:0, companyShares:100, companyClaim:0, propertyValue:1000000, model2:false};
    users.push(user);
  }
  user.packages = user.packages || [];
  // Special-case: if this mock payment was a repay/deposit (packageId === 'repay'),
  // treat it as a deposit that increases user's balance and repays company claim.
  if(p.packageId === 'repay'){
    const amt = Number(p.packageAmount) || 0;
    // deposit increases user's balance
    user.balance = (Number(user.balance) || 0) + amt;
    // compute principal repaid (assume amount includes 5% fee): principal = amt / 1.05
    const principalRepaid = Math.round((amt / 1.05) * 100) / 100;
    user.companyClaim = Math.max(0, (Number(user.companyClaim) || 0) - principalRepaid);
    // record a repay transaction
    const txs = readJson(TX_FILE) || [];
    const fee = Math.round(amt - principalRepaid);
    const tx = {id: Date.now().toString(), email: user.email, type: 'repay', amount: amt, fee, date: new Date().toISOString()};
    txs.push(tx);
    writeJson(TX_FILE, txs);
  } else {
    user.packages.push({packageId: p.packageId, packageAmount: p.packageAmount, date: p.date, paid: true, provider: p.provider});
    if(p.packageAmount >= 200000) user.model2 = true;
  }
  ensureUserDefaults(user);
  writeJson(USERS_FILE, users);

  const frontend = process.env.FRONTEND_URL || 'http://localhost:5173';
  return res.redirect(`${frontend}/?payment=success&tx_ref=${encodeURIComponent(tx_ref)}&packageId=${encodeURIComponent(p.packageId)}`);
});

// Webhook endpoint for mobile-money providers to notify payments (mock-compatible)
app.post('/api/payment/webhook', (req, res) => {
  const body = req.body;
  const tx_ref = body && (body.tx_ref || (body.data && body.data.tx_ref)) || null;
  if(!tx_ref) return res.json({ok:false, message:'no tx_ref in payload'});
  const purchases = readJson(PURCHASES_FILE) || [];
  const p = purchases.find(x=>x.tx_ref === tx_ref || x.id === tx_ref);
  if(p){
    p.status = 'paid';
    writeJson(PURCHASES_FILE, purchases);
    const users = readJson(USERS_FILE) || [];
    let user = users.find(u=>u.email === p.email);
    if(!user){
      user = {email: p.email, name: p.name||'', balance:1000000, packages: [], shares:0, companyShares:100};
      users.push(user);
    }
    user.packages = user.packages || [];
    // If webhook notifies of a repay-style payment, apply repay logic
    if(p.packageId === 'repay'){
      const amt = Number(p.packageAmount) || 0;
      user.balance = (Number(user.balance) || 0) + amt;
      const principalRepaid = Math.round((amt / 1.05) * 100) / 100;
      user.companyClaim = Math.max(0, (Number(user.companyClaim) || 0) - principalRepaid);
      const txs = readJson(TX_FILE) || [];
      const fee = Math.round(amt - principalRepaid);
      const tx = {id: Date.now().toString(), email: user.email, type: 'repay', amount: amt, fee, date: new Date().toISOString()};
      txs.push(tx);
      writeJson(TX_FILE, txs);
    } else {
      user.packages.push({packageId: p.packageId, packageAmount: p.packageAmount, date: p.date, paid: true});
      if(p.packageAmount >= 200000) user.model2 = true;
    }
    writeJson(USERS_FILE, users);
  }
  res.json({ok:true});
});

// Payout webhook for providers to notify us about payout status (success or failed)
app.post('/api/payment/payout/webhook', (req, res) => {
  const body = req.body || {};
  const payout_ref = body.payout_ref || body.reference || (body.data && body.data.reference);
  const tx_id = body.tx_id || body.id || null;
  const status = (body.status || body.event || 'success').toLowerCase();
  const txs = readJson(TX_FILE) || [];
  let tx = null;
  if(tx_id) tx = txs.find(t=>t.id === String(tx_id));
  if(!tx && payout_ref) tx = txs.find(t=>t.payout_ref === payout_ref);
  if(!tx){
    console.warn('Payout webhook: transaction not found', payout_ref, tx_id);
    return res.json({ok:false, message:'tx not found'});
  }

  // Update tx status and adjust user balances accordingly
  const users = readJson(USERS_FILE) || [];
  const user = users.find(u=>u.email === tx.email);
  if(!user) return res.json({ok:false, message:'user not found'});

  if(status === 'success' || status === 'completed'){
    tx.status = 'completed';
    // nothing else to do: funds were already reserved and companyClaim was increased at withdraw time
  } else {
    // payout failed: refund reserved funds and revert companyClaim
    tx.status = 'failed';
    const amt = Number(tx.amount) || 0;
    const fee = Number(tx.fee) || 0;
    const refundTotal = amt + fee;
    user.balance = (Number(user.balance) || 0) + refundTotal;
    user.companyClaim = Math.max(0, (Number(user.companyClaim) || 0) - amt);
  }

  writeJson(TX_FILE, txs);
  writeJson(USERS_FILE, users);
  res.json({ok:true, tx});
});

// Mock payment page to simulate a successful payment (for sandbox/testing)
app.get('/api/flutterwave/mockpay', (req, res) => {
  const tx_ref = req.query.tx_ref;
  if(!tx_ref) return res.status(400).send('Missing tx_ref');
  const purchases = readJson(PURCHASES_FILE) || [];
  const p = purchases.find(x=>x.tx_ref === tx_ref);
  if(!p) return res.status(404).send('Purchase not found');

  // mark as paid
  p.status = 'paid';
  writeJson(PURCHASES_FILE, purchases);

  // ensure user exists and grant package
  const users = readJson(USERS_FILE) || [];
  let user = users.find(u=>u.email === p.email);
  if(!user){
    user = {email: p.email, name: p.name||'', balance:0, packages: [], shares:0, companyShares:100, companyClaim:0, propertyValue:1000000, model2:false};
    users.push(user);
  }
  user.packages = user.packages || [];
  user.packages.push({packageId: p.packageId, packageAmount: p.packageAmount, date: p.date, paid: true});
  if(p.packageAmount >= 200000) user.model2 = true;
  ensureUserDefaults(user);
  writeJson(USERS_FILE, users);

  const frontend = process.env.FRONTEND_URL || 'http://localhost:5173';
  // include packageId in redirect so frontend can route buyers to listing page
  return res.redirect(`${frontend}/?payment=success&tx_ref=${encodeURIComponent(tx_ref)}&packageId=${encodeURIComponent(p.packageId)}`);
});

// Webhook endpoint for Flutterwave to notify payments (will mark purchase as paid)
app.post('/api/flutterwave/webhook', (req, res) => {
  const body = req.body;
  // Basic handling: try to find tx_ref in body
  const tx_ref = body && (body.data && body.data.tx_ref) || body.tx_ref || (body.data && body.data.id);
  if(!tx_ref){
    return res.json({ok:false, message:'no tx_ref in payload'});
  }
  const purchases = readJson(PURCHASES_FILE) || [];
  const p = purchases.find(x=>x.tx_ref === tx_ref || x.id === tx_ref || x.tx_ref === (body && body.tx_ref));
  if(p){
    p.status = 'paid';
    writeJson(PURCHASES_FILE, purchases);
    // update user
    const users = readJson(USERS_FILE) || [];
    let user = users.find(u=>u.email === p.email);
    if(!user){
      user = {email: p.email, name: p.name||'', balance:0, packages: [], shares:0, companyShares:100};
      users.push(user);
    }
    user.packages = user.packages || [];
    user.packages.push({packageId: p.packageId, packageAmount: p.packageAmount, date: p.date, paid: true});
    if(p.packageAmount >= 200000) user.model2 = true;
    writeJson(USERS_FILE, users);
  }
  res.json({ok:true});
});

app.get('/api/listing/:id', (req, res) => {
  const data = readJson(LISTINGS_FILE) || [];
  const item = data.find(x => x.id === req.params.id);
  if (!item) return res.status(404).json({error: 'Not found'});
  res.json(item);
});

// Create a new listing (JSON-backed). Expect body: {title, price, size, description, images: [url,...], ownerEmail}
app.post('/api/listing', (req, res) => {
  const {title, price, size, description, images, ownerEmail} = req.body;
  if(!title || !price) return res.status(400).json({error:'Missing title or price'});
  const listings = readJson(LISTINGS_FILE) || [];
  const newItem = {
    id: `L${Date.now()}`,
    title,
    price: Number(price),
    size: size || '',
    description: description || '',
    images: images || [],
    ownerEmail: ownerEmail || null,
    createdAt: new Date().toISOString()
  };
  listings.push(newItem);
  writeJson(LISTINGS_FILE, listings);
  res.json({ok:true, listing: newItem});
});

// Upload images (multipart/form-data) under field name 'images'
// Optional form fields: listingId - if provided, images will be appended to that listing's images array
app.post('/api/upload-images', upload.array('images', 100), (req, res) => {
  try{
    const files = req.files || [];
    const listingId = req.body.listingId;
    const urls = files.map(f => {
      // build accessible URL
      const base = process.env.BACKEND_URL || `http://localhost:${process.env.PORT||4000}`;
      return `${base}/uploads/${encodeURIComponent(path.basename(f.path))}`;
    });

    let listingUpdated = null;
    if(listingId){
      const listings = readJson(LISTINGS_FILE) || [];
      const listing = listings.find(l => l.id === listingId);
      if(listing){
        listing.images = listing.images || [];
        // append urls
        listing.images.push(...urls);
        writeJson(LISTINGS_FILE, listings);
        listingUpdated = listing;
      }
    }

    res.json({ok:true, files: urls, listing: listingUpdated});
  }catch(err){
    console.error('upload-images error', err);
    res.status(500).json({error:'Upload failed'})
  }
})

app.post('/api/contact', async (req, res) => {
  const {name, email, message, listingId} = req.body;
  const companyEmail = process.env.COMPANY_EMAIL;
  if (!companyEmail) return res.status(500).json({error: 'COMPANY_EMAIL not configured'});

  // send email with nodemailer
  try {
    const transporter = nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port: Number(process.env.SMTP_PORT) || 587,
      secure: false,
      auth: {
        user: process.env.SMTP_USER,
        pass: process.env.SMTP_PASS
      }
    });

    const listingInfo = listingId ? `Listing: ${listingId}` : '';
    await transporter.sendMail({
      from: process.env.SMTP_USER,
      to: companyEmail,
      subject: `Contact from ${name} <${email}>`,
      text: `${message}\n\n${listingInfo}`
    });

    res.json({ok: true});
  } catch (err) {
    console.error(err);
    res.status(500).json({error: 'Failed to send email'});
  }
});

// Return current user info based on JWT
app.get('/api/me', (req, res) => {
  const auth = req.headers.authorization || '';
  const token = auth.startsWith('Bearer ') ? auth.slice(7) : null;
  if(!token) return res.status(401).json({error:'No token'});
  try{
    const payload = jwt.verify(token, process.env.JWT_SECRET || 'secret');
    const users = readJson(USERS_FILE) || [];
    const user = users.find(u=>u.email === payload.email);
    if(!user) return res.status(404).json({error:'User not found'});
    // include model2 flag from payload or user
    user.model2 = user.model2 || payload.model2 || false;
    ensureUserDefaults(user);
    // If balance hasn't been initialized (zero), seed it from propertyValue so account balance
    // reflects the property's value. Persist the change so withdraws can succeed.
    if((typeof user.balance === 'undefined' || Number(user.balance) === 0) && Number(user.propertyValue) > 0){
      user.balance = Number(user.propertyValue) || 0;
      writeJson(USERS_FILE, users);
    }
    // compute ownership based on companyClaim (strict rule)
    const P = Number(user.propertyValue) || 1000000;
    const companyClaim = Number(user.companyClaim) || 0;
    const companyPercent = Math.min(100, Math.round((companyClaim / P) * 10000) / 100);
    const userPercent = Math.max(0, Math.round((100 - companyPercent) * 100) / 100);
    res.json({user: {...user, ownership: {userPercent, companyPercent, propertyValue: P, companyClaim}}});
  }catch(e){
    return res.status(401).json({error:'Invalid token'});
  }
});

// Purchase package (Model 1)
app.post('/api/purchase', (req, res) => {
  const {email, name, packageId, packageAmount} = req.body;
  if (!email || !packageAmount) return res.status(400).json({error: 'Missing fields'});

  const purchases = readJson(PURCHASES_FILE) || [];
  const users = readJson(USERS_FILE) || [];

  const purchase = {
    id: Date.now().toString(),
    email,
    name: name || '',
    packageId,
    packageAmount,
    date: new Date().toISOString()
  };
  purchases.push(purchase);
  writeJson(PURCHASES_FILE, purchases);

  // create or update user
  let user = users.find(u => u.email === email);
  if (!user) {
    user = {email, name: name || '', balance: 0, packages: [], shares: 0, companyShares: 100, propertyValue: 1000000, model2: false};
    users.push(user);
  }
  user.packages.push({packageId, packageAmount, date: purchase.date});

  // unlock model 2 only for 200000 package or greater
  if (packageAmount >= 200000) user.model2 = true;

  // ensure defaults
  ensureUserDefaults(user);

  writeJson(USERS_FILE, users);

  res.json({ok: true, purchase});
});

// Signup (email/password) - returns JWT
app.post('/api/signup', (req, res) => {
  const {email, password, name} = req.body;
  if(!email || !password) return res.status(400).json({error:'Missing email or password'});
  const users = readJson(USERS_FILE) || [];
  if(users.find(u=>u.email === email)) return res.status(400).json({error:'User already exists'});
  const hashed = bcrypt.hashSync(password, 10);
    const user = {email, name: name||'', password: hashed, balance:1000000, packages:[], companyClaim:0, propertyValue:1000000, model2:false};
  users.push(user);
  writeJson(USERS_FILE, users);
  const token = jwt.sign({email, name: user.name, model2: user.model2}, process.env.JWT_SECRET || 'secret', {expiresIn:'7d'});
  res.json({ok:true, token});
});

// Login (email/password) - returns JWT
app.post('/api/login', (req, res) => {
  const {email, password} = req.body;
  if(!email || !password) return res.status(400).json({error:'Missing email or password'});
  const users = readJson(USERS_FILE) || [];
  const user = users.find(u=>u.email === email);
  if(!user) return res.status(400).json({error:'Invalid credentials'});
  if(!user.password) return res.status(400).json({error:'Account has no password (use Google)'});
  const ok = bcrypt.compareSync(password, user.password);
  if(!ok) return res.status(400).json({error:'Invalid credentials'});
  const token = jwt.sign({email, name: user.name, model2: user.model2}, process.env.JWT_SECRET || 'secret', {expiresIn:'7d'});
  res.json({ok:true, token});
});

// Withdraw
app.post('/api/withdraw', (req, res) => {
  // allow JWT auth or email in body
  let {email, amount, method, recipient} = req.body;
  const auth = req.headers.authorization || '';
  const token = auth.startsWith('Bearer ') ? auth.slice(7) : null;
  if(token){
    try{
      const payload = jwt.verify(token, process.env.JWT_SECRET || 'secret');
      email = payload.email;
    }catch(e){
      // ignore and use body email
    }
  }
  if (!email || !amount) return res.status(400).json({error: 'Missing fields'});

  const users = readJson(USERS_FILE) || [];
  const user = users.find(u => u.email === email);
  if (!user) return res.status(404).json({error: 'User not found'});

  const amt = Number(amount);
  if (isNaN(amt) || amt <= 0) return res.status(400).json({error: 'Invalid amount'});

  const fee = Math.round(amt * 0.05);
  const totalDeduct = amt + fee;
  if (user.balance < totalDeduct) return res.status(400).json({error: 'Insufficient balance'});

  // Reserve funds by deducting immediately and mark payout as pending. If payout fails we'll refund.
  user.balance -= totalDeduct;
  user.companyClaim = (Number(user.companyClaim) || 0) + amt;
  ensureUserDefaults(user);

  const txs = readJson(TX_FILE) || [];
  const txId = Date.now().toString();
  const payout_ref = `payout_${txId}`;
  const tx = {id: txId, email, type: 'withdraw', amount: amt, fee, method, date: new Date().toISOString(), status: 'pending', payout_ref, recipient: recipient || null};
  txs.push(tx);
  writeJson(TX_FILE, txs);
  writeJson(USERS_FILE, users);

  // Asynchronously perform payout with the configured provider (mock or real).
  (async function performPayoutLocal(theTx){
    try{
      const useMock = (process.env.USE_MOCK_PAYMENTS || 'true').toLowerCase() === 'true';
      if(useMock){
        // simulate async provider notification after short delay
        setTimeout(async ()=>{
          try{
            await axios.post(`${process.env.BACKEND_URL || `http://localhost:${process.env.PORT||4000}`}/api/payment/payout/webhook`, {payout_ref: theTx.payout_ref, tx_id: theTx.id, status: 'success'});
          }catch(e){console.error('Mock webhook call failed', e)}
        }, 1500);
      } else {
        // Attempt real provider payout using configured env vars
        try{
          const usersLocal = readJson(USERS_FILE) || [];
          const u = usersLocal.find(x=>x.email === theTx.email) || null;
          const recipient = theTx.recipient || (u ? {email:u.email, phone:u.phone} : null);
          const resp = await performProviderPayout(theTx, u || {}, recipient);
          if(!resp.ok){
            // mark transaction failed immediately and refund
            const txs2 = readJson(TX_FILE) || [];
            const found = txs2.find(t=>t.id === theTx.id);
            if(found){
              found.status = 'failed';
            }
            if(u){
              // refund
              const amt = Number(theTx.amount) || 0;
              const fee = Number(theTx.fee) || 0;
              u.balance = (Number(u.balance) || 0) + amt + fee;
              u.companyClaim = Math.max(0, (Number(u.companyClaim) || 0) - amt);
            }
            writeJson(TX_FILE, txs2);
            writeJson(USERS_FILE, usersLocal);
          } else {
            // accepted by provider: keep pending and wait for provider webhook to confirm
            console.log('Payout accepted by provider for tx', theTx.id);
          }
        }catch(err){
          console.error('Provider payout failed', err);
        }
      }
    }catch(err){
      console.error('performPayoutLocal error', err);
    }
  })(tx);

  // Respond immediately with pending status
  res.json({ok: true, status: 'pending', sent: amt, fee, remainingBalance: user.balance, tx});
});

// Repay (deposit)
app.post('/api/repay', (req, res) => {
  let {email, amount} = req.body;
  const auth = req.headers.authorization || '';
  const token = auth.startsWith('Bearer ') ? auth.slice(7) : null;
  if(token){
    try{const payload = jwt.verify(token, process.env.JWT_SECRET || 'secret'); email = payload.email;}catch(e){}
  }
  if (!email || !amount) return res.status(400).json({error: 'Missing fields'});
  const users = readJson(USERS_FILE) || [];
  let user = users.find(u => u.email === email);
  if (!user) {
    user = {email, name: '', balance: 0, packages: [], shares: 0, companyShares: 100, propertyValue:1000000, model2:false};
    users.push(user);
  }
  const amt = Number(amount);
  if (isNaN(amt) || amt <= 0) return res.status(400).json({error: 'Invalid amount'});
  // Deposit goes to company account and increases user's platform balance
  user.balance += amt;
  // Compute principal portion that repays company claim. We assume the deposit contains 5% fee amount;
  // principalRepaid = amt / 1.05
  const principalRepaid = Math.round((amt / 1.05) * 100) / 100;
  user.companyClaim = Math.max(0, (Number(user.companyClaim) || 0) - principalRepaid);
  ensureUserDefaults(user);
  writeJson(USERS_FILE, users);
  const txs = readJson(TX_FILE) || [];
  const tx = {id: Date.now().toString(), email, type: 'repay', amount: amt, date: new Date().toISOString()};
  txs.push(tx);
  writeJson(TX_FILE, txs);
  res.json({ok: true, newBalance: user.balance});
});

// Compute required deposit to clear a specific principal amount (includes 5% fee)
app.get('/api/repay/required', (req, res) => {
  const principalQuery = req.query.principal || req.query.p;
  const principal = Number(principalQuery);
  if (!principalQuery || isNaN(principal) || principal <= 0) {
    return res.status(400).json({error: 'Missing or invalid principal. Provide ?principal=100000'});
  }
  // Required deposit = principal + 5% fee -> principal * 1.05
  // Round up to nearest whole currency unit
  const requiredDeposit = Math.ceil(principal * 1.05);
  const fee = requiredDeposit - principal;
  res.json({principal, requiredDeposit, fee, currency: 'UGX'});
});

app.get('/api/user/:email', (req, res) => {
  const users = readJson(USERS_FILE) || [];
  const user = users.find(u => u.email === req.params.email);
  if (!user) return res.status(404).json({error: 'Not found'});
  // compute ownership percent based on propertyValue
  ensureUserDefaults(user);
  const P = Number(user.propertyValue) || 1000000;
  const companyClaim = Number(user.companyClaim) || 0;
  const companyPercent = Math.min(100, Math.round((companyClaim / P) * 10000) / 100);
  const userPercent = Math.max(0, Math.round((100 - companyPercent) * 100) / 100);
  res.json({...user, ownership: {userPercent, companyPercent, propertyValue: P, companyClaim}});
});

// transactions for a user
app.get('/api/transactions/:email', (req, res) => {
  const auth = req.headers.authorization || '';
  const token = auth.startsWith('Bearer ') ? auth.slice(7) : null;
  let email = req.params.email;
  if(token){
    try{const payload = jwt.verify(token, process.env.JWT_SECRET || 'secret'); email = payload.email;}catch(e){}
  }
  const txs = readJson(TX_FILE) || [];
  const filtered = txs.filter(t => t.email === email).sort((a,b)=> b.date.localeCompare(a.date));
  res.json(filtered);
});

const PORT = process.env.PORT || 4000;
app.listen(PORT, () => console.log('Backend listening on', PORT));
