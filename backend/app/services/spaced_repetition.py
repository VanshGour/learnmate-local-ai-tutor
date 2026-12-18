from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from typing import Optional
from sqlalchemy.orm import Session

from app.models import Topic


@dataclass(frozen=True)
class Sm2Result:
    """Result of one SM-2 spaced repetition update."""

    mastery_score: float
    ease_factor: float
    interval_days: int
    repetitions: int
    next_review_at: datetime


def score_to_sm2_quality(score_out_of_10: float) -> int:
    """Map a 0-10 rubric score into SM-2 quality grade (0-5)."""
    clamped = max(0.0, min(10.0, score_out_of_10))
    if clamped >= 9.0:
        return 5
    if clamped >= 7.5:
        return 4
    if clamped >= 6.0:
        return 3
    if clamped >= 4.0:
        return 2
    if clamped >= 2.0:
        return 1
    return 0


def update_sm2_schedule(
    score_out_of_10: float,
    current_mastery: float,
    ease_factor: float,
    interval_days: int,
    repetitions: int,
    now: Optional[datetime] = None,
) -> Sm2Result:
    """Apply SuperMemo-2 (SM-2) scheduling and mastery EMA update.

    Quality >= 3 advances the repetition interval; quality < 3 resets repetitions
    and schedules review for the next day so knowledge gaps are reinforced early.
    """
    now = now or datetime.now(timezone.utc)
    quality = score_to_sm2_quality(score_out_of_10)

    if quality < 3:
        new_reps = 0
        new_interval = 1
    else:
        if repetitions == 0:
            new_interval = 1
        elif repetitions == 1:
            new_interval = 6
        else:
            new_interval = max(1, round(interval_days * ease_factor))
        new_reps = repetitions + 1

    new_ef = ease_factor + (0.1 - (5 - quality) * (0.08 + (5 - quality) * 0.02))
    new_ef = round(max(1.3, new_ef), 2)

    attempt_pct = max(0.0, min(100.0, score_out_of_10 * 10.0))
    if current_mastery <= 0.0:
        new_mastery = round(attempt_pct, 1)
    else:
        # Exponentially weighted moving average biased slightly toward recent recall
        new_mastery = round(0.55 * current_mastery + 0.45 * attempt_pct, 1)

    next_review = now + timedelta(days=new_interval)
    return Sm2Result(
        mastery_score=new_mastery,
        ease_factor=new_ef,
        interval_days=new_interval,
        repetitions=new_reps,
        next_review_at=next_review,
    )


def recompute_ancestor_mastery(db: Session, topic: Topic) -> None:
    """Propagate leaf mastery scores bottom-up through parent syllabus nodes."""
    current_parent_id = topic.parent_id
    visited: set[int] = set()
    while current_parent_id is not None and current_parent_id not in visited:
        visited.add(current_parent_id)
        parent = db.get(Topic, current_parent_id)
        if not parent:
            break
        children = db.query(Topic).filter(Topic.parent_id == parent.id).all()
        if children:
            avg_mastery = sum(child.mastery_score for child in children) / len(children)
            parent.mastery_score = round(avg_mastery, 1)
        current_parent_id = parent.parent_id


def format_due_label(next_review_at: datetime, now: Optional[datetime] = None) -> tuple[str, str]:
    """Return human-readable due label and urgency tier ('overdue' | 'today' | 'soon' | 'scheduled')."""
    now = now or datetime.now(timezone.utc)
    if next_review_at.tzinfo is None:
        next_review_at = next_review_at.replace(tzinfo=timezone.utc)

    delta_days = (next_review_at.date() - now.date()).days
    if delta_days < 0:
        overdue = abs(delta_days)
        return (f"Overdue ({overdue}d)" if overdue > 1 else "Overdue (1d)", "overdue")
    if delta_days == 0:
        return ("Today", "today")
    if delta_days == 1:
        return ("Tomorrow", "overdue")
    if delta_days <= 4:
        return (f"In {delta_days} days", "soon")
    if delta_days <= 10:
        weeks = max(1, round(delta_days / 7))
        return ("In 1 week" if weeks == 1 else f"In {weeks} weeks", "scheduled")
    return (f"In {delta_days} days", "scheduled")
