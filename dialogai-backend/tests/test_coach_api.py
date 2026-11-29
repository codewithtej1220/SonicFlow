from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

import app.database as database_module
from app.database import Base, get_db
from app.main import app


def _client(monkeypatch):
    # In-memory DB shared across connections, so the real local.db is never touched.
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    factory = sessionmaker(bind=engine, autocommit=False, autoflush=False)
    Base.metadata.create_all(bind=engine)
    monkeypatch.setattr(database_module, "SessionLocal", factory)
    database_module.seed_scenarios()

    def override():
        db = factory()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = override
    return TestClient(app)


def _login(client) -> dict:
    client.post("/auth/register", json={"email": "a@example.com", "full_name": "Asha", "password": "s3cret-pass"})
    tokens = client.post("/auth/login", json={"email": "a@example.com", "password": "s3cret-pass"}).json()
    return {"Authorization": f"Bearer {tokens['access_token']}"}


def test_setup_parse_needs_no_login(monkeypatch):
    client = _client(monkeypatch)
    r = client.post("/setup/parse", json={"text": "Seminar on solar energy, five minutes"})
    assert r.status_code == 200
    body = r.json()
    assert body["topic"] == "solar energy" and body["minutes"] == 5 and body["goal"] == "seminar"


def test_said_vs_meant_and_stubs(monkeypatch):
    client = _client(monkeypatch)
    headers = _login(client)
    session = client.post("/sessions/create", json={"scenario_type": "presentation_practice"}, headers=headers).json()

    r = client.post(
        f"/coach/said-vs-meant/{session['id']}",
        json={"raw_text": "So basically the cells absorb sunlight", "clean_text": "The cells absorb sunlight."},
        headers=headers,
    )
    assert r.status_code == 200
    assert r.json()["gap_percent"] == round(100 * 2 / 6, 1)

    fb = client.get(f"/coach/feedback/{session['id']}", headers=headers).json()
    assert fb["stub"] is True and fb["keys"]["llm"] is False
    assert fb["analysed"] is False and fb["bridges"] == [] and fb["unclear_spans"] == []
    assert client.get("/coach/progress", params={"topic": "solar energy"}, headers=headers).status_code == 200


def test_feedback_returns_analysed_bridges_and_unclear_words(monkeypatch):
    import uuid

    from app.models.insight import SessionInsight

    client = _client(monkeypatch)
    headers = _login(client)
    session = client.post("/sessions/create", json={"scenario_type": "presentation_practice"}, headers=headers).json()
    bridge = {"original": "Ye cells bahut costly hain.", "kind": "mixed", "hints": {"bahut": "very"}, "english": None}
    unclear = {"word": "photovoltaic", "position": 3, "timestamp": 1.2, "probability": 0.41}
    db = database_module.SessionLocal()
    db.add(SessionInsight(session_id=uuid.UUID(session["id"]), data={"speech": {"bridges": [bridge], "unclear_words": [unclear]}}))
    db.commit()
    db.close()

    fb = client.get(f"/coach/feedback/{session['id']}", headers=headers).json()
    assert fb["analysed"] is True
    assert fb["bridges"] == [bridge] and fb["unclear_spans"] == [unclear]


def test_coach_routes_require_login(monkeypatch):
    client = _client(monkeypatch)
    # FastAPI's HTTPBearer answers a missing token with 403.
    assert client.get("/coach/progress", params={"topic": "x"}).status_code in (401, 403)
