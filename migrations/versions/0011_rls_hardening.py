"""Phase 7: PostgreSQL row-level security fail-closed hardening.

Revision ID: 0011_rls_hardening
Revises: 0010_pickup_reminders
Create Date: 2026-11-16
"""
from alembic import op
import sqlalchemy as sa

from campus_retain.rls import RLS_TABLES, install_rls

revision = "0011_rls_hardening"
down_revision = "0010_pickup_reminders"
branch_labels = None
depends_on = None

def upgrade():
    install_rls(op.get_bind())


def downgrade():
    # SECURITY INVARIANT: Downgrading 0011 must NEVER revert to a fail-open policy
    # nor remove or disable FORCE ROW LEVEL SECURITY. Retain the hardened fail-closed
    # tenant isolation policy so that unauthenticated or unscoped connections can never
    # access cross-college tenant data.
    install_rls(op.get_bind())

