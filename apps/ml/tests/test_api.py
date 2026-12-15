from fastapi.testclient import TestClient

from eduquest_ml import main


def client(token=""):
    main.TOKEN = token
    return TestClient(main.app)


def test_health():
    assert client().get("/health").json()["status"] == "ok"


def test_predict_replays_each_skill():
    r = client().post("/v1/knowledge/predict", json={"skills": [{"skill": "Acids", "answers": [True]}, {"skill": "Light", "answers": []}]})
    assert r.status_code == 200
    p = {x["skill"]: x for x in r.json()["predictions"]}
    assert round(p["Acids"]["p_known"], 6) == 0.6
    assert round(p["Light"]["p_known"], 6) == 0.2
    assert p["Acids"]["model"] == "bkt"


def test_token_is_required_when_set():
    c = client("s3cret-token")
    body = {"skills": []}
    assert c.post("/v1/knowledge/predict", json=body).status_code == 401
    assert c.post("/v1/knowledge/predict", json=body, headers={"x-internal-token": "s3cret-token"}).status_code == 200
    main.TOKEN = ""


def test_rejects_oversized_input():
    r = client().post("/v1/knowledge/predict", json={"skills": [{"skill": "x", "answers": [True] * 5001}]})
    assert r.status_code == 422
