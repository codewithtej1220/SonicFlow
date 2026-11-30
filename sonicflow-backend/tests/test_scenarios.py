from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

import app.database as database_module
from app.database import Base
from app.models.scenario import Scenario, ScenarioType


def test_seed_scenarios_creates_all_default_scenarios(tmp_path, monkeypatch):
    db_path = tmp_path / "test.db"
    test_engine = create_engine(f"sqlite:///{db_path}", future=True)
    test_session_factory = sessionmaker(bind=test_engine, autocommit=False, autoflush=False, future=True)

    Base.metadata.drop_all(bind=test_engine)
    Base.metadata.create_all(bind=test_engine)

    monkeypatch.setattr(database_module, "engine", test_engine)
    monkeypatch.setattr(database_module, "SessionLocal", test_session_factory)

    database_module.seed_scenarios()

    with test_session_factory() as db:
        scenarios = db.query(Scenario).all()

    assert len(scenarios) == 6
    assert {scenario.type for scenario in scenarios} == {
        ScenarioType.PRESENTATION_PRACTICE,
        ScenarioType.INTERVIEW_SIMULATION,
        ScenarioType.GROUP_DISCUSSION,
        ScenarioType.CASUAL_CONVERSATION,
        ScenarioType.PUBLIC_SPEAKING,
        ScenarioType.MEETING_SIMULATION,
    }
