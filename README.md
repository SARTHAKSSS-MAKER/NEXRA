# NEXRA — Explainable Financial Fraud Risk Detection

A full-stack machine learning application that evaluates financial transactions for fraud risk in real time and via **CSV batch uploads**, combining **Scikit-learn** modeling, **SHAP** explainability, a **FastAPI** backend, **Neon PostgreSQL**, and a **React** dashboard.

---

## Key Features
- **Fraud Risk Scoring Engine:** Classifies suspicious financial transactions using a **Logistic Regression** pipeline balanced with **SMOTE** to handle class imbalance.
- **Model Explainability (SHAP):** Surfaces feature-level risk contributions so analysts can see *why* a transaction was flagged instead of getting a black-box score.
- **CSV Batch Uploads:** Supports bulk transaction screening alongside single-transaction evaluation.
- **Persistent Storage:** Logs predictions, risk scores, and audit records in **Neon PostgreSQL**.
- **Interactive Dashboard:** React frontend for uploading datasets, inspecting flagged transactions, and viewing risk breakdowns.

---

## Tech Stack
- **Machine Learning & Explainability:** Python, Scikit-learn (Logistic Regression, SMOTE), SHAP, Pandas
- **Backend & Database:** FastAPI, Uvicorn, Neon PostgreSQL
- **Frontend:** React, JavaScript, CSS

---

## Local Setup

### 1. Clone the repository
```bash
git clone [https://github.com/SARTHAKSSS-MAKER/](https://github.com/SARTHAKSSS-MAKER/)<your-nexra-repo-name>.git
cd <your-nexra-repo-name>
```

### 2. Run the Backend (FastAPI)
```bash
python -m venv venv
venv\Scripts\activate
pip install -r requirements.txt
uvicorn main:app --reload
```

### 3. Run the Frontend (React)
```bash
npm install
npm run dev
```
