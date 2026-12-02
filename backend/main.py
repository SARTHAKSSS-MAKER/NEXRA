import csv
import io
import json
import os
from datetime import date, datetime
from pathlib import Path
from typing import Literal, Optional

import joblib
import numpy as np
import pandas as pd
from fastapi import Depends, FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import func
from sqlalchemy.orm import Session

try:
    from database import SessionLocal, engine
    from models import Base, RiskSettings, Transaction
except ImportError:
    from backend.database import SessionLocal, engine
    from backend.models import Base, RiskSettings, Transaction


# =========================================================
# DATABASE & APP INITIALIZATION
# =========================================================

Base.metadata.create_all(bind=engine)

app = FastAPI(
    title="NEXRA Risk Analytics API",
    description="Financial Transaction Fraud Detection, Linear SHAP Explainability, and Risk Operations API",
    version="2.0.0",
)

allowed_origins_env = os.getenv(
    "ALLOWED_ORIGINS",
    "http://localhost:5173,http://127.0.0.1:5173",
)
allowed_origins = [o.strip() for o in allowed_origins_env.split(",") if o.strip()]

app.add_middleware(
    CORSMiddleware,
    allow_origins=allowed_origins,
    allow_origin_regex=r"https://.*\.(vercel\.app|onrender\.com)",
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


# =========================================================
# ML ARTIFACTS (LIGHTWEIGHT & CACHED AT STARTUP)
# =========================================================

BASE_DIR = Path(__file__).resolve().parents[1]
MODELS_DIR = BASE_DIR / "ml" / "models"

MODEL_PATH = MODELS_DIR / "fraud_detection_model.pkl"
SCALER_PATH = MODELS_DIR / "scaler.pkl"
METRICS_PATH = MODELS_DIR / "model_metrics.json"
SAMPLES_PATH = MODELS_DIR / "test_samples.json"

FEATURE_NAMES = ["Time", *[f"V{i}" for i in range(1, 29)], "Amount"]

fraud_model = None
scaler = None
cached_metrics: dict = {}
cached_samples: list[dict] = []
background_mean = np.zeros(30, dtype=np.float64)
stream_cursor = {"mixed": 0, "fraud": 0, "legit": 0}


def load_artifacts():
    global fraud_model, scaler, cached_metrics, cached_samples, background_mean

    print("\n" + "=" * 60)
    print("NEXRA v2.0 — LOADING PRODUCTION ML ARTIFACTS")
    print("=" * 60)

    if MODEL_PATH.exists() and SCALER_PATH.exists():
        fraud_model = joblib.load(MODEL_PATH)
        scaler = joblib.load(SCALER_PATH)
        print(f"✓ Model loaded: {MODEL_PATH.name}")
        print(f"✓ Scaler loaded: {SCALER_PATH.name}")
    else:
        print("✗ WARNING: Model or scaler missing. Run: python ml/scripts/train_model.py")

    if METRICS_PATH.exists():
        with open(METRICS_PATH, "r", encoding="utf-8") as f:
            cached_metrics = json.load(f)
        if "background_mean" in cached_metrics and len(cached_metrics["background_mean"]) == 30:
            background_mean = np.asarray(cached_metrics["background_mean"], dtype=np.float64)
        print(f"✓ Cached metrics loaded: {METRICS_PATH.name}")
    else:
        print("✗ WARNING: model_metrics.json missing. Run: python ml/scripts/train_model.py")

    if SAMPLES_PATH.exists():
        with open(SAMPLES_PATH, "r", encoding="utf-8") as f:
            payload = json.load(f)
            cached_samples = payload.get("samples", [])
        print(f"✓ Held-out test samples loaded: {len(cached_samples)} rows")
    else:
        print("✗ WARNING: test_samples.json missing. Run: python ml/scripts/train_model.py")

    print("=" * 60 + "\n")


load_artifacts()


# =========================================================
# HELPERS: SETTINGS, SCORING & LINEAR SHAP EXPLAINABILITY
# =========================================================

def get_or_create_settings(db: Session) -> RiskSettings:
    settings = db.query(RiskSettings).filter(RiskSettings.id == 1).first()
    if not settings:
        settings = RiskSettings(
            id=1,
            review_threshold=50,
            block_threshold=80,
            auto_block_high_risk=True,
            notifications=True,
            real_time_monitoring=True,
        )
        db.add(settings)
        db.commit()
        db.refresh(settings)
    return settings


def format_feature_label(name: str) -> str:
    if name == "Amount":
        return "Transaction Amount"
    if name == "Time":
        return "Elapsed Time"
    return f"Behavioral Signal {name}"


def compute_linear_shap(raw_features: list[float], scaled_row: np.ndarray, top_k: int = 6) -> list[dict]:
    """
    Exact analytical Linear SHAP attribution for Logistic Regression:
        phi_i = w_i * (x_scaled_i - E[x_scaled_i])
    Measures each feature's exact log-odds push toward or away from fraud.
    """
    if fraud_model is None or not hasattr(fraud_model, "coef_"):
        return []

    weights = fraud_model.coef_[0]
    contributions = weights * (scaled_row - background_mean)
    total_abs = float(np.sum(np.abs(contributions))) or 1.0

    ranked = sorted(
        range(len(FEATURE_NAMES)),
        key=lambda i: abs(float(contributions[i])),
        reverse=True,
    )[:top_k]

    factors = []
    for idx in ranked:
        val = float(contributions[idx])
        name = FEATURE_NAMES[idx]
        factors.append({
            "feature": name,
            "label": format_feature_label(name),
            "raw_value": round(float(raw_features[idx]), 4),
            "shap_value": round(val, 4),
            "impact_percent": round((abs(val) / total_abs) * 100, 1),
            "direction": "increases_risk" if val >= 0 else "decreases_risk",
        })
    return factors


def classify_decision(risk_score: float, settings: RiskSettings) -> tuple[str, str, str]:
    block_t = settings.block_threshold
    review_t = min(settings.review_threshold, block_t)

    if risk_score >= block_t:
        risk_level = "Critical"
        status = "Blocked" if settings.auto_block_high_risk else "Review"
        analyst_status = "Pending"
    elif risk_score >= review_t:
        risk_level = "High"
        status = "Review"
        analyst_status = "Pending"
    elif risk_score >= max(20, review_t // 2):
        risk_level = "Medium"
        status = "Approved"
        analyst_status = "Auto-Cleared"
    else:
        risk_level = "Low"
        status = "Approved"
        analyst_status = "Auto-Cleared"

    return risk_level, status, analyst_status


def serialize_transaction(txn: Transaction) -> dict:
    try:
        factors = json.loads(txn.top_factors_json or "[]")
    except Exception:
        factors = []

    return {
        "id": txn.transaction_id,
        "db_id": txn.id,
        "amount": round(float(txn.amount), 2),
        "time_sec": round(float(txn.time_sec or 0.0), 1),
        "source": txn.source,
        "actual_label": txn.actual_label,
        "fraud_probability": round(float(txn.fraud_probability), 4),
        "fraud_probability_percent": round(float(txn.fraud_probability) * 100, 2),
        "risk_score": round(float(txn.risk_score), 2),
        "risk_level": txn.risk_level,
        "status": txn.status,
        "analyst_status": txn.analyst_status,
        "analyst_notes": txn.analyst_notes or "",
        "top_factors": factors,
        "created_at": txn.created_at.isoformat() if txn.created_at else None,
    }


def score_and_store_transaction(
    features: list[float],
    db: Session,
    source: str = "Single Scan",
    actual_label: Optional[str] = None,
) -> dict:
    if fraud_model is None or scaler is None:
        raise HTTPException(
            status_code=503,
            detail="ML model or scaler is not loaded. Run ml/scripts/train_model.py first.",
        )

    if len(features) != 30:
        raise HTTPException(status_code=400, detail="Exactly 30 numerical features are required.")

    settings = get_or_create_settings(db)

    df_input = pd.DataFrame([features], columns=FEATURE_NAMES)
    scaled = scaler.transform(df_input)
    prediction = int(fraud_model.predict(scaled)[0])
    fraud_prob = float(fraud_model.predict_proba(scaled)[0][1])
    risk_score = round(fraud_prob * 100.0, 2)

    risk_level, status, analyst_status = classify_decision(risk_score, settings)
    top_factors = compute_linear_shap(features, scaled[0], top_k=6)

    next_num = (db.query(func.max(Transaction.id)).scalar() or 0) + 1
    txn_code = f"TXN-{next_num:05d}"

    txn = Transaction(
        transaction_id=txn_code,
        amount=float(features[-1]),
        time_sec=float(features[0]),
        source=source,
        actual_label=actual_label,
        fraud_probability=fraud_prob,
        risk_score=risk_score,
        risk_level=risk_level,
        status=status,
        analyst_status=analyst_status,
        analyst_notes="",
        top_factors_json=json.dumps(top_factors),
    )

    db.add(txn)
    db.commit()
    db.refresh(txn)

    result = serialize_transaction(txn)
    result["success"] = True
    result["prediction"] = prediction
    result["fraud"] = prediction == 1
    result["result"] = "Fraud" if prediction == 1 else "Legitimate"
    return result


# =========================================================
# REQUEST SCHEMAS
# =========================================================

class PredictionRequest(BaseModel):
    model_config = ConfigDict(
        json_schema_extra={
            "example": {
                "features": [0.0] * 29 + [125.5],
                "source": "Single Scan",
            }
        }
    )

    features: list[float] = Field(..., min_length=30, max_length=30)
    source: str = Field(default="Single Scan")
    actual_label: Optional[str] = Field(default=None)


class StreamRequest(BaseModel):
    mode: Literal["mixed", "fraud", "legit"] = "mixed"
    count: int = Field(default=1, ge=1, le=20)


class BatchCsvRequest(BaseModel):
    csv_text: str = Field(..., min_length=10)
    max_rows: int = Field(default=100, ge=1, le=200)


class AlertResolutionRequest(BaseModel):
    analyst_status: Literal["Pending", "Confirmed Fraud", "False Positive"]
    analyst_notes: str = Field(default="", max_length=500)


class SettingsUpdateRequest(BaseModel):
    review_threshold: int = Field(..., ge=10, le=90)
    block_threshold: int = Field(..., ge=20, le=99)
    auto_block_high_risk: bool
    notifications: bool = True
    real_time_monitoring: bool = True


# =========================================================
# HEALTH & SYSTEM STATUS
# =========================================================

@app.get("/")
def root(db: Session = Depends(get_db)):
    s = get_or_create_settings(db)
    return {
        "service": "NEXRA Risk Analytics API",
        "version": "2.0.0",
        "ml_ready": fraud_model is not None and scaler is not None,
        "cached_samples": len(cached_samples),
        "review_threshold": s.review_threshold,
        "block_threshold": s.block_threshold,
        "auto_block_high_risk": s.auto_block_high_risk,
    }


@app.get("/api/health")
def health():
    return {
        "status": "healthy",
        "ml_model": fraud_model is not None,
        "scaler": scaler is not None,
        "metrics_loaded": bool(cached_metrics),
        "samples_loaded": len(cached_samples),
    }


@app.get("/api/ml/status")
def ml_status():
    ready = fraud_model is not None and scaler is not None
    return {
        "model_loaded": fraud_model is not None,
        "scaler_loaded": scaler is not None,
        "model_file": MODEL_PATH.name,
        "scaler_file": SCALER_PATH.name,
        "metrics_cached": bool(cached_metrics),
        "test_samples_available": len(cached_samples),
        "status": "ready" if ready else "not_ready",
    }


# =========================================================
# DASHBOARD (100% REAL DATABASE + CACHED MODEL METRICS)
# =========================================================

@app.get("/api/dashboard")
def get_dashboard(db: Session = Depends(get_db)):
    txns = db.query(Transaction).order_by(Transaction.id.desc()).all()
    settings = get_or_create_settings(db)

    total = len(txns)
    approved = sum(1 for t in txns if t.status == "Approved")
    review = sum(1 for t in txns if t.status == "Review")
    blocked = sum(1 for t in txns if t.status == "Blocked")
    pending_alerts = sum(1 for t in txns if t.analyst_status == "Pending")
    confirmed_fraud = sum(1 for t in txns if t.analyst_status == "Confirmed Fraud")
    false_positives = sum(1 for t in txns if t.analyst_status == "False Positive")

    avg_risk = round(sum(float(t.risk_score) for t in txns) / total, 2) if total else 0.0
    flagged_count = review + blocked
    flagged_rate = round((flagged_count / total) * 100, 2) if total else 0.0

    amount_protected = round(
        sum(float(t.amount) for t in txns if t.status == "Blocked" or t.analyst_status == "Confirmed Fraud"),
        2,
    )
    total_volume = round(sum(float(t.amount) for t in txns), 2)

    risk_distribution = {
        "low": sum(1 for t in txns if t.risk_level == "Low"),
        "medium": sum(1 for t in txns if t.risk_level == "Medium"),
        "high": sum(1 for t in txns if t.risk_level == "High"),
        "critical": sum(1 for t in txns if t.risk_level == "Critical"),
    }

    recent_series = [
        {
            "id": t.transaction_id,
            "risk_score": round(float(t.risk_score), 1),
            "amount": round(float(t.amount), 2),
            "status": t.status,
            "created_at": t.created_at.isoformat() if t.created_at else None,
        }
        for t in reversed(txns[:25])
    ]

    model_metrics = cached_metrics.get("metrics", {})

    return {
        "total_transactions": total,
        "approved_transactions": approved,
        "review_transactions": review,
        "blocked_transactions": blocked,
        "flagged_transactions": flagged_count,
        "flagged_rate": flagged_rate,
        "pending_alerts": pending_alerts,
        "confirmed_fraud": confirmed_fraud,
        "false_positives": false_positives,
        "average_risk_score": avg_risk,
        "amount_protected": amount_protected,
        "total_volume": total_volume,
        "risk_distribution": risk_distribution,
        "recent_series": recent_series,
        "recent_transactions": [serialize_transaction(t) for t in txns[:8]],
        "model_roc_auc": round(float(model_metrics.get("roc_auc", 0.0)) * 100, 2),
        "model_recall": round(float(model_metrics.get("recall", 0.0)) * 100, 2),
        "thresholds": {
            "review_threshold": settings.review_threshold,
            "block_threshold": settings.block_threshold,
            "auto_block_high_risk": settings.auto_block_high_risk,
        },
    }


# =========================================================
# HELD-OUT TEST SAMPLES, LIVE STREAM & PREDICTION
# =========================================================

@app.get("/api/samples")
@app.get("/api/test-transactions")
def get_samples(
    label: Optional[Literal["all", "fraud", "legit"]] = Query(default="all"),
    limit: int = Query(default=20, ge=1, le=100),
):
    if not cached_samples:
        raise HTTPException(
            status_code=404,
            detail="test_samples.json not found. Run: python ml/scripts/train_model.py",
        )

    filtered = cached_samples
    if label == "fraud":
        filtered = [s for s in cached_samples if s["actual_class"] == 1]
    elif label == "legit":
        filtered = [s for s in cached_samples if s["actual_class"] == 0]

    return {
        "count": len(filtered[:limit]),
        "total_available": len(filtered),
        "transactions": filtered[:limit],
    }


@app.post("/api/predict")
def predict_single(request: PredictionRequest, db: Session = Depends(get_db)):
    return score_and_store_transaction(
        features=request.features,
        db=db,
        source=request.source,
        actual_label=request.actual_label,
    )


@app.post("/api/stream/next")
def stream_next_transactions(request: StreamRequest, db: Session = Depends(get_db)):
    if not cached_samples:
        raise HTTPException(
            status_code=404,
            detail="Held-out samples unavailable. Run: python ml/scripts/train_model.py",
        )

    if request.mode == "fraud":
        pool = [s for s in cached_samples if s["actual_class"] == 1]
    elif request.mode == "legit":
        pool = [s for s in cached_samples if s["actual_class"] == 0]
    else:
        pool = cached_samples

    if not pool:
        raise HTTPException(status_code=404, detail=f"No samples available for mode '{request.mode}'.")

    scored = []
    idx = stream_cursor[request.mode] % len(pool)
    for _ in range(request.count):
        sample = pool[idx]
        idx = (idx + 1) % len(pool)
        res = score_and_store_transaction(
            features=sample["features"],
            db=db,
            source=f"Live Stream ({sample['sample_id']})",
            actual_label=sample["actual_label"],
        )
        scored.append(res)

    stream_cursor[request.mode] = idx
    return {"count": len(scored), "transactions": scored}


@app.post("/api/predict/batch")
def predict_batch_csv(request: BatchCsvRequest, db: Session = Depends(get_db)):
    if fraud_model is None or scaler is None:
        raise HTTPException(status_code=503, detail="ML model is not loaded.")

    reader = csv.DictReader(io.StringIO(request.csv_text.strip()))
    if not reader.fieldnames:
        raise HTTPException(status_code=400, detail="CSV is empty or missing header row.")

    missing = [col for col in FEATURE_NAMES if col not in reader.fieldnames]
    if missing:
        raise HTTPException(
            status_code=400,
            detail=f"CSV missing required columns: {', '.join(missing[:6])}",
        )

    results = []
    for row_num, row in enumerate(reader):
        if row_num >= request.max_rows:
            break
        try:
            feats = [float(row[col]) for col in FEATURE_NAMES]
        except (ValueError, TypeError):
            continue

        actual_label = None
        if "Class" in row and str(row["Class"]).strip() in ("0", "1"):
            actual_label = "Fraud" if str(row["Class"]).strip() == "1" else "Legitimate"

        scored = score_and_store_transaction(
            features=feats,
            db=db,
            source="CSV Batch",
            actual_label=actual_label,
        )
        results.append(scored)

    if not results:
        raise HTTPException(status_code=400, detail="No valid numerical rows found in CSV.")

    return {
        "processed": len(results),
        "approved": sum(1 for r in results if r["status"] == "Approved"),
        "review": sum(1 for r in results if r["status"] == "Review"),
        "blocked": sum(1 for r in results if r["status"] == "Blocked"),
        "transactions": results,
    }


# =========================================================
# TRANSACTIONS & ALERT INVESTIGATION WORKFLOW
# =========================================================

@app.get("/api/transactions")
def list_transactions(
    status: Optional[str] = Query(default=None),
    limit: int = Query(default=50, ge=1, le=200),
    db: Session = Depends(get_db),
):
    query = db.query(Transaction)
    if status and status in ("Approved", "Review", "Blocked"):
        query = query.filter(Transaction.status == status)

    rows = query.order_by(Transaction.id.desc()).limit(limit).all()
    return [serialize_transaction(t) for t in rows]


@app.delete("/api/transactions")
def clear_transactions(db: Session = Depends(get_db)):
    deleted = db.query(Transaction).delete()
    db.commit()
    return {"message": f"Cleared {deleted} transactions from SQLite.", "deleted": deleted}


@app.get("/api/alerts")
def list_alerts(
    analyst_status: Optional[str] = Query(default=None),
    db: Session = Depends(get_db),
):
    query = db.query(Transaction).filter(
        (Transaction.status.in_(["Review", "Blocked"]))
        | (Transaction.analyst_status.in_(["Pending", "Confirmed Fraud", "False Positive"]))
    )

    if analyst_status and analyst_status in ("Pending", "Confirmed Fraud", "False Positive"):
        query = query.filter(Transaction.analyst_status == analyst_status)

    rows = query.order_by(Transaction.id.desc()).limit(100).all()
    alerts = []
    for txn in rows:
        item = serialize_transaction(txn)
        item["alert_id"] = f"ALT-{txn.id:05d}"
        item["severity"] = txn.risk_level
        item["headline"] = (
            "Auto-Blocked Critical Fraud Signal"
            if txn.status == "Blocked"
            else "Suspicious Transaction Pending Review"
        )
        alerts.append(item)
    return alerts


@app.patch("/api/alerts/{transaction_id}")
def resolve_alert(
    transaction_id: str,
    payload: AlertResolutionRequest,
    db: Session = Depends(get_db),
):
    txn = db.query(Transaction).filter(Transaction.transaction_id == transaction_id).first()
    if not txn:
        raise HTTPException(status_code=404, detail=f"Transaction {transaction_id} not found.")

    txn.analyst_status = payload.analyst_status
    txn.analyst_notes = payload.analyst_notes.strip()

    if payload.analyst_status == "Confirmed Fraud":
        txn.status = "Blocked"
    elif payload.analyst_status == "False Positive":
        txn.status = "Approved"

    db.commit()
    db.refresh(txn)
    return {"message": f"Alert {transaction_id} updated.", "transaction": serialize_transaction(txn)}


# =========================================================
# MODELS & INSTANT CACHED EVALUATION
# =========================================================

@app.get("/api/evaluate")
@app.get("/api/models")
def get_model_intelligence(db: Session = Depends(get_db)):
    if not cached_metrics:
        raise HTTPException(
            status_code=404,
            detail="model_metrics.json not found. Run: python ml/scripts/train_model.py",
        )

    today_start = datetime.combine(date.today(), datetime.min.time())
    predictions_today = (
        db.query(Transaction).filter(Transaction.created_at >= today_start).count()
    )
    total_predictions = db.query(Transaction).count()

    return {
        **cached_metrics,
        "live_usage": {
            "predictions_today": predictions_today,
            "total_predictions_logged": total_predictions,
        },
    }


# =========================================================
# DYNAMIC REPORTS & CSV EXPORT
# =========================================================

@app.get("/api/reports/summary")
def get_report_summary(db: Session = Depends(get_db)):
    txns = db.query(Transaction).order_by(Transaction.id.desc()).all()
    total = len(txns)

    labeled = [t for t in txns if t.actual_label in ("Fraud", "Legitimate")]
    correct_flags = sum(
        1
        for t in labeled
        if (t.actual_label == "Fraud" and t.status in ("Review", "Blocked"))
        or (t.actual_label == "Legitimate" and t.status == "Approved")
    )

    return {
        "generated_at": datetime.now().isoformat(),
        "total_transactions": total,
        "approved": sum(1 for t in txns if t.status == "Approved"),
        "review": sum(1 for t in txns if t.status == "Review"),
        "blocked": sum(1 for t in txns if t.status == "Blocked"),
        "confirmed_fraud": sum(1 for t in txns if t.analyst_status == "Confirmed Fraud"),
        "false_positives": sum(1 for t in txns if t.analyst_status == "False Positive"),
        "pending_review": sum(1 for t in txns if t.analyst_status == "Pending"),
        "total_amount_scored": round(sum(float(t.amount) for t in txns), 2),
        "amount_blocked_or_confirmed": round(
            sum(float(t.amount) for t in txns if t.status == "Blocked" or t.analyst_status == "Confirmed Fraud"),
            2,
        ),
        "labeled_test_accuracy": round((correct_flags / len(labeled)) * 100, 2) if labeled else None,
        "labeled_samples_count": len(labeled),
    }


@app.get("/api/reports/export.csv")
def export_csv_report(db: Session = Depends(get_db)):
    txns = db.query(Transaction).order_by(Transaction.id.desc()).all()

    output = io.StringIO()
    writer = csv.writer(output)
    writer.writerow([
        "Transaction ID",
        "Timestamp",
        "Source",
        "Amount ($)",
        "Risk Score",
        "Fraud Probability (%)",
        "Risk Level",
        "Decision Status",
        "Analyst Status",
        "Analyst Notes",
        "Actual Test Label",
        "Top Risk Driver",
    ])

    for t in txns:
        try:
            factors = json.loads(t.top_factors_json or "[]")
            top_driver = f"{factors[0]['feature']} ({factors[0]['shap_value']:+.2f})" if factors else ""
        except Exception:
            top_driver = ""

        writer.writerow([
            t.transaction_id,
            t.created_at.strftime("%Y-%m-%d %H:%M:%S") if t.created_at else "",
            t.source,
            round(float(t.amount), 2),
            round(float(t.risk_score), 2),
            round(float(t.fraud_probability) * 100, 2),
            t.risk_level,
            t.status,
            t.analyst_status,
            t.analyst_notes or "",
            t.actual_label or "Unknown",
            top_driver,
        ])

    output.seek(0)
    filename = f"nexra_fraud_audit_{datetime.now().strftime('%Y%m%d_%H%M')}.csv"
    return StreamingResponse(
        iter([output.getvalue()]),
        media_type="text/csv",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


# =========================================================
# PERSISTENT RISK SETTINGS
# =========================================================

@app.get("/api/settings")
def get_settings(db: Session = Depends(get_db)):
    s = get_or_create_settings(db)
    return {
        "review_threshold": s.review_threshold,
        "block_threshold": s.block_threshold,
        "auto_block_high_risk": s.auto_block_high_risk,
        "notifications": s.notifications,
        "real_time_monitoring": s.real_time_monitoring,
        "updated_at": s.updated_at.isoformat() if s.updated_at else None,
    }


@app.put("/api/settings")
def update_settings(payload: SettingsUpdateRequest, db: Session = Depends(get_db)):
    if payload.review_threshold >= payload.block_threshold:
        raise HTTPException(
            status_code=400,
            detail="Review threshold must be lower than Block threshold.",
        )

    s = get_or_create_settings(db)
    s.review_threshold = payload.review_threshold
    s.block_threshold = payload.block_threshold
    s.auto_block_high_risk = payload.auto_block_high_risk
    s.notifications = payload.notifications
    s.real_time_monitoring = payload.real_time_monitoring
    db.commit()
    db.refresh(s)

    return {
        "message": "Risk rules saved to database.",
        "settings": {
            "review_threshold": s.review_threshold,
            "block_threshold": s.block_threshold,
            "auto_block_high_risk": s.auto_block_high_risk,
            "notifications": s.notifications,
            "real_time_monitoring": s.real_time_monitoring,
            "updated_at": s.updated_at.isoformat() if s.updated_at else None,
        },
    }