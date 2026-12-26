"""FastAPI 应用。开发时由 Vite 代理 API，构建后可从同一地址提供页面。"""

from array import array
from math import isfinite
from typing import Annotated, Literal

from fastapi import FastAPI, HTTPException, Response
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field, model_validator

import campus
import meeting

Travel = Literal["walk", "bike"]
Category = Literal["food", "medical", "sports", "commerce", "culture"]
Weight = Annotated[float, Field(ge=0, le=100, allow_inf_nan=False)]
Limit = Annotated[float, Field(ge=1, le=120, allow_inf_nan=False)]
Clock = Annotated[str, Field(pattern=r"^(?:[01]\d|2[0-3]):[0-5]\d$")]
Origin = Annotated[int, Field(ge=0, lt=len(campus.START_POINTS))]

app = FastAPI(title="福大 15 分钟生活圈 API", version="1.0.0")
app.add_middleware(GZipMiddleware, minimum_size=1024)
app.mount("/data", StaticFiles(directory=campus.DATA_DIR / "downloads"), name="data")


class Preferences(BaseModel):
    mode: Travel = "walk"
    weights: dict[Category, Weight]
    minutes: Literal[5, 10, 15, 20] = 15
    scope: Literal["all", "in"] = "all"
    medical: Literal["all", "pharmacy", "clinic"] = "all"

    @model_validator(mode="after")
    def validate_weights(self):
        if not any(self.weights.values()):
            raise ValueError("请至少设置一项非零需求权重")
        return self


class Analysis(Preferences):
    origin: Origin = 20
    includeDistances: bool = True
    type: Category | None = None


class Simulation(Preferences):
    type: Category
    count: int = Field(ge=1, le=3)


class Member(BaseModel):
    id: int
    includeDistances: bool = True
    mode: Travel = "walk"
    limit: Limit = 15
    early: Clock | Literal[""] = ""


class Meeting(BaseModel):
    members: list[Member] = Field(min_length=2, max_length=8)
    type: Literal["meal", "food", "chinese", "fast", "library", "drink", "sports",
                  "commerce", "culture", "gate", "any"] = "meal"
    scope: Literal["all", "in", "out"] = "all"
    arrival: Clock = "18:30"
    buffer: Literal[0, 2, 5, 10] = 0
    custom: bool = False
    limit: Limit = 15
    extra: Literal[0, 10, 20, 30, 50] = 20


def json_safe(value):
    """JSON 没有 Infinity。用 null 表示不可达，与数值 0 区分。"""
    if isinstance(value, float):
        return value if isfinite(value) else None
    if isinstance(value, dict):
        return {k: json_safe(v) for k, v in value.items()}
    if isinstance(value, array):
        return [v if isfinite(v) else None for v in value]
    if isinstance(value, (tuple, list)):
        return [json_safe(v) for v in value]
    return value


@app.get("/api/health")
def health():
    return {"status": "ok"}


@app.get("/api/catalog")
def catalog(response: Response):
    response.headers["Cache-Control"] = "public, max-age=0, must-revalidate"
    return {"types": campus.TYPES, "population": campus.POPULATION, "speeds": campus.SPEEDS,
            "purposes": meeting.PURPOSES, "strategies": meeting.STRATEGIES,
            "inside": sorted(meeting.INSIDE), "version": campus.DATA["meta"]["version"]}


@app.get("/api/geometry", response_class=FileResponse)
def geometry():
    return FileResponse(campus.DATA_DIR / "campus.json", media_type="application/json",
                        headers={"Cache-Control": "public, max-age=0, must-revalidate"})


@app.post("/api/analysis")
def analysis(request: Analysis):
    return JSONResponse(json_safe(campus.analyze(request.origin, request.mode, request.type, request.weights,
                                         request.minutes, request.scope, request.medical, request.includeDistances)))


@app.post("/api/simulation")
def simulation(request: Simulation):
    try:
        return JSONResponse(json_safe(campus.optimize(request.type, request.mode, request.weights, request.count,
                                              request.minutes, request.scope, request.medical)))
    except ValueError as error:
        raise HTTPException(422, str(error)) from error


@app.post("/api/meeting")
def solve_meeting(request: Meeting):
    try:
        return JSONResponse(json_safe(meeting.solve(request)))
    except ValueError as error:
        raise HTTPException(422, str(error)) from error


# 只在构建产物存在时挂载静态前端，API 和 /docs 路由优先匹配。
dist = campus.DATA_DIR.parent.parent / "WebUI" / "dist"
if (dist / "index.html").is_file():
    app.mount("/", StaticFiles(directory=dist, html=True), name="web")
else:
    @app.get("/")
    def index():
        return {"message": "请启动 WebUI 的 Vite 开发服务器，或构建 WebUI 后重新启动 FastAPI。"}
