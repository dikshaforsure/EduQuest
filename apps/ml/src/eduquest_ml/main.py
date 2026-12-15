"""HTTP API of the ML service.

The service is stateless and never reads the database. The Node API sends the answer history
it is allowed to see (already filtered by school and student) and gets predictions back.
That keeps tenant isolation in one place (Node) and means this service needs no DB credentials.
"""

import os
import secrets

from fastapi import Depends, FastAPI, Header, HTTPException
from pydantic import BaseModel, Field

from . import bkt

app = FastAPI(title="EduQuest ML", version="0.1.0")
TOKEN = os.environ.get("ML_SERVICE_TOKEN", "")


def internal_only(x_internal_token: str = Header(default="")) -> None:
    """Shared-secret check, so only the API can call the service. Empty token = local dev only."""
    if TOKEN and not secrets.compare_digest(x_internal_token, TOKEN):
        raise HTTPException(status_code=401, detail="bad internal token")


class SkillHistory(BaseModel):
    skill: str = Field(max_length=200)
    # First attempts only, oldest first. True = correct.
    answers: list[bool] = Field(max_length=5000)


class PredictRequest(BaseModel):
    skills: list[SkillHistory] = Field(max_length=200)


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
    return {"status": "ok", "models": {"knowledge": "bkt"}}


@app.post("/v1/knowledge/predict", dependencies=[Depends(internal_only)])
def predict(req: PredictRequest) -> PredictResponse:
    out = []
    for s in req.skills:
        pk = bkt.replay(s.answers)
        out.append(SkillPrediction(skill=s.skill, p_known=pk, p_next_correct=bkt.p_correct(pk), mastered=pk >= bkt.MASTERED, model="bkt"))
    return PredictResponse(predictions=out)
