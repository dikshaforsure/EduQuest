# EduQuest ML service

A small FastAPI service for the models that belong in Python (Phase 2 of `PROJECT_PLAN.md`).
It is stateless: the Node API sends the answer history it is allowed to see and gets predictions back.

```bash
npm run dev:ml     # http://127.0.0.1:8000, also started by `npm run dev`
npm run test:ml
```

Endpoints: `GET /health`, `POST /v1/knowledge/predict`. Set `ML_SERVICE_TOKEN` here and in `apps/api/.env` to require the internal token.
