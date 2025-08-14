# Modern Dating App (Vite + React + MySQL + Express)
A modern, minimal dating app starter with a React (Vite) frontend and an Express + MySQL backend. Includes JWT-based auth, profile editing, swipe/match logic, and basic messaging.

## Features
- User registration & login (JWT)
- Edit profile: name, bio, age, gender, interests, photos (URLs)
- Swipe right/left; auto-create a Match on mutual likes
- List matches
- Simple messaging (REST polling)
- TailwindCSS for a clean UI

## Tech
- Frontend: Vite + React + TailwindCSS
- Backend: Node + Express + MySQL (mysql2), bcrypt, jsonwebtoken, cors
- DB: MySQL (SQL schema provided)

## Quick Start
### 1) MySQL Setup
Create a database and user, then run the schema and (optional) seed:
```sql
-- in MySQL client
CREATE DATABASE datingapp CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
-- then run the provided schema.sql and seed.sql files against this DB
```

### 2) Backend
```bash
cd backend
cp .env.example .env
# edit .env with your MySQL credentials
npm install
npm run dev
```
Backend runs at `http://localhost:4000` by default.

### 3) Frontend
```bash
cd frontend
npm install
npm run dev
```
Frontend runs at the Vite dev server (usually `http://localhost:5173`).

## Environment (.env in backend)
```
PORT=4000
JWT_SECRET=please_change_me
DB_HOST=localhost
DB_PORT=3306
DB_USER=root
DB_PASS=
DB_NAME=datingapp
```

## Notes
- Photo uploads are represented as external URLs in this starter. You can integrate S3/Cloudinary later.
- For production, serve the built frontend via the backend or a CDN and secure env vars/secrets.
