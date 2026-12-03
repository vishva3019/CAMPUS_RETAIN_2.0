"""Database-backed maintenance mode settings and user broadcast notifications."""
from datetime import datetime
import time

from flask import current_app

from ..extensions import db
from ..models import PlatformSetting, User, utcnow
from ..rls import rls_platform_context
from .audit import audit
from .messaging import send_bulk_emails

MAINTENANCE_KEY = "maintenance"
_CACHE_TTL_SECONDS = 10.0
_CACHE = {"expires": 0.0, "data": None}

DEFAULT_MAINTENANCE = {
    "enabled": False,
    "title": "Scheduled Server Maintenance",
    "message": "We are applying performance and security updates to keep Campus Retain fast and reliable.",
    "start_at": "",
    "end_at": "",
    "timezone_label": "IST",
    "updated_by": None,
    "updated_at": None,
    "last_notified_at": None,
    "last_notified_count": 0,
}

ALLOWED_TIMEZONES = ("IST", "UTC", "GMT", "EST", "PST")


def invalidate_maintenance_cache():
    """Clear the short-lived in-process maintenance settings cache."""
    _CACHE["expires"] = 0.0
    _CACHE["data"] = None


def _parse_iso_dt(raw):
    text_ = (raw or "").strip()
    if not text_:
        return None
    try:
        return datetime.fromisoformat(text_.replace("Z", "+00:00"))
    except ValueError:
        return None


def format_time_label(raw, tz_label="IST"):
    """Format an ISO/datetime-local string into a human-friendly label."""
    text_ = (raw or "").strip()
    if not text_:
        return ""
    dt = _parse_iso_dt(text_)
    if dt is None:
        return f"{text_} {tz_label}".strip()
    return f"{dt.strftime('%d %b %Y, %I:%M %p')} {tz_label}".strip()


def format_window_label(start_at, end_at, tz_label="IST"):
    start_lbl = format_time_label(start_at, tz_label)
    end_lbl = format_time_label(end_at, tz_label)
    if start_lbl and end_lbl:
        return f"{start_lbl} to {end_lbl}"
    if end_lbl:
        return f"Until {end_lbl}"
    if start_lbl:
        return f"Starting {start_lbl}"
    return ""


def _merge_defaults(raw):
    merged = dict(DEFAULT_MAINTENANCE)
    if isinstance(raw, dict):
        for k in DEFAULT_MAINTENANCE:
            if k in raw and raw[k] is not None:
                merged[k] = raw[k]
    merged["enabled"] = bool(merged["enabled"])
    merged["timezone_label"] = (str(merged.get("timezone_label") or "IST").strip().upper()[:16]) or "IST"
    merged["window_label"] = format_window_label(merged.get("start_at"), merged.get("end_at"), merged["timezone_label"])
    return merged


def get_maintenance_settings(force_refresh=False):
    """Return the current maintenance settings dict, using a short TTL cache."""
    is_test = bool(current_app.config.get("TESTING"))
    now = time.monotonic()
    if not force_refresh and not is_test and _CACHE["data"] is not None and now < _CACHE["expires"]:
        return dict(_CACHE["data"])

    raw = None
    try:
        row = db.session.get(PlatformSetting, MAINTENANCE_KEY)
        raw = row.value if row else None
    except Exception:
        current_app.logger.debug("Could not read platform_setting.%s", MAINTENANCE_KEY, exc_info=True)
        if _CACHE["data"] is not None:
            return dict(_CACHE["data"])

    data = _merge_defaults(raw)
    if not is_test:
        _CACHE["data"] = dict(data)
        _CACHE["expires"] = now + _CACHE_TTL_SECONDS
    return data


def is_maintenance_active(app=None):
    """True when env MAINTENANCE_MODE or the DB-backed maintenance toggle is enabled."""
    target = app or current_app
    if target.config.get("MAINTENANCE_MODE"):
        return True
    return bool(get_maintenance_settings().get("enabled"))


def _validate_window(start_at, end_at):
    start_s = (start_at or "").strip()[:40]
    end_s = (end_at or "").strip()[:40]
    if start_s and end_s:
        s_dt = _parse_iso_dt(start_s)
        e_dt = _parse_iso_dt(end_s)
        if s_dt is not None and e_dt is not None and e_dt <= s_dt:
            raise ValueError("Maintenance end time must be after start time.")
    return start_s, end_s


def build_maintenance_email(settings):
    """Build subject and body for the platform-wide maintenance broadcast email."""
    title = settings.get("title") or DEFAULT_MAINTENANCE["title"]
    tz = settings.get("timezone_label") or "IST"
    start_lbl = format_time_label(settings.get("start_at"), tz) or "Immediately"
    end_lbl = format_time_label(settings.get("end_at"), tz) or "Until maintenance is complete"
    message = settings.get("message") or DEFAULT_MAINTENANCE["message"]

    subject = f"Campus Retain — {title}"
    body = (
        "Hello,\n\n"
        "Campus Retain will undergo scheduled server maintenance during the window below:\n\n"
        f"  From : {start_lbl}\n"
        f"  To   : {end_lbl}\n\n"
        f"Details: {message}\n\n"
        "During this maintenance window, student and public pages may be temporarily unavailable "
        "and will display an interactive status page with a live countdown. All your reported items, "
        "active claims, QR tags, and pickup codes remain completely safe.\n\n"
        "We will automatically restore normal service as soon as the update is complete.\n\n"
        "— Campus Retain Team"
    )
    return subject, body


def notify_all_users_maintenance(settings=None, actor=None):
    """Send a maintenance window notification email to every active user.

    Returns ``(sent_count, total_recipients)``.
    """
    with rls_platform_context(reason="maintenance_email_broadcast"):
        current = dict(settings) if settings is not None else get_maintenance_settings(force_refresh=True)
        rows = (
            db.session.query(User.email)
            .filter(User.is_active.is_(True), User.email.isnot(None))
            .order_by(User.id)
            .all()
        )
        recipients = [r[0] for r in rows if r[0]]
        subject, body = build_maintenance_email(current)
        sent_count, total = send_bulk_emails(recipients, subject, body)

        row = db.session.get(PlatformSetting, MAINTENANCE_KEY)
        stored = _merge_defaults(row.value if row else current)
        stored.pop("window_label", None)
        stored["last_notified_at"] = utcnow().isoformat() + "Z"
        stored["last_notified_count"] = sent_count
        if row is None:
            row = PlatformSetting(key=MAINTENANCE_KEY, value=stored)
            db.session.add(row)
        else:
            row.value = stored
        audit(
            "platform.maintenance_notified",
            actor=actor,
            sent_count=sent_count,
            total_recipients=total,
            start_at=stored.get("start_at"),
            end_at=stored.get("end_at"),
        )
        db.session.commit()
        invalidate_maintenance_cache()
        return sent_count, total


def update_maintenance_settings(
    *,
    enabled,
    title=None,
    message=None,
    start_at="",
    end_at="",
    timezone_label="IST",
    actor=None,
    notify_users=False,
):
    """Persist maintenance configuration and optionally email all active users."""
    clean_title = (title or "").strip()[:120] or DEFAULT_MAINTENANCE["title"]
    clean_message = (message or "").strip()[:1000] or DEFAULT_MAINTENANCE["message"]
    clean_start, clean_end = _validate_window(start_at, end_at)
    clean_tz = (timezone_label or "IST").strip().upper()[:16] or "IST"

    with rls_platform_context(reason="maintenance_update"):
        row = db.session.get(PlatformSetting, MAINTENANCE_KEY)
        prev = _merge_defaults(row.value if row else None)
        payload = {
            "enabled": bool(enabled),
            "title": clean_title,
            "message": clean_message,
            "start_at": clean_start,
            "end_at": clean_end,
            "timezone_label": clean_tz,
            "updated_by": actor.email if actor is not None else None,
            "updated_at": utcnow().isoformat() + "Z",
            "last_notified_at": prev.get("last_notified_at"),
            "last_notified_count": prev.get("last_notified_count", 0),
        }
        if row is None:
            row = PlatformSetting(key=MAINTENANCE_KEY, value=payload)
            db.session.add(row)
        else:
            row.value = payload

        audit(
            "platform.maintenance_updated",
            actor=actor,
            enabled=payload["enabled"],
            start_at=clean_start,
            end_at=clean_end,
            timezone_label=clean_tz,
        )
        db.session.commit()
        invalidate_maintenance_cache()

    sent_count, total = (0, 0)
    if notify_users:
        sent_count, total = notify_all_users_maintenance(actor=actor)

    return get_maintenance_settings(force_refresh=True), sent_count, total
