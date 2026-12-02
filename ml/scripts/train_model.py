import json
from datetime import datetime, timezone
from pathlib import Path

import joblib
import numpy as np
import pandas as pd
from imblearn.over_sampling import SMOTE
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import (
    accuracy_score,
    average_precision_score,
    classification_report,
    confusion_matrix,
    f1_score,
    precision_score,
    recall_score,
    roc_auc_score,
)
from sklearn.model_selection import train_test_split
from sklearn.preprocessing import StandardScaler


# =========================================================
# PROJECT PATHS
# =========================================================

BASE_DIR = Path(__file__).resolve().parents[2]
DATASET_PATH = BASE_DIR / "ml" / "datasets" / "creditcard.csv"
MODEL_DIR = BASE_DIR / "ml" / "models"
MODEL_DIR.mkdir(parents=True, exist_ok=True)

MODEL_PATH = MODEL_DIR / "fraud_detection_model.pkl"
SCALER_PATH = MODEL_DIR / "scaler.pkl"
TEST_DATA_PATH = MODEL_DIR / "test_data.pkl"
METRICS_PATH = MODEL_DIR / "model_metrics.json"
SAMPLES_PATH = MODEL_DIR / "test_samples.json"


def main():
    print("\n" + "=" * 60)
    print("          NEXRA FRAUD DETECTION — MODEL TRAINING")
    print("=" * 60)

    if not DATASET_PATH.exists():
        raise FileNotFoundError(f"Dataset not found at: {DATASET_PATH}")

    # 1. Load & deduplicate dataset
    df = pd.read_csv(DATASET_PATH)
    original_rows = len(df)
    duplicates = int(df.duplicated().sum())
    df = df.drop_duplicates().reset_index(drop=True)
    print(f"Loaded {original_rows:,} rows | Removed {duplicates:,} duplicates | Clean rows: {len(df):,}")

    if "Class" not in df.columns:
        raise ValueError("Dataset must contain a 'Class' column.")

    X = df.drop("Class", axis=1)
    y = df["Class"].astype(int)
    feature_names = list(X.columns)

    if X.shape[1] != 30:
        raise ValueError(f"Expected 30 features (Time + V1-V28 + Amount), got {X.shape[1]}.")

    # 2. Stratified 80/20 split BEFORE scaling or resampling (prevents data leakage)
    X_train, X_test, y_train, y_test = train_test_split(
        X,
        y,
        test_size=0.20,
        random_state=42,
        stratify=y,
    )

    joblib.dump({"X_test": X_test, "y_test": y_test}, TEST_DATA_PATH)
    print(f"Split -> Train: {len(X_train):,} | Held-out Test: {len(X_test):,}")

    # 3. Fit StandardScaler strictly on X_train
    scaler = StandardScaler()
    X_train_scaled = scaler.fit_transform(X_train)
    X_test_scaled = scaler.transform(X_test)

    # Save baseline mean of scaled training data for exact linear SHAP attributions
    background_mean = np.mean(X_train_scaled, axis=0)

    # 4. Handle class imbalance strictly on training split via SMOTE
    smote = SMOTE(random_state=42)
    X_train_resampled, y_train_resampled = smote.fit_resample(X_train_scaled, y_train)
    print(f"SMOTE -> Resampled train size: {len(X_train_resampled):,} (50/50 balanced)")

    # 5. Train Logistic Regression
    model = LogisticRegression(max_iter=1000, random_state=42)
    model.fit(X_train_resampled, y_train_resampled)
    print("Logistic Regression training complete.")

    # 6. Evaluate on untouched held-out test set
    y_pred = model.predict(X_test_scaled)
    y_proba = model.predict_proba(X_test_scaled)[:, 1]

    accuracy = float(accuracy_score(y_test, y_pred))
    precision = float(precision_score(y_test, y_pred, zero_division=0))
    recall = float(recall_score(y_test, y_pred, zero_division=0))
    f1 = float(f1_score(y_test, y_pred, zero_division=0))
    roc_auc = float(roc_auc_score(y_test, y_proba))
    pr_auc = float(average_precision_score(y_test, y_proba))

    tn, fp, fn, tp = confusion_matrix(y_test, y_pred).ravel()

    print("\n" + classification_report(y_test, y_pred, target_names=["Legitimate", "Fraud"], digits=4))
    print(f"ROC-AUC: {roc_auc:.4f} | PR-AUC (Avg Precision): {pr_auc:.4f}")
    print(f"Confusion Matrix: TN={tn}, FP={fp}, FN={fn}, TP={tp}")

    # 7. Real threshold sensitivity table (evaluated on held-out test set)
    threshold_analysis = []
    for t in [20, 30, 40, 50, 60, 70, 80, 90, 95]:
        preds_t = (y_proba >= (t / 100.0)).astype(int)
        threshold_analysis.append({
            "threshold": t,
            "precision": round(float(precision_score(y_test, preds_t, zero_division=0)) * 100, 2),
            "recall": round(float(recall_score(y_test, preds_t, zero_division=0)) * 100, 2),
            "f1": round(float(f1_score(y_test, preds_t, zero_division=0)) * 100, 2),
            "flagged_count": int(preds_t.sum()),
        })

    # 8. Global feature importance from learned Logistic Regression coefficients
    coefs = model.coef_[0]
    feature_importance = sorted(
        [
            {
                "feature": name,
                "coefficient": round(float(weight), 4),
                "abs_weight": round(float(abs(weight)), 4),
                "direction": "increases_risk" if weight >= 0 else "decreases_risk",
            }
            for name, weight in zip(feature_names, coefs)
        ],
        key=lambda item: item["abs_weight"],
        reverse=True,
    )

    # 9. Save model, scaler, and lightweight cached metrics JSON
    joblib.dump(model, MODEL_PATH)
    joblib.dump(scaler, SCALER_PATH)

    metrics_payload = {
        "model_name": "Logistic Regression (SMOTE + StandardScaler)",
        "model_version": "v1.0",
        "trained_at": datetime.now(timezone.utc).isoformat(),
        "dataset": {
            "source": "Kaggle Credit Card Fraud Detection (creditcard.csv)",
            "total_clean_samples": int(len(df)),
            "duplicates_removed": duplicates,
            "train_samples": int(len(X_train)),
            "smote_resampled_samples": int(len(X_train_resampled)),
            "test_samples": int(len(X_test)),
            "test_fraud_cases": int((y_test == 1).sum()),
            "test_legitimate_cases": int((y_test == 0).sum()),
            "fraud_rate_percent": round(float((y == 1).mean() * 100), 4),
            "feature_count": len(feature_names),
        },
        "metrics": {
            "accuracy": round(accuracy, 6),
            "precision": round(precision, 6),
            "recall": round(recall, 6),
            "f1_score": round(f1, 6),
            "roc_auc": round(roc_auc, 6),
            "pr_auc": round(pr_auc, 6),
        },
        "confusion_matrix": {
            "true_negative": int(tn),
            "false_positive": int(fp),
            "false_negative": int(fn),
            "true_positive": int(tp),
            "matrix": [[int(tn), int(fp)], [int(fn), int(tp)]],
        },
        "threshold_analysis": threshold_analysis,
        "feature_names": feature_names,
        "feature_importance": feature_importance,
        "background_mean": [float(v) for v in background_mean],
        "intercept": float(model.intercept_[0]),
    }

    with open(METRICS_PATH, "w", encoding="utf-8") as f:
        json.dump(metrics_payload, f, indent=2)

    # 10. Export 100 real unseen held-out test transactions (70 legit + 30 fraud)
    test_df = X_test.copy()
    test_df["Class"] = y_test.values

    legit_sample = test_df[test_df["Class"] == 0].sample(n=70, random_state=42)
    fraud_sample = test_df[test_df["Class"] == 1].sample(
        n=min(30, int((test_df["Class"] == 1).sum())),
        random_state=42,
    )

    combined = pd.concat([legit_sample, fraud_sample]).sample(frac=1.0, random_state=42).reset_index(drop=True)

    samples_list = []
    for idx, row in combined.iterrows():
        samples_list.append({
            "sample_id": f"HOLD-{idx + 1:03d}",
            "actual_class": int(row["Class"]),
            "actual_label": "Fraud" if int(row["Class"]) == 1 else "Legitimate",
            "amount": round(float(row["Amount"]), 2),
            "time_sec": round(float(row["Time"]), 1),
            "features": [round(float(row[col]), 6) for col in feature_names],
        })

    with open(SAMPLES_PATH, "w", encoding="utf-8") as f:
        json.dump(
            {
                "source": "Held-out X_test split (unseen during training)",
                "count": len(samples_list),
                "fraud_count": int(sum(1 for s in samples_list if s["actual_class"] == 1)),
                "legitimate_count": int(sum(1 for s in samples_list if s["actual_class"] == 0)),
                "feature_names": feature_names,
                "samples": samples_list,
            },
            f,
        )

    print("\nSaved artifacts:")
    for path in [MODEL_PATH, SCALER_PATH, METRICS_PATH, SAMPLES_PATH]:
        size_kb = path.stat().st_size / 1024
        print(f"  ✓ {path.name} ({size_kb:.1f} KB)")
    print("=" * 60)


if __name__ == "__main__":
    main()