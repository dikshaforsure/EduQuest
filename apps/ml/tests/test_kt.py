"""Knowledge-tracing models. Needs the "train" dependency group (torch, scikit-learn)."""

import numpy as np
import pytest

torch = pytest.importorskip("torch")

from eduquest_ml.kt import bkt_fit, dkt, pfa  # noqa: E402
from eduquest_ml.kt.data import Dataset, Seq, eval_targets  # noqa: E402
from eduquest_ml.kt.dkt_infer import DktRuntime  # noqa: E402


def synthetic(n_students=300, seed=0) -> Dataset:
    """Two skills: skill 0 is learned after a few tries, skill 1 stays at chance."""
    rng = np.random.default_rng(seed)
    seqs = []
    for _ in range(n_students):
        skills = rng.integers(0, 2, 30)
        tries = {0: 0, 1: 0}
        correct = []
        for k in skills:
            p = min(0.95, 0.3 + 0.15 * tries[k]) if k == 0 else 0.5
            correct.append(int(rng.random() < p))
            tries[k] += 1
        seqs.append(Seq(skills.astype(np.int64), np.array(correct, dtype=np.int64)))
    return Dataset(seqs, ["learnable", "noise"])


def test_eval_targets_skip_each_students_first_answer():
    ds = Dataset([Seq(np.array([0, 1, 0]), np.array([1, 0, 1])), Seq(np.array([1, 1]), np.array([0, 1]))], ["a", "b"])
    assert eval_targets(ds).tolist() == [0, 1, 1]


def test_split_keeps_students_whole():
    ds = synthetic(50)
    a, b = ds.split(0.2)
    assert len(a.seqs) + len(b.seqs) == 50 and len(b.seqs) == 10


def test_fitted_bkt_learns_which_skill_improves():
    params = bkt_fit.fit(synthetic())
    assert params[0, 1] > params[1, 1]  # learn rate of the learnable skill is higher


def test_every_model_predicts_one_probability_per_evaluated_answer():
    train, test = synthetic(200).split(0.25)
    n = len(eval_targets(test))
    assert len(bkt_fit.predict(test, bkt_fit.fit(train))) == n
    assert len(pfa.predict(pfa.fit(train, eval_targets(train)), test)) == n
    model, _ = dkt.train(train, test, epochs=1, log=lambda s: None)
    p = dkt.predict(model, test)
    assert len(p) == n and np.all((p > 0) & (p < 1))


def test_numpy_runtime_matches_torch(tmp_path):
    ds = synthetic(40)
    torch.manual_seed(0)
    model = dkt.DKT(ds.n_skills)
    dkt.export(model, ds.vocab, tmp_path / "m.npz")
    rt = DktRuntime(tmp_path / "m.npz")
    s = ds.seqs[0]
    tok = torch.from_numpy(s.skills + ds.n_skills * s.correct)[None]
    with torch.no_grad():
        expected = torch.sigmoid(model(tok)[0, -1]).numpy()
    got = rt.next_correct([(ds.vocab[k], bool(c)) for k, c in zip(s.skills, s.correct)])
    np.testing.assert_allclose(got, expected, atol=1e-5)


def test_runtime_ignores_unknown_skills(tmp_path):
    model = dkt.DKT(2)
    dkt.export(model, ["a", "b"], tmp_path / "m.npz")
    rt = DktRuntime(tmp_path / "m.npz")
    assert rt.next_correct([("zzz", True)]) is None
    assert rt.next_correct([("zzz", True), ("a", True)]).shape == (2,)
