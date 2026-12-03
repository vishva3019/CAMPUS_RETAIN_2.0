from flask import Blueprint, current_app, jsonify
from sqlalchemy import text

from ..extensions import db, limiter

bp = Blueprint("health", __name__)


@bp.route("/healthz")
@limiter.exempt
def healthz():
    try:
        db.session.execute(text("SELECT 1"))
        return jsonify({"status": "ok", "database": "ok"})
    except Exception:
        current_app.logger.exception("Health check: database unreachable")
        return jsonify({"status": "degraded", "database": "unreachable"}), 503


@bp.route("/maintenance-status")
@limiter.exempt
def maintenance_status():
    """Public polling endpoint used by the interactive maintenance page to auto-resume."""
    from ..models import utcnow
    from ..services.maintenance import get_maintenance_settings, is_maintenance_active

    cfg = get_maintenance_settings()
    resp = jsonify({
        "active": is_maintenance_active(current_app),
        "title": cfg["title"],
        "message": cfg["message"],
        "start_at": cfg["start_at"],
        "end_at": cfg["end_at"],
        "timezone_label": cfg["timezone_label"],
        "window_label": cfg.get("window_label", ""),
        "server_time": utcnow().isoformat() + "Z",
    })
    resp.headers["Cache-Control"] = "no-store"
    return resp


@bp.route("/internal/cron/pickup-reminders", methods=["GET", "POST"])
def cron_pickup_reminders():
    """Daily job (Vercel Cron). Needs "Authorization: Bearer <CRON_SECRET>"; disabled when
    CRON_SECRET isn't set."""
    import hmac

    from flask import abort, current_app, jsonify, request

    from ..services.claims import send_pickup_reminders
    secret = (current_app.config.get("CRON_SECRET") or "").strip()
    given = request.headers.get("Authorization", "")
    if not secret or not hmac.compare_digest(given, f"Bearer {secret}"):
        abort(404)
    return jsonify({"status": "ok", "reminders_sent": send_pickup_reminders()})
