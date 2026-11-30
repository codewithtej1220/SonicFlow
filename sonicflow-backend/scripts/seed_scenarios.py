"""
One-time seed: populate the scenarios lookup table.

Run with: python -m scripts.seed_scenarios
Safe to re-run — uses get-or-create per scenario type.
"""
from app.database import SessionLocal
from app.models.scenario import Scenario, ScenarioType

SCENARIOS = [
    (ScenarioType.PRESENTATION_PRACTICE, "Presentation Practice", "Practice delivering a structured presentation with timed feedback."),
    (ScenarioType.INTERVIEW_SIMULATION, "Interview Simulation", "Mock interview with an AI coach asking follow-up and challenge questions."),
    (ScenarioType.GROUP_DISCUSSION, "Group Discussion", "Simulated multi-participant discussion to practice turn-taking and clarity."),
    (ScenarioType.CASUAL_CONVERSATION, "Casual Conversation", "Low-pressure open conversation practice."),
    (ScenarioType.PUBLIC_SPEAKING, "Public Speaking", "Practice speaking to a larger simulated audience with pacing feedback."),
    (ScenarioType.MEETING_SIMULATION, "Meeting Simulation", "Simulated work meeting to practice concise, structured communication."),
]


def run() -> None:
    db = SessionLocal()
    try:
        created = 0
        for scenario_type, display_name, description in SCENARIOS:
            exists = db.query(Scenario).filter(Scenario.type == scenario_type).first()
            if exists is None:
                db.add(Scenario(type=scenario_type, display_name=display_name, description=description))
                created += 1
        db.commit()
        print(f"Seed complete. {created} new scenario(s) created, {len(SCENARIOS) - created} already present.")
    finally:
        db.close()


if __name__ == "__main__":
    run()
