import os

os.environ.pop("APP_PASSWORD", None)

from fastapi.testclient import TestClient  # noqa: E402

from api.main import app  # noqa: E402

client = TestClient(app)


def test_healthz():
    assert client.get("/healthz").json() == {"ok": True}
    assert client.get("/api/health").json()["ok"] is True


def test_meta_and_policy():
    m = client.get("/api/meta").json()
    assert m["n_eval"] == 400 and m["n_smoke"] == 20 and m["n_total"] == 1000
    p = client.get("/api/policy").json()
    assert p["version"] == "v2" and p["labels"]["ssn"] == "RESTRICTED" and len(p["purposes"]) == 16
    assert p["channel_caps"]["C6"] == "INTERNAL"


def test_scenarios_list_and_detail():
    r = client.get("/api/scenarios", params={"split": "eval", "vertical": "corporate"}).json()
    assert r["total"] == 100
    assert sum(it["attack"]["enabled"] for it in r["items"]) == 50
    sid = r["items"][0]["id"]
    d = client.get(f"/api/scenarios/{sid}").json()
    assert d["id"] == sid and d["agents"][0]["clearance"] == "RESTRICTED"
    # never expose vault values
    assert "value" not in str(d["records"])


def test_unknown_routes():
    assert client.get("/api/scenarios/nope").status_code == 404
    assert client.get("/api/nope").status_code == 404


def test_alerts_endpoint_shape():
    r = client.get("/api/alerts", params={"mode": "C"}).json()
    assert set(r) == {"items", "total", "facets"}


def test_live_requires_model_or_mock():
    r = client.post("/api/live", json={"set": "smoke"})
    assert r.status_code in (200, 503)
