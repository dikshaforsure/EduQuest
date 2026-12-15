from fastapi.testclient import TestClient

from eduquest_ml import main


def client(token=""):
    main.TOKEN = token
    return TestClient(main.app)


def test_health():
    assert client().get("/health").json()["status"] == "ok"


def test_predict_replays_each_skill():
    r = client().post("/v1/knowledge/predict", json={"events": [{"skill": "Acids", "correct": True}, {"skill": "Light", "correct": False}]})
    assert r.status_code == 200
    p = {x["skill"]: x for x in r.json()["predictions"]}
    assert round(p["Acids"]["p_known"], 6) == 0.6
    assert round(p["Light"]["p_known"], 6) == 0.175758
    assert p["Acids"]["model"] == "bkt"


def test_token_is_required_when_set():
    c = client("s3cret-token")
    body = {"events": []}
    assert c.post("/v1/knowledge/predict", json=body).status_code == 401
    assert c.post("/v1/knowledge/predict", json=body, headers={"x-internal-token": "s3cret-token"}).status_code == 200
    main.TOKEN = ""


def test_rejects_oversized_input():
    r = client().post("/v1/knowledge/predict", json={"events": [{"skill": "x", "correct": True}] * 20001})
    assert r.status_code == 422


def test_dkt_flag_serves_dkt_for_known_skills_and_bkt_for_others(tmp_path, monkeypatch):
    np = __import__("numpy")
    H, E, S = 3, 2, 1
    rng = np.random.default_rng(0)
    np.savez(
        tmp_path / "m.npz",
        vocab=np.array('["Acids"]'),
        embed__weight=rng.normal(size=(2 * S, E)),
        lstm__weight_ih_l0=rng.normal(size=(4 * H, E)),
        lstm__weight_hh_l0=rng.normal(size=(4 * H, H)),
        lstm__bias_ih_l0=np.zeros(4 * H),
        lstm__bias_hh_l0=np.zeros(4 * H),
        out__weight=rng.normal(size=(S, H)),
        out__bias=np.zeros(S),
    )
    monkeypatch.setattr(main, "KNOWLEDGE_MODEL", "dkt")
    monkeypatch.setattr(main, "DKT_MODEL_PATH", tmp_path / "m.npz")
    monkeypatch.setattr(main, "dkt", main.load_dkt())
    r = client().post("/v1/knowledge/predict", json={"events": [{"skill": "Acids", "correct": True}, {"skill": "Light", "correct": True}]})
    p = {x["skill"]: x for x in r.json()["predictions"]}
    assert p["Acids"]["model"] == "dkt" and p["Light"]["model"] == "bkt"
    assert round(p["Acids"]["p_known"], 6) == 0.6  # mastery stays BKT
    assert client().get("/health").json()["models"]["knowledge"] == "dkt"
