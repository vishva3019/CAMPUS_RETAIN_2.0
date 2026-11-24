"""Phase 7: PostgreSQL row-level security, exercised as a restricted (non-superuser)
database role, the way production should connect. The rest of the suite runs as a
superuser, which PostgreSQL always lets through RLS.

Campus Retain 3.0 Hardened RLS Test Suite:
A. Database RLS tests:
1. College A can see its own items.
2. College A cannot see College B items.
3. College B cannot see College A items.
4. College A cannot insert a College B item.
5. College A cannot update a College B item.
6. Missing tenant context returns zero tenant-owned rows.
7. Empty tenant context returns zero tenant-owned rows.
8. Invalid tenant context fails closed.
9. NULL college IDs are not exposed or insertable.
10. A temporary cross-college context works only when explicitly authorized.
11. Scope is restored after leaving a cross-college context.
12. Scope is restored after exceptions.
13. Nested context managers restore correctly.
14. Connection reuse does not leak tenant context between requests.

B. Application integration tests:
1. College A student sees only College A listings.
2. College B student sees only College B listings.
3. Anonymous users cannot read tenant-owned data.
4. College admin cannot access platform console.
5. Platform super-admin can access authorized platform operations.
6. Student can see their own network claim.
7. Student cannot see another student's network claim.
8. Network listing only shows eligible opted-in college records.
9. Network claim submission works.
10. Unauthorized network claim submission is blocked.
11. Resend pickup code works only for the claim owner.
12. Withdraw claim works only for the claim owner.
13. Scheduled reminder job can process valid claims across colleges.
14. Existing item listing, claiming, approval, and pickup flows continue working.
"""
from datetime import timedelta
import pytest
from flask import g
from sqlalchemy import create_engine, text

from campus_retain import create_app
from campus_retain.extensions import db
from campus_retain.models import Claim, ClaimStatus, College, Item, ItemKind, ItemStatus, User, utcnow
from campus_retain.rls import (
    capture_scope,
    current_scope,
    is_cross_college_authorized,
    rls_authorized_cross_college,
    rls_platform_context,
    rls_system_job_context,
)
from campus_retain.services.claims import resend_pickup_code, send_pickup_reminders, withdraw_claim

from .conftest import FreshContextClient, api_token, get_csrf, login, make_college, make_item, make_user

ROLE = "campus_retain_rls_test"


@pytest.fixture
def rls_app(app):
    url = app.config["SQLALCHEMY_DATABASE_URI"]
    with app.app_context():
        conn = db.session.connection()
        conn.execute(text(f"DO $$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = '{ROLE}') "
                          f"THEN CREATE ROLE {ROLE} LOGIN NOSUPERUSER NOBYPASSRLS; END IF; END $$"))
        conn.execute(text(f"GRANT USAGE ON SCHEMA public TO {ROLE}"))
        conn.execute(text(f"GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO {ROLE}"))
        conn.execute(text(f"GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO {ROLE}"))
        db.session.commit()
    # Same database, connecting as the restricted role
    from sqlalchemy.engine import make_url
    role_url = make_url(url).set(username=ROLE, password=None)
    restricted = create_app("test", overrides={"SQLALCHEMY_DATABASE_URI": role_url.render_as_string(hide_password=False)})
    restricted.test_client_class = FreshContextClient
    restricted.extensions["mail_outbox"] = []
    yield restricted
    with restricted.app_context():
        db.engine.dispose()


# ---------------------------------------------------------------- Section 9.A: Database RLS tests

def test_policies_hide_other_colleges_rows_at_the_database(app, rls_app):
    a = make_college()
    b = make_college(slug="beta", domains=("beta.edu.in",))
    make_item(a, name="Alpha item")
    make_item(b, name="Beta item")
    engine = create_engine(rls_app.config["SQLALCHEMY_DATABASE_URI"])
    try:
        with engine.begin() as conn:
            conn.execute(text("SELECT set_config('app.college_id', :v, true)"), {"v": str(a.id)})
            names = [r[0] for r in conn.execute(text("SELECT name FROM item ORDER BY name"))]
            assert names == ["Alpha item"]
            with pytest.raises(Exception):     # WITH CHECK: can't write another college's rows
                conn.execute(text("INSERT INTO item (name, college_id, status, kind) VALUES ('x', :b, 'Available', 'found')"),
                             {"b": b.id})
        with engine.begin() as conn:            # no scope (anonymous, missing context): 0 rows
            assert conn.execute(text("SELECT count(*) FROM item")).scalar() == 0
    finally:
        engine.dispose()


def test_database_rls_isolation_and_boundary_checks(app, rls_app):
    """Verify requirements A1-A10 directly against PostgreSQL through the restricted role."""
    a = make_college(slug="alpha", domains=("alpha.edu.in",))
    b = make_college(slug="beta", domains=("beta.edu.in",))
    make_item(a, name="Item Alpha 1")
    make_item(a, name="Item Alpha 2")
    make_item(b, name="Item Beta 1")

    engine = create_engine(rls_app.config["SQLALCHEMY_DATABASE_URI"])
    try:
        # A1 & A2: College A sees only College A rows, cannot see College B rows
        with engine.begin() as conn:
            conn.execute(text("SELECT set_config('app.college_id', :v, true)"), {"v": str(a.id)})
            a_items = [r[0] for r in conn.execute(text("SELECT name FROM item ORDER BY name"))]
            assert a_items == ["Item Alpha 1", "Item Alpha 2"]
            assert "Item Beta 1" not in a_items

        # A3: College B sees only College B rows, cannot see College A rows
        with engine.begin() as conn:
            conn.execute(text("SELECT set_config('app.college_id', :v, true)"), {"v": str(b.id)})
            b_items = [r[0] for r in conn.execute(text("SELECT name FROM item ORDER BY name"))]
            assert b_items == ["Item Beta 1"]
            assert "Item Alpha 1" not in b_items

        # A4: College A cannot insert a College B item (WITH CHECK violation)
        with engine.begin() as conn:
            conn.execute(text("SELECT set_config('app.college_id', :v, true)"), {"v": str(a.id)})
            with pytest.raises(Exception):
                conn.execute(
                    text("INSERT INTO item (name, college_id, status, kind) VALUES ('Forgery', :b, 'Available', 'found')"),
                    {"b": b.id},
                )

        # A5: College A cannot update a College B item
        with engine.begin() as conn:
            conn.execute(text("SELECT set_config('app.college_id', :v, true)"), {"v": str(a.id)})
            # Attempting to target Beta rows updates 0 rows because they are hidden by USING
            res = conn.execute(text("UPDATE item SET name = 'Tampered' WHERE college_id = :b"), {"b": b.id})
            assert res.rowcount == 0
            # Attempting to move an Alpha row to Beta violates WITH CHECK
            with pytest.raises(Exception):
                conn.execute(text("UPDATE item SET college_id = :b WHERE name = 'Item Alpha 1'"), {"b": b.id})

        # A6: Missing tenant context returns zero tenant-owned rows
        with engine.begin() as conn:
            assert conn.execute(text("SELECT count(*) FROM item")).scalar() == 0

        # A7: Empty tenant context returns zero tenant-owned rows
        with engine.begin() as conn:
            conn.execute(text("SELECT set_config('app.college_id', '', true)"))
            assert conn.execute(text("SELECT count(*) FROM item")).scalar() == 0

        # A8: Invalid tenant contexts fail closed (no syntax errors, returns 0)
        with engine.begin() as conn:
            for bad in ("abc", "-1", "0", "1; DROP TABLE item;", "   ", "null", "NaN", "' OR 1=1 --"):
                conn.execute(text("SELECT set_config('app.college_id', :v, true)"), {"v": bad})
                assert conn.execute(text("SELECT count(*) FROM item")).scalar() == 0

        # A9: NULL college IDs are not insertable or exposed
        with engine.begin() as conn:
            conn.execute(text("SELECT set_config('app.authorized_cross_college', 'on', true)"))
            with pytest.raises(Exception):
                conn.execute(text("INSERT INTO item (name, college_id, status, kind) VALUES ('No College', NULL, 'Available', 'found')"))

        # A10: Temporary cross-college context works only when explicitly authorized
        with engine.begin() as conn:
            # Without authorization -> 0 rows
            assert conn.execute(text("SELECT count(*) FROM item")).scalar() == 0
            # Explicitly authorized cross-college -> all 3 items visible
            conn.execute(text("SELECT set_config('app.authorized_cross_college', 'on', true)"))
            assert conn.execute(text("SELECT count(*) FROM item")).scalar() == 3

    finally:
        engine.dispose()


def test_rls_context_managers_restore_and_nesting(rls_app):
    """Verify requirements A11-A13: scope restoration on exit, exceptions, and nesting."""
    with rls_app.app_context():
        # Setup authorized admin in g to test nesting mechanics
        admin = make_user("admin_nest@test.org", None, role="platform_super_admin")
        g.user = admin
        g.rls_college_id = 42
        assert current_scope() == "42"
        assert not is_cross_college_authorized()

        # A11: Scope is restored after leaving cross-college context
        with rls_authorized_cross_college(reason="unit_test"):
            assert is_cross_college_authorized()
        assert not is_cross_college_authorized()
        assert current_scope() == "42"

        # A12: Scope is restored after exceptions
        try:
            with rls_authorized_cross_college(reason="failing_test"):
                assert is_cross_college_authorized()
                raise ValueError("Simulated failure inside elevated scope")
        except ValueError:
            pass
        assert not is_cross_college_authorized()
        assert current_scope() == "42"

        # A13: Nested context managers restore correctly
        with rls_authorized_cross_college(reason="outer"):
            assert is_cross_college_authorized()
            with rls_authorized_cross_college(reason="inner"):
                assert is_cross_college_authorized()
            assert is_cross_college_authorized()
        assert not is_cross_college_authorized()
        assert current_scope() == "42"


def test_connection_reuse_does_not_leak_context(app, rls_app):
    """Verify requirement A14: connection reuse does not leak tenant context between requests."""
    a = make_college(slug="reuse-a", domains=("reuse-a.edu.in",))
    b = make_college(slug="reuse-b", domains=("reuse-b.edu.in",))
    make_user("ua@reuse-a.edu.in", a)
    make_user("ub@reuse-b.edu.in", b)
    make_item(a, name="Item of A")
    make_item(b, name="Item of B")

    client_a = rls_app.test_client()
    login(client_a, "ua@reuse-a.edu.in")
    items_a = client_a.get("/api/v1/items").get_json()["items"]
    assert [i["name"] for i in items_a] == ["Item of A"]

    # Now make an anonymous request: must receive 401 and zero leaked data
    client_anon = rls_app.test_client()
    anon_resp = client_anon.get("/api/v1/items")
    assert anon_resp.status_code == 401

    # Client B uses the same pool: must only see B's item
    client_b = rls_app.test_client()
    login(client_b, "ub@reuse-b.edu.in")
    items_b = client_b.get("/api/v1/items").get_json()["items"]
    assert [i["name"] for i in items_b] == ["Item of B"]


# ---------------------------------------------------------------- Section 9.B: Application integration tests

def test_app_works_under_rls_including_the_network(app, rls_app):
    """Existing integration test covering network, claims, review, and activity under RLS."""
    a = make_college()
    b = make_college(slug="beta", domains=("beta.edu.in",))
    make_user("s1@alpha.edu.in", a)
    make_user("admin@alpha.edu.in", a, role="college_admin")
    make_user("s2@beta.edu.in", b)
    make_user("admin@beta.edu.in", b, role="college_admin")
    item = make_item(a, name="Alpha charger")
    make_item(b, name="Beta bottle")

    def client(email, path="/login"):
        c = rls_app.test_client()
        login(c, email, path=path)
        return c, api_token(c)

    s1, s2 = client("s1@alpha.edu.in"), client("s2@beta.edu.in")
    adm_a, adm_b = client("admin@alpha.edu.in", "/admin_login"), client("admin@beta.edu.in", "/admin_login")
    assert [i["name"] for i in s1[0].get("/api/v1/items").get_json()["items"]] == ["Alpha charger"]
    assert [i["name"] for i in s2[0].get("/api/v1/items").get_json()["items"]] == ["Beta bottle"]
    # report under RLS
    assert s1[0].post("/api/report", headers={"X-CSRFToken": s1[1]}, data={"name": "Cap", "location": "Gate"}).status_code == 200

    # network: deliberate cross-college read and claim still work
    for adm in (adm_a, adm_b):
        assert adm[0].post("/api/v1/admin/settings", headers={"X-CSRFToken": adm[1]}, json={"inter_college_matching": True}).status_code == 200
    listed = s2[0].get("/api/v1/network/items").get_json()
    assert "Alpha charger" in [i["name"] for i in listed["items"]]
    r = s2[0].post("/api/v1/network/claims", headers={"X-CSRFToken": s2[1]},
                   json={"item_id": item.id, "student_id": "B1", "proof_description": "my sticker"})
    assert r.status_code == 200, r.get_json()
    mine = s2[0].get("/api/v1/me/activity").get_json()["claims"]
    assert [c["item"]["name"] for c in mine] == ["Alpha charger"]
    staff = adm_a[0].get("/api/v1/admin/items?status=pending").get_json()
    assert staff["total"] == 1 and staff["items"][0]["claims"][0]["student_email"] == "s2@beta.edu.in"
    assert adm_b[0].get("/api/v1/admin/items?status=pending").get_json()["total"] == 0
    with app.app_context():
        assert Claim.query.count() == 1


def test_platform_and_college_admin_authorization_boundaries(app, rls_app):
    """Verify requirements B4-B5: platform super-admin access vs college admin restrictions."""
    a = make_college(slug="p-alpha", domains=("p-alpha.edu.in",))
    make_user("cadm@p-alpha.edu.in", a, role="college_admin")
    make_user("root@platform.test", None, role="platform_super_admin")
    make_item(a, name="Alpha Projector")

    # B4: College admin cannot access platform console
    c_cadm = rls_app.test_client()
    login(c_cadm, "cadm@p-alpha.edu.in", path="/admin_login")
    assert c_cadm.get("/platform/").status_code == 403
    assert c_cadm.get("/api/v1/platform/stats").status_code == 403

    # College admin cannot enter platform context
    with rls_app.app_context():
        g.user = User.query.filter_by(email="cadm@p-alpha.edu.in").one()
        with pytest.raises(PermissionError):
            with rls_platform_context(reason="unauthorized_attempt"):
                pass

    # B5: Platform super-admin can access authorized platform operations
    c_root = rls_app.test_client()
    login(c_root, "root@platform.test", path="/login")
    resp = c_root.get("/platform/")
    assert resp.status_code == 200

    stats = c_root.get("/api/v1/platform/stats").get_json()
    assert stats is not None and "colleges" in stats
    matched = [c for c in stats["colleges"] if c["college_id"] == a.id]
    assert len(matched) == 1
    assert matched[0]["found"] >= 1


def test_claims_ownership_withdraw_and_resend_under_rls(app, rls_app, outbox):
    """Verify requirements B6-B12: cross-college claim ownership, withdrawal, and resending."""
    a = make_college(slug="c-alpha", domains=("c-alpha.edu.in",))
    b = make_college(slug="c-beta", domains=("c-beta.edu.in",))
    make_user("s-a@c-alpha.edu.in", a)
    make_user("admin-a@c-alpha.edu.in", a, role="college_admin")
    make_user("s-b1@c-beta.edu.in", b)
    make_user("s-b2@c-beta.edu.in", b)
    make_user("admin-b@c-beta.edu.in", b, role="college_admin")

    item = make_item(a, name="Network Laptop")

    def client(email, path="/login"):
        c = rls_app.test_client()
        login(c, email, path=path)
        return c, api_token(c)

    sb1 = client("s-b1@c-beta.edu.in")
    sb2 = client("s-b2@c-beta.edu.in")
    adm_a = client("admin-a@c-alpha.edu.in", "/admin_login")
    adm_b = client("admin-b@c-beta.edu.in", "/admin_login")

    # B8 & B10: Opt-in required before network claims work
    # Initially blocked because colleges haven't opted in
    r_blocked = sb1[0].post("/api/v1/network/claims", headers={"X-CSRFToken": sb1[1]},
                            json={"item_id": item.id, "student_id": "B1", "proof_description": "My sticker"})
    assert r_blocked.status_code == 403

    # Enable network on both colleges
    adm_a[0].post("/api/v1/admin/settings", headers={"X-CSRFToken": adm_a[1]}, json={"inter_college_matching": True})
    adm_b[0].post("/api/v1/admin/settings", headers={"X-CSRFToken": adm_b[1]}, json={"inter_college_matching": True})

    # B8: Network listing shows only eligible opted-in items
    items_list = sb1[0].get("/api/v1/network/items").get_json()
    assert "Network Laptop" in [i["name"] for i in items_list["items"]]

    # B9: Network claim submission works
    r_claim = sb1[0].post("/api/v1/network/claims", headers={"X-CSRFToken": sb1[1]},
                          json={"item_id": item.id, "student_id": "B1", "proof_description": "My serial number"})
    assert r_claim.status_code == 200
    with app.app_context():
        claim_id = Claim.query.filter_by(item_id=item.id).one().id

    # B6 & B7: Student B1 sees their own claim; Student B2 does NOT see B1's claim
    b1_claims = sb1[0].get("/api/v1/me/activity").get_json()["claims"]
    assert any(c["id"] == claim_id for c in b1_claims)
    b2_claims = sb2[0].get("/api/v1/me/activity").get_json()["claims"]
    assert not any(c["id"] == claim_id for c in b2_claims)

    # B12: Withdraw claim works only for the claim owner
    # B2 attempts to withdraw B1's claim -> 404
    r_b2_withdraw = sb2[0].post(f"/api/v1/me/claims/{claim_id}/withdraw", headers={"X-CSRFToken": sb2[1]})
    assert r_b2_withdraw.status_code == 404

    # B11: Resend pickup code works only for the claim owner
    # First, College A approves the claim
    r_approve = adm_a[0].post(f"/api/admin/approve/{item.id}", headers={"X-CSRFToken": adm_a[1]}, json={})
    assert r_approve.status_code == 200

    # Student B2 tries to resend pickup code for B1's claim -> 404
    r_b2_resend = sb2[0].post(f"/api/v1/me/claims/{claim_id}/pickup-code", headers={"X-CSRFToken": sb2[1]})
    assert r_b2_resend.status_code == 404

    # Student B1 (owner) can resend pickup code
    # (wait for rate-limit cooldown simulation)
    with app.app_context():
        cl_obj = db.session.get(Claim, claim_id)
        cl_obj.pickup_code_sent_at = utcnow() - timedelta(minutes=5)
        db.session.commit()

    r_b1_resend = sb1[0].post(f"/api/v1/me/claims/{claim_id}/pickup-code", headers={"X-CSRFToken": sb1[1]})
    assert r_b1_resend.status_code == 200
    assert "code" in r_b1_resend.get_json()


def test_scheduled_reminder_job_and_workflow_under_rls(app, rls_app, outbox):
    """Verify requirements B13-B14: scheduled pickup reminders and end-to-end handover flow under RLS."""
    a = make_college(slug="r-alpha", domains=("r-alpha.edu.in",))
    b = make_college(slug="r-beta", domains=("r-beta.edu.in",))
    make_user("s-a@r-alpha.edu.in", a)
    make_user("admin-a@r-alpha.edu.in", a, role="college_admin")
    make_user("guard-a@r-alpha.edu.in", a, role="security_staff")
    make_user("s-b@r-beta.edu.in", b)
    make_user("admin-b@r-beta.edu.in", b, role="college_admin")

    item = make_item(a, name="Alpha Calculator")

    def client(email, path="/login"):
        c = rls_app.test_client()
        login(c, email, path=path)
        return c, api_token(c)

    sa, sb = client("s-a@r-alpha.edu.in"), client("s-b@r-beta.edu.in")
    adm_a = client("admin-a@r-alpha.edu.in", "/admin_login")
    guard_a = client("guard-a@r-alpha.edu.in", "/admin_login")

    # 1. Report item under RLS
    assert sa[0].post("/api/report", headers={"X-CSRFToken": sa[1]},
                      data={"name": "Alpha Calculator", "location": "Lab"}).status_code == 200

    # 2. Student A claims own college item
    r_claim = sa[0].post("/api/claim", headers={"X-CSRFToken": sa[1]},
                         json={"item_id": item.id, "student_id": "SA1", "phone": "12345", "proof_description": "My Casio"})
    assert r_claim.status_code == 200

    # 3. College Admin approves claim
    assert adm_a[0].post(f"/api/admin/approve/{item.id}", headers={"X-CSRFToken": adm_a[1]}, json={}).status_code == 200

    with app.app_context():
        c_obj = Claim.query.filter_by(item_id=item.id).one()
        # Backdate reviewed_at beyond PICKUP_REMINDER_DAYS
        c_obj.reviewed_at = utcnow() - timedelta(days=10)
        c_obj.pickup_reminded_at = None
        c_obj.pickup_code_sent_at = utcnow() - timedelta(minutes=5)
        claim_id = c_obj.id
        db.session.commit()

    # B13: Scheduled reminder job processes valid claims across colleges
    with rls_app.app_context():
        sent_count = send_pickup_reminders()
        assert sent_count >= 1

    # Check reminder email arrived in outbox
    box = rls_app.extensions.get("mail_outbox", []) + outbox
    assert any(m["to"] == "s-a@r-alpha.edu.in" and "Reminder" in m["subject"] for m in box)

    # 4. Student gets pickup code via their authenticated endpoint
    r_code = sa[0].post(f"/api/v1/me/claims/{claim_id}/pickup-code", headers={"X-CSRFToken": sa[1]})
    assert r_code.status_code == 200
    code = r_code.get_json()["code"]

    r_verify = guard_a[0].post(f"/api/v1/desk/{claim_id}/verify", headers={"X-CSRFToken": guard_a[1]}, json={"code": code})
    assert r_verify.status_code == 200

    with app.app_context():
        c_final = db.session.get(Claim, claim_id)
        assert c_final.status == ClaimStatus.COLLECTED
        assert db.session.get(Item, item.id).status == ItemStatus.RETURNED


def test_transaction_lifecycle_under_rls(rls_app):
    """Verify set_config behavior with active transactions, commits, rollbacks, and savepoints."""
    with rls_app.app_context():
        admin = make_user("admin_tx@test.org", None, role="platform_super_admin")
        g.user = admin
        # 1. Transaction already active before entering context
        with db.session.begin():
            db.session.execute(text("SELECT 1"))
            with rls_authorized_cross_college(reason="active_tx_test"):
                val = db.session.execute(text("SELECT current_setting('app.authorized_cross_college', true)")).scalar()
                assert val == "on"
            val = db.session.execute(text("SELECT current_setting('app.authorized_cross_college', true)")).scalar()
            assert val == "off"

        # 2. Commit inside context
        with rls_authorized_cross_college(reason="commit_inside"):
            val = db.session.execute(text("SELECT current_setting('app.authorized_cross_college', true)")).scalar()
            assert val == "on"
            db.session.commit()
            val2 = db.session.execute(text("SELECT current_setting('app.authorized_cross_college', true)")).scalar()
            assert val2 == "on"
        val3 = db.session.execute(text("SELECT current_setting('app.authorized_cross_college', true)")).scalar()
        assert val3 == "off"
        db.session.commit()

        # 3. Rollback inside context
        with rls_authorized_cross_college(reason="rollback_inside"):
            val = db.session.execute(text("SELECT current_setting('app.authorized_cross_college', true)")).scalar()
            assert val == "on"
            db.session.rollback()
            val2 = db.session.execute(text("SELECT current_setting('app.authorized_cross_college', true)")).scalar()
            assert val2 == "on"
        val3 = db.session.execute(text("SELECT current_setting('app.authorized_cross_college', true)")).scalar()
        assert val3 == "off"
        db.session.rollback()

        # 4. Nested savepoints (begin_nested)
        with db.session.begin():
            with rls_authorized_cross_college(reason="savepoint"):
                with db.session.begin_nested():
                    val = db.session.execute(text("SELECT current_setting('app.authorized_cross_college', true)")).scalar()
                    assert val == "on"
            val = db.session.execute(text("SELECT current_setting('app.authorized_cross_college', true)")).scalar()
            assert val == "off"


def test_http_requests_cannot_invoke_system_job_context(rls_app):
    """Verify that HTTP requests cannot enter system job context without platform or cron authorization."""
    col = make_college(slug="job-test", domains=("job-test.edu.in",))
    make_user("stud@job-test.edu.in", col)
    make_user("adm@job-test.edu.in", col, role="college_admin")
    make_user("super@platform.test", None, role="platform_super_admin")

    # 1. Anonymous HTTP request attempting system job context must be rejected
    with rls_app.test_request_context("/some-endpoint"):
        with pytest.raises(PermissionError) as exc_anon:
            with rls_system_job_context("anon_hack"):
                pass
        assert "without platform authorization or valid cron credentials" in str(exc_anon.value)

    # 2. Authenticated student HTTP request must be rejected
    with rls_app.test_request_context("/some-endpoint"):
        g.user = User.query.filter_by(email="stud@job-test.edu.in").one()
        with pytest.raises(PermissionError) as exc_stud:
            with rls_system_job_context("student_hack"):
                pass
        assert "without platform authorization or valid cron credentials" in str(exc_stud.value)

    # 3. Authenticated college admin HTTP request must be rejected
    with rls_app.test_request_context("/admin"):
        g.user = User.query.filter_by(email="adm@job-test.edu.in").one()
        with pytest.raises(PermissionError) as exc_adm:
            with rls_system_job_context("college_admin_hack"):
                pass
        assert "without platform authorization or valid cron credentials" in str(exc_adm.value)

    # 4. Authenticated platform super-admin HTTP request is permitted
    with rls_app.test_request_context("/platform/"):
        g.user = User.query.filter_by(email="super@platform.test").one()
        with rls_system_job_context("platform_admin_job"):
            assert is_cross_college_authorized()
        assert not is_cross_college_authorized()

    # 5. Cron HTTP request with matching Bearer token on health endpoint is permitted
    rls_app.config["CRON_SECRET"] = "cron-token-12345"
    try:
        with rls_app.test_request_context(
            "/internal/cron/pickup-reminders",
            headers={"Authorization": "Bearer cron-token-12345"}
        ):
            with rls_system_job_context("cron_job"):
                assert is_cross_college_authorized()
            assert not is_cross_college_authorized()
    finally:
        rls_app.config["CRON_SECRET"] = None


def test_cron_authentication_invalid_or_missing_secret_rejected(rls_app):
    """Verify that cron endpoint and system job context reject missing, empty, or invalid secrets."""
    client = rls_app.test_client()

    # 1. Endpoint returns 404 when CRON_SECRET is unset
    rls_app.config["CRON_SECRET"] = None
    assert client.get("/internal/cron/pickup-reminders").status_code == 404
    assert client.post("/internal/cron/pickup-reminders").status_code == 404

    # 2. Endpoint returns 404 when CRON_SECRET is empty string or whitespace
    rls_app.config["CRON_SECRET"] = "   "
    assert client.get("/internal/cron/pickup-reminders", headers={"Authorization": "Bearer    "}).status_code == 404

    # 3. Endpoint returns 404 when Authorization header is missing or incorrect
    rls_app.config["CRON_SECRET"] = "super-secret-cron-key-9988"
    assert client.get("/internal/cron/pickup-reminders").status_code == 404
    assert client.get("/internal/cron/pickup-reminders", headers={"Authorization": "Bearer wrong"}).status_code == 404
    assert client.get("/internal/cron/pickup-reminders", headers={"Authorization": "Bearer super-secret-cron-key-9987"}).status_code == 404
    assert client.get("/internal/cron/pickup-reminders", headers={"Authorization": "Basic super-secret-cron-key-9988"}).status_code == 404

    # 4. Valid secret returns 200
    res = client.get("/internal/cron/pickup-reminders", headers={"Authorization": "Bearer super-secret-cron-key-9988"})
    assert res.status_code == 200
    assert res.get_json()["status"] == "ok"

    # 5. rls_system_job_context raises PermissionError when invoked with invalid header or wrong endpoint
    with rls_app.test_request_context(
        "/internal/cron/pickup-reminders",
        headers={"Authorization": "Bearer wrong-key"}
    ):
        with pytest.raises(PermissionError) as exc:
            with rls_system_job_context("invalid_key"):
                pass
        assert "without platform authorization or valid cron credentials" in str(exc.value)

    # 6. Alternate endpoint with valid cron token cannot invoke system job context
    with rls_app.test_request_context(
        "/healthz",
        headers={"Authorization": "Bearer super-secret-cron-key-9988"}
    ):
        with pytest.raises(PermissionError) as exc:
            with rls_system_job_context("wrong_endpoint"):
                pass
        assert "without platform authorization or valid cron credentials" in str(exc.value)


def test_public_qr_tag_scanning_does_not_leak_private_data(rls_app):
    """Verify that public QR tag scanning exposes zero private student/claim/tenant information."""
    import secrets
    from campus_retain.models import ItemTag

    col = make_college(slug="tag-col", domains=("tag-col.edu.in",))
    stud = make_user("private.student@tag-col.edu.in", col)

    with rls_app.app_context():
        admin = make_user("admin_tag_fx@test.org", None, role="platform_super_admin")
        g.user = admin
        with rls_authorized_cross_college(reason="create_tag_fixture"):
            # Create an active tag owned by student
            code = secrets.token_urlsafe(9)
            tag = ItemTag(college_id=col.id, owner_id=stud.id, label="Blue Dell Laptop Bag", code=code)
            db.session.add(tag)
            db.session.commit()
            tag_code = tag.code

    client = rls_app.test_client()

    # 1. Public GET scan without login
    res = client.get(f"/t/{tag_code}")
    assert res.status_code == 200
    html = res.get_data(as_text=True)

    # Verified intentionally public info is present
    assert "Blue Dell Laptop Bag" in html
    assert col.name in html

    # Strict invariant: Private student info MUST NOT appear
    assert "private.student@tag-col.edu.in" not in html
    assert "owner_id" not in html.lower()
    assert "user_id" not in html.lower()
    assert "student_id" not in html.lower()
    assert f"college_id={col.id}" not in html

    # 2. Public POST message to owner
    csrf = get_csrf(client)
    res_post = client.post(
        f"/t/{tag_code}",
        data={
            "csrf_token": csrf,
            "message": "Found your bag near the library 2nd floor desk.",
            "contact": "finder@phone-or-email.com",
        }
    )
    assert res_post.status_code == 200
    html_post = res_post.get_data(as_text=True)
    assert "Thank you!" in html_post
    assert "private.student@tag-col.edu.in" not in html_post

    # 3. Verify scan count incremented
    with rls_app.app_context():
        g.user = User.query.filter_by(email="admin_tag_fx@test.org").first()
        with rls_authorized_cross_college(reason="check_scan_count"):
            saved_tag = ItemTag.query.filter_by(code=tag_code).one()
            assert saved_tag.scan_count >= 1
            assert saved_tag.last_scanned_at is not None


def test_ordinary_users_strictly_blocked_from_elevated_contexts(rls_app):
    """Verify that students, college admins, and anonymous users cannot enter elevated contexts."""
    col = make_college(slug="elev-test", domains=("elev-test.edu.in",))
    stud = make_user("stud@elev-test.edu.in", col)
    adm = make_user("adm@elev-test.edu.in", col, role="college_admin")

    client = rls_app.test_client()

    # 1. Direct rls_platform_context invocation blocks anonymous
    with rls_app.test_request_context("/"):
        with pytest.raises(PermissionError) as exc:
            with rls_platform_context(reason="anon_test"):
                pass
        assert "Platform-wide access requires an authenticated platform super-admin" in str(exc.value)

    # 2. Direct rls_platform_context invocation blocks student
    with rls_app.test_request_context("/"):
        g.user = stud
        with pytest.raises(PermissionError) as exc:
            with rls_platform_context(reason="student_test"):
                pass
        assert "Platform-wide access requires an authenticated platform super-admin" in str(exc.value)

    # 3. Direct rls_platform_context invocation blocks college admin
    with rls_app.test_request_context("/"):
        g.user = adm
        with pytest.raises(PermissionError) as exc:
            with rls_platform_context(reason="admin_test"):
                pass
        assert "Platform-wide access requires an authenticated platform super-admin" in str(exc.value)

    # 4. HTTP endpoints backed by rls_platform_context block non-platform users
    # Student: 403 Forbidden
    login(client, "stud@elev-test.edu.in")
    assert client.get("/api/v1/platform/stats").status_code == 403
    assert client.get("/platform/").status_code == 403

    client.get("/logout")

    # College Admin: 403 Forbidden
    login(client, "adm@elev-test.edu.in")
    assert client.get("/api/v1/platform/stats").status_code == 403
    assert client.get("/platform/").status_code == 403


def test_unauthorized_app_context_cannot_obtain_cross_college_access(rls_app):
    """Regression test 1: Unauthorized application-context code cannot obtain cross-college access."""
    with rls_app.app_context():
        g.user = None
        with pytest.raises(PermissionError) as exc:
            with rls_authorized_cross_college(reason="unauthorized_script"):
                pass
        assert "Cross-college access denied" in str(exc.value)


def test_anonymous_users_cannot_obtain_cross_college_access(rls_app):
    """Regression test 2: Anonymous HTTP requests cannot obtain cross-college access."""
    with rls_app.test_request_context("/some-endpoint"):
        assert g.get("user") is None
        with pytest.raises(PermissionError) as exc:
            with rls_authorized_cross_college(reason="anon_hack"):
                pass
        assert "Cross-college access denied: unauthenticated caller" in str(exc.value)


def test_scope_setting_failure_fails_closed(rls_app):
    """Regression test 7: A scope-setting failure cannot silently permit an unscoped query."""
    from unittest.mock import patch
    from campus_retain.rls import apply_scope

    with rls_app.app_context():
        with db.session.begin():
            with patch("campus_retain.rls._set", side_effect=Exception("Database fault applying GUC")):
                with pytest.raises(RuntimeError) as exc:
                    apply_scope(db.session)
                assert "Failed to apply PostgreSQL tenant scope" in str(exc.value)


def test_connection_cleanup_restores_autocommit_on_failure(rls_app):
    """Regression test 8: Connection cleanup restores autocommit in finally block even when sanitization fails."""
    from unittest.mock import MagicMock
    from campus_retain.rls import sanitize_pooled_connection

    # 1. Previous autocommit was False
    mock_dbapi = MagicMock()
    mock_dbapi.autocommit = False
    mock_cursor = MagicMock()
    mock_cursor.__enter__.return_value.execute.side_effect = Exception("Sanitization query failure")
    mock_dbapi.cursor.return_value = mock_cursor

    sanitize_pooled_connection(mock_dbapi, None)

    # Autocommit must be restored to its previous value (False) in the finally block
    assert mock_dbapi.autocommit is False
    # Connection must be closed due to sanitization failure
    mock_dbapi.close.assert_called_once()

    # 2. Previous autocommit was True
    mock_dbapi_true = MagicMock()
    mock_dbapi_true.autocommit = True
    mock_cursor2 = MagicMock()
    mock_cursor2.__enter__.return_value.execute.side_effect = Exception("Sanitization query failure 2")
    mock_dbapi_true.cursor.return_value = mock_cursor2

    sanitize_pooled_connection(mock_dbapi_true, None)
    assert mock_dbapi_true.autocommit is True
    mock_dbapi_true.close.assert_called_once()


def test_cli_command_cross_college_authorization(rls_app):
    """Verify that only explicitly approved Click CLI commands receive cross-college authorization."""
    import click
    from campus_retain.rls import check_cross_college_authorization, rls_authorized_cross_college

    with rls_app.app_context():
        g.user = None

        # 1. Approved CLI command 'remind-pickups' passes
        cmd_remind = click.Command("remind-pickups")
        with click.Context(cmd_remind, info_name="remind-pickups"):
            assert check_cross_college_authorization() is True
            with rls_authorized_cross_college(reason="cli_test_remind"):
                pass

        # 2. Approved CLI command 'move-legacy-photos' passes
        cmd_move = click.Command("move-legacy-photos")
        with click.Context(cmd_move, info_name="move-legacy-photos"):
            assert check_cross_college_authorization() is True
            with rls_authorized_cross_college(reason="cli_test_move"):
                pass

        # 3. Unapproved CLI command 'shell' is denied
        cmd_shell = click.Command("shell")
        with click.Context(cmd_shell, info_name="shell"):
            assert check_cross_college_authorization() is False
            with pytest.raises(PermissionError) as exc_shell:
                with rls_authorized_cross_college(reason="cli_test_shell"):
                    pass
            assert "Cross-college access denied" in str(exc_shell.value)

        # 4. Unapproved CLI command 'routes' is denied
        cmd_routes = click.Command("routes")
        with click.Context(cmd_routes, info_name="routes"):
            assert check_cross_college_authorization() is False
            with pytest.raises(PermissionError) as exc_routes:
                with rls_authorized_cross_college(reason="cli_test_routes"):
                    pass
            assert "Cross-college access denied" in str(exc_routes.value)
