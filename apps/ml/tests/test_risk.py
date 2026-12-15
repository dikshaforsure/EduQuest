import json

import numpy as np
import pytest
import xgboost as xgb
from fastapi.testclient import TestClient

from eduquest_ml import main
from eduquest_ml.risk.features import FEATURES, GRACE_DAYS, label, snapshot


def test_snapshot_uses_only_what_is_known_on_the_day():
    # Due day 50, handed in on day 58 (within the grace). On day 56 it is simply not in yet.
    f = snapshot(56, np.array([10, 40, 55]), [(50, 58, 80.0)])
    assert f["missed_rate"] == 0 and f["late_rate"] == 0
    assert np.isnan(f["last_score"])  # the score doesn't exist yet on day 56
    assert f["days_since_last_activity"] == 1 and f["active_days_14"] == 1 and f["active_days_prev_14"] == 1


def test_missed_and_late_follow_the_grace_period():
    due = [(10, None, None), (20, 20 + GRACE_DAYS + 1, 50.0), (30, 33, 70.0)]
    f = snapshot(60, np.array([]), due)
    assert f["missed_rate"] == pytest.approx(2 / 3)  # never handed in, and too late
    assert f["late_rate"] == pytest.approx(1 / 3)
    assert f["days_since_last_activity"] == 60  # never active maps to the cap


def test_label_window():
    due = [(70, None, None)]
    assert label(56, due, None) == 1  # misses work due within 28 days
    assert label(56, [(70, 71, 90.0)], None) == 0
    assert label(56, [(200, None, None)], None) is None  # nothing due: no prediction
    assert label(56, [], 60) == 1  # withdraws in the window


@pytest.fixture
def model_dir(tmp_path):
    rng = np.random.default_rng(0)
    X = rng.normal(size=(400, len(FEATURES)))
    y = (X[:, FEATURES.index("missed_rate")] > 0).astype(int)
    b = xgb.train({"objective": "binary:logistic", "max_depth": 2}, xgb.DMatrix(X, label=y, feature_names=FEATURES), 20)
    b.save_model(tmp_path / "risk-xgb.json")
    (tmp_path / "risk-meta.json").write_text(json.dumps({"threshold": 0.5, "rounds": 20}))
    return tmp_path


def test_risk_endpoint_scores_and_explains(model_dir, monkeypatch):
    monkeypatch.setattr(main, "RISK_MODEL", "xgb")
    monkeypatch.setattr(main, "RISK_MODEL_DIR", model_dir)
    monkeypatch.setattr(main, "risk", main.load_risk())
    c = TestClient(main.app)
    body = {"students": [
        {"id": "behind", "today": 60, "active_days": [3], "due": [{"due_day": 10}, {"due_day": 30}]},
        {"id": "fine", "today": 60, "active_days": [55, 58], "due": [{"due_day": 10, "submitted_day": 9, "score": 90}]},
    ]}
    r = {s["id"]: s for s in c.post("/v1/risk/predict", json=body).json()["students"]}
    assert r["behind"]["score"] > r["fine"]["score"]
    assert r["behind"]["flagged"] and r["behind"]["reasons"][0]["feature"] == "missed_rate"


def test_risk_endpoint_is_503_without_a_model(monkeypatch):
    monkeypatch.setattr(main, "risk", None)
    r = TestClient(main.app).post("/v1/risk/predict", json={"students": []})
    assert r.status_code == 503
