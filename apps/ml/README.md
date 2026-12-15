# EduQuest ML service

A small FastAPI service for the models that belong in Python (Phase 2 of `PROJECT_PLAN.md`).
It is stateless: the Node API sends the answer history it is allowed to see and gets predictions back.

```bash
npm run dev:ml     # http://127.0.0.1:8000, also started by `npm run dev`
npm run test:ml    # needs the "train" dependency group (torch, scikit-learn, pandas, mlflow)
```

Endpoints: `GET /health`, `POST /v1/knowledge/predict`. Set `ML_SERVICE_TOKEN` here and in `apps/api/.env` to require the internal token.

## Knowledge tracing (Phase 2.2)

`KNOWLEDGE_MODEL=bkt` (default) serves Bayesian Knowledge Tracing. `KNOWLEDGE_MODEL=dkt` serves the
Deep Knowledge Tracing model in `models/eduquest-dkt.npz` for the skills it was trained on and BKT for the rest.
The service runs DKT in numpy; PyTorch is only needed to train.

```bash
# Compare models on the public ASSISTments 2009-2010 data (download it into data/ first)
uv run --group train python -m eduquest_ml.kt.experiment assistments data/assistments_2009_corrected.csv

# Train the served model on EduQuest's own answers
npm run ml:export -w apps/api
uv run --group train python -m eduquest_ml.kt.experiment eduquest data/eduquest-answers.json --export models/eduquest-dkt.npz
```

Results: [`reports/kt-assistments.md`](reports/kt-assistments.md). Runs are logged to MLflow (`mlflow.db`);
browse them with `uv run --group train mlflow ui --backend-store-uri sqlite:///mlflow.db`.

## Engagement risk (Phase 2.3)

`POST /v1/risk/predict` scores whether a student may miss upcoming work or drop out in the next 28 days,
with the top reasons from SHAP values. `RISK_MODEL=xgb` (default) serves `models/risk-xgb.json`; with
`RISK_MODEL=off` or no model file it answers 503 and the API falls back to two simple rules.
Teachers see a "Might need a check-in" list with reasons in plain words. Scores are never shown and students never see it.

```bash
# Download OULAD into data/oulad/ first, then:
uv run --group train python -m eduquest_ml.risk.train data/oulad
```

Results, the SHAP summary and an error check across groups: [`reports/risk-oulad.md`](reports/risk-oulad.md).

`data/`, `models/` and the MLflow store are gitignored. The ASSISTments file is not redistributed.

### Data acknowledgement

The comparison uses the ASSISTments 2009-2010 skill builder data (corrected version) from the
[ASSISTments TestBed](https://sites.google.com/site/assistmentsdata/home/2009-2010-assistment-data/skill-builder-data-2009-2010),
used under its terms of use. The dataset maintainers ask users to cite Feng, M., Heffernan, N.T. & Koedinger, K.R. (2009),
*Addressing the assessment challenge in an online system that tutors as it assesses*, User Modeling and User-Adapted Interaction, 19(3), 243-266.

The engagement-risk model is trained on the [Open University Learning Analytics Dataset](https://analyse.kmi.open.ac.uk/open-dataset)
(Kuzilek, J., Hlosta, M. & Zdrahal, Z. (2017), *Open University Learning Analytics dataset*, Scientific Data 4, 170171),
licensed CC-BY 4.0. It is not redistributed here.
