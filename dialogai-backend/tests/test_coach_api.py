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


def test_said_vs_meant_before_analysis(monkeypatch):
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
    assert r.json()["saved"] is False   # no insight yet to attach the gap to

    fb = client.get(f"/coach/feedback/{session['id']}", headers=headers).json()
    assert fb["keys"]["llm"] is False
    assert fb["analysed"] is False and fb["fix_text"] is None and fb["bridges"] == [] and fb["badges"] == []
    assert client.get("/coach/progress", params={"topic": "solar energy"}, headers=headers).json()["attempts"] == []


def _add_insight(session_id: str, data: dict) -> None:
    import uuid

    from app.models.insight import SessionInsight

    db = database_module.SessionLocal()
    db.add(SessionInsight(session_id=uuid.UUID(session_id), data=data))
    db.commit()
    db.close()


def _speech(fpm: float, wpm: float, **extra) -> dict:
    return {"speech": {"total_words": 300, "fillers_per_minute": fpm, "words_per_minute": wpm,
                       "filler_tolerance_per_min": 3.0, "filler_breakdown": {"basically": 9}, **extra},
            "scenario": {"wpm_range": [120, 160]}, "rubric": [{"id": "agenda", "score": 90.0}]}


def test_feedback_and_progress_after_analysis(monkeypatch):
    client = _client(monkeypatch)
    headers = _login(client)
    first = client.post("/sessions/create", json={"scenario_type": "presentation_practice"}, headers=headers).json()
    second = client.post("/sessions/create", json={"scenario_type": "presentation_practice"}, headers=headers).json()
    bridge = {"original": "Ye cells bahut costly hain.", "kind": "mixed", "hints": {"bahut": "very"}, "english": None}
    unclear = {"word": "photovoltaic", "position": 3, "timestamp": 1.2, "probability": 0.41}
    _add_insight(first["id"], _speech(9.0, 172))
    _add_insight(second["id"], _speech(2.5, 140, bridges=[bridge], unclear_words=[unclear]))

    r = client.post(f"/coach/said-vs-meant/{second['id']}", headers=headers,
                    json={"raw_text": "So basically cells absorb light", "clean_text": "Cells absorb light.", "topic": "Solar energy"})
    assert r.json()["saved"] is True

    fb = client.get(f"/coach/feedback/{first['id']}", headers=headers).json()
    assert fb["issue"] == "fillers" and '"basically" 9 times' in fb["fix_text"]

    fb = client.get(f"/coach/feedback/{second['id']}", params={"lang": "hi"}, headers=headers).json()
    assert fb["analysed"] is True and fb["issue"] == "bridges" and fb["language"] == "hi"
    assert fb["bridges"] == [bridge] and fb["unclear_spans"] == [unclear]
    assert fb["structure"] == {"points_up_front": True, "summary": None}
    assert set(fb["badges"]) == {"filler_fighter", "steady_pace", "comeback"}

    all_attempts = client.get("/coach/progress", headers=headers).json()["attempts"]
    assert [(a["n"], a["fillers_per_min"], a["gap_percent"]) for a in all_attempts] == [(1, 9.0, None), (2, 2.5, 40.0)]
    solar = client.get("/coach/progress", params={"topic": "solar energy"}, headers=headers).json()["attempts"]
    assert [a["session_id"] for a in solar] == [second["id"]]
    assert set(solar[0]["badges"]) == set(fb["badges"])
    assert solar[0]["slips_per_min"] is None   # analysed before slips were counted, so not a perfect 0
    assert solar[0]["finished_at"].endswith("+00:00")


def test_corrected_transcript_then_compare(monkeypatch):
    import uuid

    from app.models.transcript import SpeakerType, Transcript

    client = _client(monkeypatch)
    headers = _login(client)
    sid = client.post("/sessions/create", json={"scenario_type": "presentation_practice"}, headers=headers).json()["id"]
    db = database_module.SessionLocal()
    for n, text in enumerate(["Um, solar is cheap.", "it is, you know, clean."]):
        db.add(Transcript(session_id=uuid.UUID(sid), speaker=SpeakerType.USER, sequence=n, text=text,
                          start_offset_seconds=n, end_offset_seconds=n + 1))
    db.commit()
    db.close()

    assert client.get(f"/coach/corrected/{sid}").status_code in (401, 403)
    r = client.get(f"/coach/corrected/{sid}", headers=headers).json()
    assert (r["text"], r["source"], r["keys"]["llm"]) == ("Solar is cheap. It is clean.", "rules", False)

    parts = client.post(f"/coach/said-vs-meant/{sid}", json={"clean_text": r["text"]}, headers=headers).json()["parts"]
    assert "".join(p["said"] for p in parts) == "Um, solar is cheap. it is, you know, clean."
    assert [p["said"].strip() for p in parts if p["kind"] == "filler"] == ["Um,", "you know,"]

    # Once analysed, words the transcriber wasn't sure about aren't counted ("you" is word 6).
    _add_insight(sid, _speech(2.0, 140, unclear_words=[{"word": "you", "position": 6, "timestamp": 1.0, "probability": 0.4}]))
    parts = client.post(f"/coach/said-vs-meant/{sid}", json={"clean_text": r["text"]}, headers=headers).json()["parts"]
    assert [p["said"].strip() for p in parts if p["kind"] == "filler"] == ["Um,"]

    client.post("/auth/register", json={"email": "b@example.com", "full_name": "Ravi", "password": "s3cret-pass"})
    tokens = client.post("/auth/login", json={"email": "b@example.com", "password": "s3cret-pass"}).json()
    other = client.get(f"/coach/corrected/{sid}", headers={"Authorization": f"Bearer {tokens['access_token']}"})
    assert other.status_code in (403, 404)   # someone else's recording


def test_progress_includes_hindi_slips(monkeypatch):
    client = _client(monkeypatch)
    headers = _login(client)
    sid = client.post("/sessions/create", json={"scenario_type": "presentation_practice"}, headers=headers).json()["id"]
    _add_insight(sid, _speech(2.0, 140, slips_per_minute=1.5))
    assert client.get("/coach/progress", headers=headers).json()["attempts"][0]["slips_per_min"] == 1.5


def test_upload_passes_the_wispr_text_to_the_transcriber(monkeypatch):
    from app.api.routes import feedback

    client = _client(monkeypatch)
    headers = _login(client)
    sid = client.post("/sessions/create", json={"scenario_type": "presentation_practice"}, headers=headers).json()["id"]
    client.post(f"/sessions/{sid}/start", headers=headers)
    client.post(f"/sessions/{sid}/end", headers=headers)
    seen = []
    monkeypatch.setattr(feedback, "_run_analysis_background",
                        lambda **kw: (seen.append(kw["wispr_text"]), kw["audio_path"].unlink()))
    for form in ({"wispr_text": "Yeh bahut accha hai."}, {}):
        r = client.post(f"/feedback/upload/{sid}", headers=headers, data=form,
                        files={"audio": ("a.webm", b"x" * 2000, "audio/webm;codecs=opus")})
        assert r.status_code == 202
    assert seen == ["Yeh bahut accha hai.", ""]


def test_session_times_say_they_are_utc(monkeypatch):
    from datetime import datetime, timezone

    client = _client(monkeypatch)
    headers = _login(client)
    sid = client.post("/sessions/create", json={"scenario_type": "presentation_practice"}, headers=headers).json()["id"]
    client.post(f"/sessions/{sid}/start", headers=headers)
    ended = client.post(f"/sessions/{sid}/end", headers=headers)
    assert ended.status_code == 200 and ended.json()["duration_seconds"] == 0

    session = client.get(f"/sessions/{sid}", headers=headers).json()
    analytics = client.get(f"/analytics/session/{sid}", headers=headers).json()
    for value in (session["created_at"], session["started_at"], session["ended_at"], analytics["started_at"]):
        parsed = datetime.fromisoformat(value.replace("Z", "+00:00"))   # no timezone = browsers show the wrong hour
        assert parsed.tzinfo is not None
        assert abs((datetime.now(timezone.utc) - parsed).total_seconds()) < 60


def test_coach_routes_require_login(monkeypatch):
    client = _client(monkeypatch)
    # FastAPI's HTTPBearer answers a missing token with 403.
    assert client.get("/coach/progress", params={"topic": "x"}).status_code in (401, 403)
