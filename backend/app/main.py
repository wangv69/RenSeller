from fastapi import FastAPI

from app.api.diagnostics import router as diagnostics_router
from app.api.auth import router as auth_router
from app.api.health import router as health_router
from app.api.schedule import router as schedule_router
from app.api.photo_draft import router as photo_draft_router
from app.api.search import router as search_router

app = FastAPI(title="RenSeller API")

@app.get("/")
def home():
    return {"message": "backend works"}


app.include_router(diagnostics_router)
app.include_router(health_router)
app.include_router(auth_router)
app.include_router(search_router)
app.include_router(schedule_router)
app.include_router(photo_draft_router)
