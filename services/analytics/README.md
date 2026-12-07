# Progress analytics service (F8)

FastAPI + scikit-learn. The ML method of PRD F8: a random forest that
predicts the next session's % correct. Called only by the Next.js server
(`ANALYTICS_SERVICE_URL`); when it is down or has too little data, the app
uses the TypeScript trend method instead and records `method = 'trend'`.

The service is stateless and stores nothing. Each request carries its own
training rows: numbers only (stage, sessions so far, sessions per week,
recent % of each rating type), never alias codes or other identifiers.
Unknown fields are refused.

```sh
cd services/analytics
python -m venv .venv
.venv/Scripts/python -m pip install -r requirements-dev.txt   # macOS/Linux: .venv/bin/python
.venv/Scripts/python -m pytest
.venv/Scripts/python -m uvicorn app.main:app --port 8000
```

Endpoints: `GET /health`, `POST /predict` with
`{ rows: [{ features, target }], query: features, min_rows }`.
Returns 422 when there are fewer than `min_rows` training rows.
