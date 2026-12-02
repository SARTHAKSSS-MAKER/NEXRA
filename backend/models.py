from datetime import datetime
from sqlalchemy import Boolean, Column, DateTime, Float, Integer, String, Text

try:
    from database import Base
except ImportError:
    from backend.database import Base


class Transaction(Base):
    __tablename__ = "transactions"

    id = Column(Integer, primary_key=True, index=True)
    transaction_id = Column(String, unique=True, index=True, nullable=False)
    amount = Column(Float, nullable=False)
    time_sec = Column(Float, default=0.0)
    source = Column(String, default="Single Scan", nullable=False)
    actual_label = Column(String, nullable=True)  # "Fraud" / "Legitimate" for test samples, None for live unknown
    fraud_probability = Column(Float, nullable=False)
    risk_score = Column(Float, nullable=False)
    risk_level = Column(String, nullable=False)  # Low, Medium, High, Critical
    status = Column(String, nullable=False)  # Approved, Review, Blocked
    analyst_status = Column(String, default="Auto-Cleared", nullable=False)  # Auto-Cleared, Pending, Confirmed Fraud, False Positive
    analyst_notes = Column(Text, default="", nullable=False)
    top_factors_json = Column(Text, default="[]", nullable=False)
    created_at = Column(DateTime, default=datetime.now, nullable=False)


class RiskSettings(Base):
    __tablename__ = "risk_settings"

    id = Column(Integer, primary_key=True, index=True)
    review_threshold = Column(Integer, default=50, nullable=False)
    block_threshold = Column(Integer, default=80, nullable=False)
    auto_block_high_risk = Column(Boolean, default=True, nullable=False)
    notifications = Column(Boolean, default=True, nullable=False)
    real_time_monitoring = Column(Boolean, default=True, nullable=False)
    updated_at = Column(DateTime, default=datetime.now, onupdate=datetime.now, nullable=False)