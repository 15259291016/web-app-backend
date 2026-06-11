# FastAPI Backend

## Install

```powershell
cd E:\code\python\20260610睿光智泽\backend
python -m venv .venv
.venv\Scripts\activate
pip install -r requirements.txt
Copy-Item .env.example .env
python -m uvicorn app.main:app --reload --port 8000
```

## Redis Worker

```powershell
cd E:\code\python\20260610睿光智泽\backend
python -m app.worker
```

## Endpoints

- `POST /auth/register`
- `POST /auth/login`
- `POST /auth/refresh`
- `POST /auth/logout`
- `GET /auth/me`
- `GET /admin/summary`
- `POST /files`
- `GET /files`
- `POST /jobs`
- `GET /jobs`
- `GET /health`
- `WS /ws/jobs?token=...`
