"""Performance Factors Analysis (Pavlik et al., 2009): logistic regression on per-skill
easiness plus the student's prior successes and failures on that skill."""

import numpy as np
from scipy import sparse

from .data import Dataset


def features(ds: Dataset) -> sparse.csr_matrix:
    rows, cols, vals = [], [], []
    r = 0
    S = ds.n_skills
    for s in ds.seqs:
        wins: dict[int, int] = {}
        fails: dict[int, int] = {}
        for t, (k, c) in enumerate(zip(s.skills, s.correct)):
            k = int(k)
            if t > 0:  # evaluated positions only, to keep the same order as eval_targets
                rows += [r, r, r]
                cols += [k, S + k, 2 * S + k]
                vals += [1.0, np.log1p(wins.get(k, 0)), np.log1p(fails.get(k, 0))]
                r += 1
            if c:
                wins[k] = wins.get(k, 0) + 1
            else:
                fails[k] = fails.get(k, 0) + 1
    return sparse.csr_matrix((vals, (rows, cols)), shape=(r, 3 * S))


def fit(ds: Dataset, targets: np.ndarray):
    from sklearn.linear_model import LogisticRegression

    model = LogisticRegression(max_iter=2000, C=1.0)
    model.fit(features(ds), targets)
    return model


def predict(model, ds: Dataset) -> np.ndarray:
    return model.predict_proba(features(ds))[:, 1]
