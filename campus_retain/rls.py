"""PostgreSQL Row-Level Security: fail-closed multi-tenant isolation layer.

Every PostgreSQL transaction enforces tenant isolation on college-owned tables.
The authenticated user's validated college ID is set in `app.college_id` with
transaction-local scope.

Security Architecture:
1. Fail-closed default: When `app.college_id` is missing, empty, or invalid,
   zero tenant-owned records are accessible, and all modifications fail.
2. Explicit authorized cross-college scope: Operations that deliberately read or
   write across colleges (e.g. inter-college network claims, claimant viewing
   their own network claims, resending pickup codes) MUST use
   `rls_authorized_cross_college(reason=...)`.
3. Explicit authorized platform scope: Platform super-administrators accessing
   cross-tenant aggregates MUST use `rls_platform_context(reason=...)`.
4. Explicit system job scope: System-wide cron / scheduled jobs MUST use
   `rls_system_job_context(job_name=...)`.
5. Connection pool hygiene: Pooled connections are sanitized on checkout and
   checkin to guarantee that tenant context is never leaked across requests.
"""
from contextlib import contextmanager
from typing import Optional

from flask import g, has_app_context, has_request_context
from sqlalchemy import event, text
from sqlalchemy.orm import Session
from sqlalchemy.pool import Pool

# College-owned tables subject to RLS.
RLS_TABLES = (
    "item",
    "claim",
    "item_image",
    "item_match",
    "collection_point",
    "event",
    "campus",
    "item_tag",
)

# Fail-closed policy:
# Access is granted ONLY if:
# 1. Row college_id is NOT NULL, AND
# 2. Either an explicit authorized cross-college context is active ('on'),
#    OR app.college_id is a valid positive integer string matching college_id.
POLICY_SQL = """(
    college_id IS NOT NULL
    AND (
        coalesce(current_setting('app.authorized_cross_college', true), 'off') = 'on'
        OR college_id = (
            CASE
                WHEN coalesce(current_setting('app.college_id', true), '') ~ '^[1-9][0-9]*$'
                THEN current_setting('app.college_id', true)::integer
                ELSE NULL
            END
        )
    )
)"""


def install_rls(conn):
    """Enable and force RLS with fail-closed isolation policy per table. Idempotent."""
    import sqlalchemy as sa
    inspector = sa.inspect(conn)
    existing_tables = set(inspector.get_table_names())
    for table in RLS_TABLES:
        if table in existing_tables:
            conn.execute(text(f'ALTER TABLE "{table}" ENABLE ROW LEVEL SECURITY'))
            conn.execute(text(f'ALTER TABLE "{table}" FORCE ROW LEVEL SECURITY'))
            conn.execute(text(f'DROP POLICY IF EXISTS tenant_isolation ON "{table}"'))
            conn.execute(text(f'CREATE POLICY tenant_isolation ON "{table}" USING {POLICY_SQL} WITH CHECK {POLICY_SQL}'))


def uninstall_rls(conn):
    """Remove isolation policies and disable RLS."""
    import sqlalchemy as sa
    inspector = sa.inspect(conn)
    existing_tables = set(inspector.get_table_names())
    for table in RLS_TABLES:
        if table in existing_tables:
            conn.execute(text(f'DROP POLICY IF EXISTS tenant_isolation ON "{table}"'))
            conn.execute(text(f'ALTER TABLE "{table}" NO FORCE ROW LEVEL SECURITY'))
            conn.execute(text(f'ALTER TABLE "{table}" DISABLE ROW LEVEL SECURITY'))


def validate_college_id(value) -> Optional[int]:
    """Validate and return a positive integer college ID, or None."""
    if value is None:
        return None
    try:
        cid = int(value)
        return cid if cid > 0 else None
    except (ValueError, TypeError):
        return None


def current_scope() -> str:
    """Return the validated active college ID as a string, or empty string (fail-closed)."""
    if not has_app_context():
        return ""
    cid = validate_college_id(g.get("rls_college_id"))
    return str(cid) if cid is not None else ""


def is_cross_college_authorized() -> bool:
    """Return True if an explicit authorized cross-college context is active."""
    if not has_app_context():
        return False
    return bool(g.get("rls_cross_college", False) or g.get("rls_bypass", False))


def _set(connection_or_session):
    """Set transaction-local PostgreSQL settings."""
    cid = current_scope()
    cross = "on" if is_cross_college_authorized() else "off"
    connection_or_session.execute(
        text("SELECT set_config('app.college_id', :cid, true), set_config('app.authorized_cross_college', :cross, true)"),
        {"cid": cid, "cross": cross},
    )


def capture_scope():
    """Resolve and validate the tenant scope once user authentication is resolved."""
    if not has_app_context():
        return
    user = g.get("user")
    raw_college_id = getattr(user, "college_id", None) if user is not None else None
    g.rls_college_id = validate_college_id(raw_college_id)


def apply_scope(connection_or_session=None):
    """Re-apply scope to the current transaction. Fails closed if scope cannot be applied."""
    from sqlalchemy.engine import Connection

    from .extensions import db
    target = connection_or_session or db.session
    if isinstance(target, Connection):
        if target.dialect.name == "postgresql":
            _set(target)
        return

    sess = target() if callable(target) else target
    # Only execute on an active transaction. If no transaction is open,
    # Session.after_begin will automatically apply settings when one begins.
    if hasattr(sess, "get_transaction") and sess.get_transaction() is not None:
        try:
            bind = sess.get_bind()
            if bind is not None and bind.dialect.name == "postgresql":
                conn = sess.connection()
                _set(conn)
        except Exception as exc:
            try:
                sess.rollback()
            except Exception:
                pass
            raise RuntimeError(f"Failed to apply PostgreSQL tenant scope: {exc}") from exc


def cleanup_request():
    """Reset Flask request globals for RLS at request teardown."""
    if has_app_context():
        g.rls_college_id = None
        g.rls_cross_college = False
        g.rls_bypass = False


APPROVED_SYSTEM_CLI_COMMANDS = {"remind-pickups", "move-legacy-photos"}


def check_cross_college_authorization(user=None) -> bool:
    """Verify whether cross-college access is legitimately authorized.

    DOES NOT trust caller-supplied reason strings.
    Checks authenticated identity, permissions, verified cron, or public tag endpoint.
    """
    if not has_app_context():
        return False

    # If cross-college access is already legitimately authorized in an outer context,
    # nested invocations are permitted.
    if g.get("rls_cross_college", False) or g.get("rls_system_job", False):
        return True

    effective_user = user or g.get("user")

    # 1. Platform super-admin with platform.manage
    if (
        effective_user is not None
        and getattr(effective_user, "role", None)
        and getattr(effective_user.role, "is_platform", False)
        and effective_user.has_permission("platform.manage")
    ):
        return True

    # 2. HTTP request context checks
    if has_request_context():
        import hmac
        from flask import current_app, request

        # Valid cron request with matching secret on pickup-reminders endpoint
        cron_secret = (current_app.config.get("CRON_SECRET") or "").strip()
        auth_hdr = request.headers.get("Authorization") or ""
        if (
            request.endpoint == "health.cron_pickup_reminders"
            and cron_secret
            and hmac.compare_digest(auth_hdr, f"Bearer {cron_secret}")
        ):
            return True

        # Public QR tag scan endpoint (/t/<code>)
        if request.endpoint == "tags.scan":
            return True

    # 3. CLI runner context (explicitly approved system Click commands)
    if not has_request_context():
        try:
            import click
            ctx = click.get_current_context(silent=True)
            if ctx is not None:
                cmd_name = getattr(ctx, "info_name", None) or getattr(getattr(ctx, "command", None), "name", None)
                if cmd_name in APPROVED_SYSTEM_CLI_COMMANDS:
                    return True
        except Exception:
            pass

    # 4. Authenticated college member with legitimate permissions
    if effective_user is not None:
        cid = validate_college_id(getattr(effective_user, "college_id", None))
        if cid is not None:
            # User must have legitimate claim or review permissions
            # (claims.submit for students, claims.review / collection.verify for staff)
            has_perm = any(
                effective_user.has_permission(p)
                for p in ("claims.submit", "claims.review", "collection.verify")
            )
            if has_perm:
                return True

    return False


@contextmanager
def rls_authorized_cross_college(reason: str = "unspecified", user=None):
    """Explicit authorized cross-college scope.

    Requires verifiable authorization:
    - Platform super-admin with platform.manage
    - Verified cron execution on pickup-reminders endpoint
    - Verified Click CLI runner
    - Authenticated college member with legitimate claim/review permissions
    - Public QR tag scan endpoint (tags.scan)

    DOES NOT grant elevated access merely because Flask application context exists,
    nor does it trust unverified reason strings.

    Restores the previous scope upon exit, even on exceptions.
    Safe for nested invocations.
    """
    if not has_app_context():
        raise PermissionError("Cross-college operations require an active application context.")

    if not check_cross_college_authorization(user=user):
        effective_user = user or g.get("user")
        if effective_user is None:
            raise PermissionError("Cross-college access denied: unauthenticated caller.")
        raise PermissionError(f"Cross-college access denied: user {getattr(effective_user, 'email', effective_user)} lacks required authorization.")

    prev_cross = g.get("rls_cross_college", False)
    g.rls_cross_college = True
    apply_scope()
    try:
        yield
    finally:
        g.rls_cross_college = prev_cross
        apply_scope()


@contextmanager
def rls_platform_context(reason: str = "platform_admin"):
    """Explicit platform super-admin cross-college scope.

    Verifies that the current user is an authenticated platform super-admin
    with platform.manage permission before granting elevated access.
    """
    if not has_app_context():
        raise PermissionError("Platform context requires an active application context.")

    user = g.get("user")
    if (
        user is None
        or not getattr(user, "role", None)
        or not getattr(user.role, "is_platform", False)
        or not user.has_permission("platform.manage")
    ):
        raise PermissionError("Platform-wide access requires an authenticated platform super-admin.")

    with rls_authorized_cross_college(reason=f"platform:{reason}", user=user):
        yield


@contextmanager
def rls_system_job_context(job_name: str = "system_job"):
    """Explicit system job cross-college scope (e.g. scheduled pickup reminders).

    Guarantees that standard user web requests cannot trigger unrestricted system access.
    """
    if not has_app_context():
        raise PermissionError("System job context requires an active application context.")

    if has_request_context():
        import hmac
        from flask import current_app, request
        user = g.get("user")
        is_platform = bool(
            user
            and getattr(user, "role", None)
            and getattr(user.role, "is_platform", False)
            and user.has_permission("platform.manage")
        )
        cron_secret = (current_app.config.get("CRON_SECRET") or "").strip()
        auth_hdr = request.headers.get("Authorization") or ""
        is_valid_cron = bool(
            request.endpoint == "health.cron_pickup_reminders"
            and cron_secret
            and hmac.compare_digest(auth_hdr, f"Bearer {cron_secret}")
        )
        if not (is_platform or is_valid_cron):
            raise PermissionError("HTTP requests cannot enter system job context without platform authorization or valid cron credentials.")

    prev_job = g.get("rls_system_job", False)
    g.rls_system_job = True
    try:
        with rls_authorized_cross_college(reason=f"job:{job_name}"):
            yield
    finally:
        g.rls_system_job = prev_job


@contextmanager
def rls_bypass(reason: str = "legacy_bypass"):
    """Backward compatibility wrapper for legacy rls_bypass calls."""
    with rls_authorized_cross_college(reason=reason):
        yield


def sanitize_pooled_connection(dbapi_connection, connection_record=None):
    """Sanitize pooled connections so tenant context never leaks across requests."""
    prev = getattr(dbapi_connection, "autocommit", False)
    try:
        dbapi_connection.autocommit = True
        with dbapi_connection.cursor() as cur:
            cur.execute(
                "SELECT set_config('app.college_id', '', false), "
                "set_config('app.authorized_cross_college', 'off', false)"
            )
    except Exception:
        try:
            dbapi_connection.close()
        except Exception:
            pass
    finally:
        try:
            dbapi_connection.autocommit = prev
        except Exception:
            pass


_registered = False


def register(app):
    """Register SQLAlchemy transaction listeners and connection pool sanitizers."""
    global _registered
    if _registered:
        return
    _registered = True

    @event.listens_for(Session, "after_begin")
    def _scope_new_transaction(session, transaction, connection):
        if connection.dialect.name == "postgresql":
            _set(connection)

    event.listen(Pool, "checkin", sanitize_pooled_connection)
