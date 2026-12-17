# Sampati — Local Development Setup Guide

## Prerequisites
- **Node.js** v20+ (`v24.15.0` verified) & **npm**
- **PostgreSQL 18** (`C:\Program Files\PostgreSQL\18\bin\`)
- **Python 3.12** with PyTorch + Transformers venv (`C:\Users\MANIK MEHRA\ordexa\ai-service\.venv`) and cached `Qwen/Qwen3-VL-2B-Instruct` weights (`C:\Users\MANIK MEHRA\ordexa\ai-service\models`)

## 1. Environment Configuration
Copy templates (do not commit `.env.local`):
- `web/.env.example` -> `web/.env.local`
- `.env.example` -> `.env` (optional)

Key variables in `web/.env.local`:
```env
NEXT_PUBLIC_APP_ORIGIN=http://localhost:3000
DATABASE_URL=postgresql://sobre:sobre_dev@127.0.0.1:5433/sobre_in
SESSION_SECRET=local-dev-change-this-session-secret-sobre-in-2026
SOBRE_AI_SERVICE_URL=http://127.0.0.1:8090
SOBRE_AI_MODEL_DIR=C:\Users\MANIK MEHRA\ordexa\ai-service\models
SOBRE_AI_MODEL_ID=Qwen/Qwen3-VL-2B-Instruct
SOBRE_AI_LOCAL_FILES_ONLY=true
```

## 2. Initialize & Seed Local PostgreSQL
```powershell
powershell -ExecutionPolicy Bypass -File db/init-local-pg.ps1
cd web
npm install
npm run db:migrate
npm run db:seed
```

## 3. Start Sobre AI & OCR Service (Qwen3-VL-2B-Instruct)
```powershell
$env:SOBRE_AI_MODEL_DIR = "C:\Users\MANIK MEHRA\ordexa\ai-service\models"
$env:SOBRE_AI_MODEL_ID = "Qwen/Qwen3-VL-2B-Instruct"
$env:SOBRE_AI_LOCAL_FILES_ONLY = "true"
cd ai-service
& "C:\Users\MANIK MEHRA\ordexa\ai-service\.venv\Scripts\python.exe" -m uvicorn app.main:app --host 127.0.0.1 --port 8090
```
Verify: `http://127.0.0.1:8090/health`

## 4. Start Web Application
```powershell
cd web
npm run dev
```
Open `http://localhost:3000` (and `/auth/login` with demo accounts `arjun.sharma@sobre.in` or `meera.sharma@sobre.in`, password `SobreDemo@2026`).

## 5. Run Verification & Integration Tests
```powershell
cd web
npx tsc --noEmit
npm run lint
npm run test:integration
```
