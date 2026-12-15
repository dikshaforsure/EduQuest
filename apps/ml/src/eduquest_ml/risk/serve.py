"""Serve the engagement-risk model: score, flag and the top reasons (SHAP) for each student.

The API sends raw activity (active days, assignments with due/submitted days and scores);
features are computed here with the same code used in training, so the two can't drift apart.
"""

import json
from pathlib import Path

import numpy as np
import xgboost as xgb

from .features import FEATURES, snapshot


class RiskModel:
    def __init__(self, folder: Path):
        self.meta = json.loads((folder / "risk-meta.json").read_text())
        self.booster = xgb.Booster()
        self.booster.load_model(folder / "risk-xgb.json")
        self.threshold = float(self.meta["threshold"])
        self.rounds = int(self.meta["rounds"])

    def predict(self, rows: list[dict]) -> list[dict]:
        feats = [snapshot(r["today"], np.array(sorted(set(r["active_days"])), dtype=int), r["due"], r.get("start_day", 0)) for r in rows]
        X = xgb.DMatrix(np.array([[f[k] for k in FEATURES] for f in feats], dtype=float), feature_names=FEATURES)
        p = self.booster.predict(X, iteration_range=(0, self.rounds))
        contrib = self.booster.predict(X, pred_contribs=True, iteration_range=(0, self.rounds))[:, :-1]
        out = []
        for f, score, c in zip(feats, p, contrib):
            # Reasons: features pushing the score UP, strongest first. Values go back so the API can word them.
            top = [i for i in np.argsort(-c) if c[i] > 0.05][:3]
            out.append({
                "score": float(score),
                "flagged": bool(score >= self.threshold),
                "reasons": [{"feature": FEATURES[i], "value": None if np.isnan(f[FEATURES[i]]) else f[FEATURES[i]], "contribution": float(c[i])} for i in top],
            })
        return out
