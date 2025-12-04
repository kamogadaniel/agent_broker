# Brokers Network Legitimacy — MVP

This repository contains a minimal fullstack MVP for Brokers Network Legitimacy.

Overview
- Public listings of land with cards that link to Google Maps
- Package purchase flow (Model 1) to advertise listings
- Dashboard (Model 2) unlocked after purchase of the 200k package
- Contact forms forward to company email (no messages stored in DB)
- Mocked payment endpoints and withdrawal/repay logic (ready for MTN/Airtel mobile-money integration)

Tech stack
- Frontend: React + Vite (minimal) with simple CSS
- Backend: Node.js + Express

````markdown
# Brokers Network Legitimacy — MVP

This repository contains a minimal fullstack MVP for Brokers Network Legitimacy.

Overview
- Public listings of land with cards that link to Google Maps
- Package purchase flow (Model 1) to advertise listings
- Dashboard (Model 2) unlocked after purchase of the 200k package
- Contact forms forward to company email (no messages stored in DB)
- Mocked payment endpoints and withdrawal/repay logic (ready for MTN/Airtel mobile-money integration)

Tech stack
- Frontend: React + Vite (minimal) with simple CSS
- Backend: Node.js + Express

Getting started

1. Backend

```powershell
cd backend
npm install
# copy .env.example to .env and fill values
npm start
```

2. Frontend

```powershell
cd frontend
npm install
npm run dev
```

Notes
- This is an MVP scaffold. Mobile-money (MTN/Airtel) integration is wired as placeholders; configure provider credentials in `.env` and implement the provider-specific checkout/webhook per their docs.
- Contact forms use SMTP (configure `.env`).

Next steps
- Integrate MTN/Airtel mobile-money sandbox keys and callbacks
- Add Google OAuth and real authentication
- Implement persistence with a proper DB (SQLite/Postgres)

````
