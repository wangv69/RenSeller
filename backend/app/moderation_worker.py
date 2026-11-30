"""A single worker polls in bounded batches, leaving failures for administrators."""
from time import sleep
import psycopg
from app.moderation_agent import run_batch


def run():
    try:
        while True:
            try:
                print(f'Reviewed {run_batch()} listings.', flush=True)
            except (OSError, psycopg.Error):
                print('Automatic review database unavailable; will retry in 60 seconds.', flush=True)
            sleep(60)
    except KeyboardInterrupt:
        return
