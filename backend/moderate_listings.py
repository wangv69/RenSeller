"""Run one bounded batch. Schedule this command from the deployment environment."""
from app.moderation_agent import run_batch

print(f'Reviewed {run_batch()} listings.')
