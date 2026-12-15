"""HTTP API of the ML service.

The service is stateless and never reads the database. The Node API sends the answer history
it is allowed to see (already filtered by school and student) and gets predictions back.
That keeps tenant isolation in one place (Node) and means this service needs no DB credentials.

Knowledge model (feature flag KNOWLEDGE_MODEL):
  bkt  (default) Bayesian Knowledge Tracing with the same defaults as the API.
  dkt  Deep Knowledge Tracing from DKT_MODEL_PATH, for skills the model was trained on.
       Other skills, or a missing model file, fall back to BKT per skill.
p_known always comes from BKT: it is what the mastery bars show. DKT changes p_next_correct.
"""

import logging
import os
import secrets
from pathlib import Path

from dotenv import load_dotenv
from fastapi import Depends, FastAPI, Header, HTTPException
from pydantic import BaseModel, Field

from . import bkt
from .telemetry import predictions, setup, tracer

# Local settings from apps/ml/.env, if present (gitignored). Real environment variables win.
load_dotenv(Path(__file__).resolve().parents[2] / ".env")

log = logging.getLogger("eduquest_ml")
app = FastAPI(title="EduQuest ML", version="0.2.0")
setup(app)  # OpenTelemetry, only when OTEL_EXPORTER_OTLP_ENDPOINT is set (Phase 2.6)
TOKEN = os.environ.get("ML_SERVICE_TOKEN", "")
KNOWLEDGE_MODEL = os.environ.get("KNOWLEDGE_MODEL", "bkt")
DKT_MODEL_PATH = Path(os.environ.get("DKT_MODEL_PATH", Path(__file__).resolve().parents[2] / "models" / "eduquest-dkt.npz"))


def load_dkt():
    if KNOWLEDGE_MODEL != "dkt":
        return None
    if not DKT_MODEL_PATH.exists():
        log.warning("KNOWLEDGE_MODEL=dkt but %s is missing; serving BKT", DKT_MODEL_PATH)
        return None
    from .kt.dkt_infer import DktRuntime

    return DktRuntime(DKT_MODEL_PATH)


dkt = load_dkt()

# Engagement-risk model (Phase 2.3). RISK_MODEL=xgb (default) serves models/risk-xgb.json; with "off" or no file the
# endpoint answers 503 and the API uses its own rules.
RISK_MODEL = os.environ.get("RISK_MODEL", "xgb")
RISK_MODEL_DIR = Path(os.environ.get("RISK_MODEL_DIR", DKT_MODEL_PATH.parent))


def load_risk():
    if RISK_MODEL != "xgb":
        return None
    if not (RISK_MODEL_DIR / "risk-xgb.json").exists():
        log.warning("RISK_MODEL=xgb but %s/risk-xgb.json is missing; risk endpoint disabled", RISK_MODEL_DIR)
        return None
    from .risk.serve import RiskModel

    return RiskModel(RISK_MODEL_DIR)


risk = load_risk()


def internal_only(x_internal_token: str = Header(default="")) -> None:
    """Shared-secret check, so only the API can call the service. Empty token = local dev only."""
    if TOKEN and not secrets.compare_digest(x_internal_token, TOKEN):
        raise HTTPException(status_code=401, detail="bad internal token")


class Event(BaseModel):
    skill: str = Field(max_length=200)
    correct: bool


class PredictRequest(BaseModel):
    # One student's first-attempt answers across all their subjects, oldest first.
    events: list[Event] = Field(max_length=20000)


class SkillPrediction(BaseModel):
    skill: str
    p_known: float
    p_next_correct: float
    mastered: bool
    model: str


class PredictResponse(BaseModel):
    predictions: list[SkillPrediction]


@app.get("/health")
def health() -> dict:
    return {"status": "ok", "models": {"knowledge": "dkt" if dkt else "bkt", "dkt_skills": dkt.n_skills if dkt else 0, "risk": "xgb" if risk else "off"}}


@app.post("/v1/knowledge/predict", dependencies=[Depends(internal_only)])
def predict(req: PredictRequest) -> PredictResponse:
    by_skill: dict[str, list[bool]] = {}
    for e in req.events:
        by_skill.setdefault(e.skill, []).append(e.correct)
    with tracer.start_as_current_span("knowledge.infer", attributes={"ml.model": "dkt" if dkt else "bkt", "ml.events": len(req.events)}):
        next_dkt = dkt.next_correct([(e.skill, e.correct) for e in req.events]) if dkt else None
    out = []
    for skill, answers in by_skill.items():
        pk = bkt.replay(answers)
        k = dkt.index.get(skill) if next_dkt is not None else None
        p_next, model = (float(next_dkt[k]), "dkt") if k is not None else (bkt.p_correct(pk), "bkt")
        out.append(SkillPrediction(skill=skill, p_known=pk, p_next_correct=p_next, mastered=pk >= bkt.MASTERED, model=model))
    predictions.add(len(out), {"endpoint": "knowledge", "model": "dkt" if dkt else "bkt"})
    return PredictResponse(predictions=out)


class DueItem(BaseModel):
    due_day: int
    submitted_day: int | None = None
    score: float | None = Field(default=None, ge=0, le=100)


class RiskStudent(BaseModel):
    id: str = Field(max_length=64)
    today: int = Field(ge=0, le=3650)
    active_days: list[int] = Field(max_length=3650)
    due: list[DueItem] = Field(max_length=1000)


class RiskRequest(BaseModel):
    students: list[RiskStudent] = Field(max_length=500)


@app.post("/v1/risk/predict", dependencies=[Depends(internal_only)])
def predict_risk(req: RiskRequest) -> dict:
    if not risk:
        raise HTTPException(status_code=503, detail="risk model not loaded")
    rows = [{"today": s.today, "active_days": s.active_days, "due": [(d.due_day, d.submitted_day, d.score) for d in s.due]} for s in req.students]
    with tracer.start_as_current_span("risk.infer", attributes={"ml.model": "xgb", "ml.students": len(rows)}):
        scored = risk.predict(rows)
    predictions.add(len(scored), {"endpoint": "risk", "model": "xgb"})
    return {"model": "xgb", "threshold": risk.threshold, "students": [{"id": s.id, **r} for s, r in zip(req.students, scored)]}
