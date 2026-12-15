"""BKT with parameters fitted per skill by grid search on training log-likelihood.

Phase 0 used textbook defaults for every chapter. Fitting per skill is the standard upgrade and
the fair version of BKT to compare DKT against.
"""

import itertools

import numpy as np

from .data import Dataset

GRID = np.array(
    list(itertools.product([0.1, 0.3, 0.5, 0.7], [0.05, 0.1, 0.2, 0.3], [0.1, 0.2, 0.3], [0.05, 0.1, 0.2])),
    dtype=np.float64,
)  # columns: p_init, p_transit, p_guess, p_slip (guess and slip capped at 0.3 to keep the model identifiable)
DEFAULT = np.array([0.2, 0.15, 0.2, 0.1])
EPS = 1e-6


def _by_skill(ds: Dataset) -> dict[int, list[np.ndarray]]:
    out: dict[int, list[np.ndarray]] = {}
    for s in ds.seqs:
        for k in np.unique(s.skills):
            out.setdefault(int(k), []).append(s.correct[s.skills == k])
    return out


def _step(pk, correct, p):
    p_init, p_t, p_g, p_s = p.T if p.ndim == 2 else p
    if correct:
        post = pk * (1 - p_s) / (pk * (1 - p_s) + (1 - pk) * p_g)
    else:
        post = pk * p_s / (pk * p_s + (1 - pk) * (1 - p_g))
    return post + (1 - post) * p_t


def fit(ds: Dataset) -> np.ndarray:
    """Returns params per skill, shape (n_skills, 4). Skills without training data keep the defaults."""
    params = np.tile(DEFAULT, (ds.n_skills, 1))
    for k, seqs in _by_skill(ds).items():
        ll = np.zeros(len(GRID))
        for answers in seqs:
            pk = GRID[:, 0].copy()
            for c in answers:
                p_right = pk * (1 - GRID[:, 3]) + (1 - pk) * GRID[:, 2]
                ll += np.log(np.clip(p_right if c else 1 - p_right, EPS, 1))
                pk = _step(pk, c, GRID)
        params[k] = GRID[int(np.argmax(ll))]
    return params


def predict(ds: Dataset, params: np.ndarray) -> np.ndarray:
    """P(correct) at every evaluated position, in eval_targets order."""
    out = []
    for s in ds.seqs:
        pk = {}
        preds = np.empty(len(s.skills))
        for t, (k, c) in enumerate(zip(s.skills, s.correct)):
            p = params[k]
            cur = pk.get(k, p[0])
            preds[t] = cur * (1 - p[3]) + (1 - cur) * p[2]
            pk[k] = _step(cur, c, p)
        out.append(preds[1:])
    return np.concatenate(out)
