"""Train and evaluate the engagement-risk model on OULAD (Phase 2.3).

    uv run --group train python -m eduquest_ml.risk.train data/oulad

Time-based split, so the model is always tested on courses that ran after the ones it learned from:
  train      2013 presentations, 85% of students
  validation 2013 presentations, the other 15% of students: early stopping and the decision threshold
  test       2014B and 2014J (later courses, students never seen in training)
An earlier version trained on 2013B only and validated on 2013J; with a fifth of the data,
XGBoost fell behind logistic regression (test AUC 0.837 vs 0.849).
Writes models/risk-xgb.json + models/risk-meta.json (for serving) and reports/risk-oulad.md.
"""

import json
import sys
import time
from datetime import date
from pathlib import Path

import numpy as np
import xgboost as xgb
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import average_precision_score, f1_score, precision_score, recall_score, roc_auc_score
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler

from .features import FEATURES, GRACE_DAYS, HORIZON, load_oulad

ROOT = Path(__file__).resolve().parents[3]
GROUPS = ["gender", "age_band", "disability", "imd_band"]


def rule_score(df) -> np.ndarray:
    """The simple baseline a teacher might use: two weeks of silence, or missing half the work so far."""
    return ((df["days_since_last_activity"] >= 14) | (df["missed_rate"].fillna(0) >= 0.5)).astype(float).to_numpy()


def best_threshold(y, p) -> float:
    grid = np.linspace(0.05, 0.95, 91)
    return float(grid[int(np.argmax([f1_score(y, p >= t) for t in grid]))])


def scores(y, p, t) -> dict:
    flag = p >= t
    return {
        "auc": float(roc_auc_score(y, p)) if len(np.unique(p)) > 2 else float("nan"),
        "pr_auc": float(average_precision_score(y, p)) if len(np.unique(p)) > 2 else float("nan"),
        "f1": float(f1_score(y, flag)),
        "precision": float(precision_score(y, flag)),
        "recall": float(recall_score(y, flag)),
        "flagged": float(flag.mean()),
    }


def main(folder: Path):
    import mlflow

    t0 = time.time()
    df = load_oulad(folder)
    y2013 = df[df["year"] == 2013]
    rng = np.random.default_rng(42)
    students = y2013["student"].unique()
    held = set(rng.choice(students, size=int(0.15 * len(students)), replace=False))
    train = y2013[~y2013["student"].isin(held)]
    val = y2013[y2013["student"].isin(held)]
    test = df[df["year"] == 2014]
    print(f"{len(df)} snapshots ({time.time() - t0:.0f}s): train {len(train)}, validation {len(val)}, test {len(test)}")
    X = lambda d: d[FEATURES].to_numpy(dtype=float)
    y = lambda d: d["label"].to_numpy()

    mlflow.set_tracking_uri(f"sqlite:///{(ROOT / 'mlflow.db').as_posix()}")
    mlflow.set_experiment("engagement-risk-oulad")
    results, test_pred = {}, {}

    def record(name, p_val, p_test, t, params):
        results[name] = {**scores(y(test), p_test, t), "threshold": t}
        test_pred[name] = p_test
        with mlflow.start_run(run_name=name):
            mlflow.log_params({"model": name, "horizon_days": HORIZON, "grace_days": GRACE_DAYS, **params})
            mlflow.log_metrics({k: v for k, v in results[name].items() if v == v})
        r = results[name]
        print(f"  {name:<10} AUC {r['auc']:.4f}  F1 {r['f1']:.4f}  precision {r['precision']:.4f}  recall {r['recall']:.4f}")

    record("rule", rule_score(val), rule_score(test), 0.5, {"rule": "gap>=14d or missed_rate>=0.5"})

    medians = train[FEATURES].median()
    lr = make_pipeline(StandardScaler(), LogisticRegression(max_iter=2000))
    lr.fit(train[FEATURES].fillna(medians), y(train))
    pv, pt = lr.predict_proba(val[FEATURES].fillna(medians))[:, 1], lr.predict_proba(test[FEATURES].fillna(medians))[:, 1]
    record("logreg", pv, pt, best_threshold(y(val), pv), {"imputation": "train medians"})

    params = {"objective": "binary:logistic", "eval_metric": "auc", "max_depth": 4, "eta": 0.05, "subsample": 0.8, "colsample_bytree": 0.8, "min_child_weight": 20, "seed": 42}
    dtrain = xgb.DMatrix(X(train), label=y(train), feature_names=FEATURES)
    dval = xgb.DMatrix(X(val), label=y(val), feature_names=FEATURES)
    dtest = xgb.DMatrix(X(test), label=y(test), feature_names=FEATURES)
    booster = xgb.train(params, dtrain, num_boost_round=2000, evals=[(dval, "val")], early_stopping_rounds=50, verbose_eval=False)
    rounds = booster.best_iteration + 1
    pv = booster.predict(dval, iteration_range=(0, rounds))
    pt = booster.predict(dtest, iteration_range=(0, rounds))
    t = best_threshold(y(val), pv)
    record("xgboost", pv, pt, t, {**params, "rounds": rounds})

    # SHAP: XGBoost's built-in TreeSHAP contributions (last column is the bias term).
    contrib = booster.predict(dtest, pred_contribs=True, iteration_range=(0, rounds))[:, :-1]
    importance = sorted(zip(FEATURES, np.abs(contrib).mean(axis=0)), key=lambda x: -x[1])

    flag = pt >= t
    yt = y(test)
    fairness = []
    for g in GROUPS:
        for value, idx in test.groupby(g).indices.items():
            pos, neg = yt[idx] == 1, yt[idx] == 0
            fairness.append({
                "group": g, "value": str(value), "n": len(idx),
                "positive_rate": float(pos.mean()), "flagged": float(flag[idx].mean()),
                "recall": float(flag[idx][pos].mean()) if pos.any() else float("nan"),
                "false_positive_rate": float(flag[idx][neg].mean()) if neg.any() else float("nan"),
            })

    models = ROOT / "models"
    models.mkdir(exist_ok=True)
    booster.save_model(models / "risk-xgb.json")
    (models / "risk-meta.json").write_text(json.dumps({"features": FEATURES, "threshold": round(t, 2), "rounds": rounds, "trained_on": "OULAD 2013 presentations", "horizon_days": HORIZON, "grace_days": GRACE_DAYS}, indent=2))
    write_report(df, train, val, test, results, importance, fairness, rounds)
    print(f"  saved models/risk-xgb.json (threshold {t:.2f}, {rounds} rounds) and reports/risk-oulad.md")


def write_report(df, train, val, test, results, importance, fairness, rounds):
    rows = "\n".join(
        f"| {m} | {r['auc']:.4f} | {r['pr_auc']:.4f} | {r['f1']:.4f} | {r['precision']:.4f} | {r['recall']:.4f} | {r['flagged']:.3f} | {r['threshold']:.2f} |"
        for m, r in results.items()
    )
    imp = "\n".join(f"| {f} | {v:.4f} |" for f, v in importance)
    fair = "\n".join(
        f"| {r['group']} | {r['value']} | {r['n']} | {r['positive_rate']:.3f} | {r['flagged']:.3f} | {r['recall']:.3f} | {r['false_positive_rate']:.3f} |" for r in fairness
    )
    path = ROOT / "reports" / "risk-oulad.md"
    path.write_text(
        f"""# Engagement-risk model: OULAD evaluation

Generated by `python -m eduquest_ml.risk.train` on {date.today().isoformat()}. Data: [Open University Learning Analytics Dataset](https://analyse.kmi.open.ac.uk/open-dataset)
(Kuzilek, Hlosta & Zdrahal, 2017, *Scientific Data* 4:170171), CC-BY 4.0, not redistributed here.

**Task.** For a student still enrolled on day d of a course (d = 28, 56, ... 196), predict whether in the next {HORIZON} days they will
miss an assessment that falls due (or submit it more than {GRACE_DAYS} days late), or withdraw. Snapshots with nothing due and no withdrawal are skipped.
Features use only what is known on day d. Demographics are not features; they are used only for the error check below.

**Split by time.** Train on 2013 courses ({len(train)} snapshots), choose the threshold and stop early on 15% of 2013 students held out ({len(val)}), test on the 2014 courses ({len(test)}), which ran later.
Positive rate in test: {test['label'].mean():.3f}. XGBoost stopped at {rounds} rounds.

| Model | AUC | PR-AUC | F1 | Precision | Recall | Share flagged | Threshold |
|---|---|---|---|---|---|---|---|
{rows}

The rule is: flag if 14+ days without activity or at least half of the work so far missed.
XGBoost minus logistic regression: AUC {results['xgboost']['auc'] - results['logreg']['auc']:+.4f}, F1 {results['xgboost']['f1'] - results['logreg']['f1']:+.4f}.
A gap this small is a tie; XGBoost is served because its SHAP values explain non-linear effects (a long silence matters more than a short one).

## What drives the model (mean |SHAP| on the test set)

| Feature | Mean absolute contribution (log-odds) |
|---|---|
{imp}

## Errors across groups (test set, XGBoost at its threshold)

Recall is the share of students who did fall behind that the model caught. False positive rate is the share who didn't but were flagged anyway.

| Attribute | Group | n | Fell behind | Flagged | Recall | False positive rate |
|---|---|---|---|---|---|---|
{fair}

## Caveats

- OULAD is a UK distance-learning university, not a school. The method and features carry over; the fitted model should be retrained on EduQuest data before its scores are trusted for school students.
- OULAD gives the submission date and the score but not the date the score was released, so a few snapshots may see a mark slightly before the student did.
""",
        encoding="utf-8",
    )


if __name__ == "__main__":
    main(Path(sys.argv[1]))
