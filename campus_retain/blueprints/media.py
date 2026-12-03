"""Item photos. The bucket is private: every request is checked against the viewer's
college, then served (local/memory) or redirected to a short-lived signed R2 URL."""
import base64
import binascii
import hashlib

from flask import Blueprint, Response, abort, current_app, g, redirect, request, url_for

from ..models import Item, ItemImage, ItemStatus
from ..security import college_member_required, permission_required, tenant_query
from ..services.storage import StorageError, get_storage

bp = Blueprint("media", __name__, url_prefix="/media")


@bp.route("/item-image/<int:image_id>")
@college_member_required
@permission_required("items.view")
def item_image(image_id):
    image = (tenant_query(ItemImage).filter(ItemImage.id == image_id)
             .join(Item, Item.id == ItemImage.item_id).first())
    if image is None:
        abort(404)
    item = image.item
    if item.status == ItemStatus.REMOVED and not g.user.has_permission("items.manage"):
        abort(404)
    store = get_storage()
    if store is None:
        abort(404)
    ttl = current_app.config["MEDIA_URL_TTL_SECONDS"]
    signed = store.signed_url(image.storage_key)
    if signed:
        resp = redirect(signed, code=302)
    else:
        try:
            resp = Response(store.get(image.storage_key), mimetype=image.content_type)
        except StorageError:
            abort(404)
    # Private: the URL is only useful to signed-in members of this college.
    resp.headers["Cache-Control"] = f"private, max-age={max(ttl - 60, 0)}"
    return resp


@bp.route("/legacy-image/<int:item_id>")
@college_member_required
@permission_required("items.view")
def legacy_image(item_id):
    """Serve a 2.0 inline base64 photo as cacheable binary so list JSON stays tiny."""
    item = tenant_query(Item).filter(Item.id == item_id).first()
    if item is None:
        abort(404)
    if item.status == ItemStatus.REMOVED and not g.user.has_permission("items.manage"):
        abort(404)
    raw_uri = item.image_data or ""
    header, sep, payload = raw_uri.partition(",")
    if not sep or ";base64" not in header or not payload:
        abort(404)
    mime = header[5:].split(";", 1)[0] if header.startswith("data:") else "image/jpeg"
    if not mime.startswith("image/"):
        mime = "image/jpeg"
    try:
        raw_bytes = base64.b64decode(payload, validate=True)
    except (binascii.Error, ValueError):
        abort(404)

    etag = hashlib.sha1(raw_bytes).hexdigest()
    if request.headers.get("If-None-Match") == etag:
        resp = Response(status=304)
        resp.headers["ETag"] = etag
        resp.headers["Cache-Control"] = "private, max-age=3600"
        return resp

    resp = Response(raw_bytes, mimetype=mime)
    resp.headers["ETag"] = etag
    resp.headers["Cache-Control"] = "private, max-age=3600"
    return resp


def _has_legacy_image(item):
    if "image_data" in item.__dict__:
        return bool(item.__dict__["image_data"])
    return bool(getattr(item, "has_legacy_image", False))


def photo_urls(item):
    """URLs for an item's photos, for templates. Uses cacheable /media routes for legacy photos."""
    if item.images:
        return [url_for("media.item_image", image_id=img.id) for img in item.images]
    if _has_legacy_image(item):
        return [url_for("media.legacy_image", item_id=item.id)]
    return []


def photo_url(item):
    urls = photo_urls(item)
    return urls[0] if urls else url_for("static", filename="no-image.svg")
