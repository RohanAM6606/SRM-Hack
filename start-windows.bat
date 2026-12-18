@echo off
if not exist .env copy .env.example .env
echo Before starting, make sure PostgreSQL is running and DATABASE_URL in .env is correct.
echo Install dependencies with: npm install
echo Start the application with: npm run dev
pause
