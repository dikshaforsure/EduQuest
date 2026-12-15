"""Features for the engagement-risk model.

The same features are computed from OULAD (to train and evaluate) and from EduQuest (to serve),
so they are rates and day counts rather than raw click totals, which differ wildly between a
university VLE and a school app. Demographics are deliberately NOT features; they are kept only
to check the model's errors across groups.

A snapshot is one student on one day ("cutoff") of a course. The label asks: in the next
HORIZON days, does the student miss an assessment that falls due, or withdraw?
"""

from pathlib import Path

import numpy as np

FEATURES = [
    "days_since_last_activity",
    "active_days_14",
    "active_days_prev_14",
    "activity_change",
    "due_so_far",
    "missed_rate",
    "late_rate",
    "last_score",
    "mean_score",
    "score_trend",
    "days_into_course",
    "due_next_14",
]
CUTOFFS = [28, 56, 84, 112, 140, 168, 196]
HORIZON = 28
MAX_GAP = 60  # days_since_last_activity is capped here; "never active" also maps to it
# Work handed in up to a week late counts as late, not missed. Without the grace, any late
# submission counted and over half of all snapshots were positive (52-64% by year).
GRACE_DAYS = 7


def _missed(d) -> bool:
    return d[1] is None or d[1] > d[0] + GRACE_DAYS


def snapshot(cutoff: int, active_days: np.ndarray, due: list[tuple[int, int | None, float | None]], start_day: int = 0) -> dict:
    """Features for one student at one cutoff, from plain lists, so OULAD and EduQuest share it.

    active_days: sorted unique days with any activity, relative to the course start.
    due: (due_day, submitted_day or None, score 0-100 or None) for every assessment of the course.
    """
    past = active_days[active_days <= cutoff]
    last14 = np.sum((past > cutoff - 14))
    prev14 = np.sum((past > cutoff - 28) & (past <= cutoff - 14))
    # Only what is known on the cutoff day: a submission after it hasn't happened yet.
    done = [(day, sub if sub is not None and sub <= cutoff else None, score if sub is not None and sub <= cutoff else None) for day, sub, score in due if day <= cutoff]
    missed = [d for d in done if (d[1] is None and cutoff > d[0] + GRACE_DAYS) or (d[1] is not None and d[1] > d[0] + GRACE_DAYS)]
    late = [d for d in done if d[1] is not None and d[0] < d[1] <= d[0] + GRACE_DAYS]
    scores = [d[2] for d in sorted(done, key=lambda d: d[0]) if d[2] is not None]
    return {
        "days_since_last_activity": float(min(MAX_GAP, cutoff - past[-1])) if len(past) else float(MAX_GAP),
        "active_days_14": float(last14),
        "active_days_prev_14": float(prev14),
        "activity_change": float(last14 - prev14),
        "due_so_far": float(len(done)),
        "missed_rate": len(missed) / len(done) if done else np.nan,
        "late_rate": len(late) / len(done) if done else np.nan,
        "last_score": scores[-1] if scores else np.nan,
        "mean_score": float(np.mean(scores)) if scores else np.nan,
        "score_trend": scores[-1] - float(np.mean(scores[:-1])) if len(scores) > 1 else np.nan,
        "days_into_course": float(cutoff - start_day),
        "due_next_14": float(sum(1 for d in due if cutoff < d[0] <= cutoff + 14)),
    }


def label(cutoff: int, due: list[tuple[int, int | None, float | None]], withdrew_day: int | None) -> int | None:
    """1 if the student misses work due in (cutoff, cutoff+HORIZON] (or is more than GRACE_DAYS late) or withdraws in it.
    None when nothing is due in the window and they don't withdraw: there is nothing to predict."""
    window = [d for d in due if cutoff < d[0] <= cutoff + HORIZON]
    if withdrew_day is not None and cutoff < withdrew_day <= cutoff + HORIZON:
        return 1
    if not window:
        return None
    return int(any(_missed(d) for d in window))


def load_oulad(folder: Path):
    """Snapshots from OULAD as a pandas DataFrame with FEATURES, label, presentation and demographic columns."""
    import pandas as pd

    info = pd.read_csv(folder / "studentInfo.csv")
    reg = pd.read_csv(folder / "studentRegistration.csv", na_values="?")
    ass = pd.read_csv(folder / "assessments.csv", na_values="?")
    ass = ass[ass["assessment_type"].isin(["TMA", "CMA"]) & ass["date"].notna()]
    sub = pd.read_csv(folder / "studentAssessment.csv", na_values="?")
    vle = pd.read_csv(folder / "studentVle.csv", usecols=["code_module", "code_presentation", "id_student", "date"])
    key = ["code_module", "code_presentation", "id_student"]
    active = vle.drop_duplicates().groupby(key)["date"].apply(lambda s: np.sort(s.to_numpy()))

    withdrew_at = {
        (r.code_module, r.code_presentation, r.id_student): None if pd.isna(r.date_unregistration) else int(r.date_unregistration)
        for r in reg.itertuples()
    }
    submitted = {(r.id_assessment, r.id_student): (int(r.date_submitted), None if pd.isna(r.score) else float(r.score)) for r in sub.itertuples()}
    course_due = {k: list(zip(g["id_assessment"], g["date"].astype(int))) for k, g in ass.groupby(["code_module", "code_presentation"])}

    rows = []
    for st in info.itertuples():
        k = (st.code_module, st.code_presentation, st.id_student)
        withdrew = withdrew_at.get(k)
        due = []
        for aid, day in course_due.get((st.code_module, st.code_presentation), []):
            got = submitted.get((aid, st.id_student))
            due.append((day, got[0] if got else None, got[1] if got else None))
        days = active.get(k, np.array([], dtype=int))
        for cutoff in CUTOFFS:
            if withdrew is not None and withdrew <= cutoff:
                break  # already gone: no prediction to make
            y = label(cutoff, due, withdrew)
            if y is None:
                continue
            rows.append({
                **snapshot(cutoff, days, due),
                "label": y,
                "cutoff": cutoff,
                "module": st.code_module,
                "presentation": st.code_presentation,
                "year": int(st.code_presentation[:4]),
                "student": st.id_student,
                "gender": st.gender,
                "age_band": st.age_band,
                "disability": st.disability,
                "imd_band": st.imd_band,
            })
    return pd.DataFrame(rows)
