"""FastAPI application for the Oxcart backend.

This is the app factory: it wires the Neo4j-driver lifespan, CORS for the
Next.js dev frontend, and the API routers (graph, meta, query) under the
``/api`` prefix.

What the whole service keeps to:

* One module calls a language model, ``app.answer_model``, for the written answer
  of ``POST /api/chat``; one calls an embedding service, ``app.ask_service``. The
  explorer's routes call neither and write no answer.
* Weaviate is read-only.
* Neo4j queries are read-only.
* Embedding/vector fields are never exposed -- see ``app.deps.sanitize_props``.

Run (from ``backend``, with the project virtual environment
active)::

    python -m uvicorn app.main:app --host 127.0.0.1 --port 8090

or start backend and frontend together::

    python ../scripts/servers.py start
"""

from __future__ import annotations

import logging
import secrets
import threading

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles

from app import answer_model, body_limit, public_guard, settings, web_search, web_step
from app.deps import lifespan
from app.routers import ask, chat

from oxcart import config

log = logging.getLogger("oxcart.ask")


def create_app(public: bool | None = None) -> FastAPI:
    """Build the API.

    ``public`` (default: the OXCART_PUBLIC setting) is the hosted mode: only the question
    path is mounted (health, examples, session, ask, chat), the interactive docs and the OpenAPI
    document are off, CORS allows the listed origins for GET and POST without credentials,
    and a question needs a session token from the human check. Without it the explorer's
    routes are mounted too, as before, for local research use.
    """
    public = settings.PUBLIC if public is None else public
    if not log.handlers:          # one line per question (mode, timings, error classes); see routers/ask.py
        handler = logging.StreamHandler()
        handler.setFormatter(logging.Formatter("%(message)s"))
        log.addHandler(handler)
        log.setLevel(logging.INFO)
        log.propagate = False
    extra = {"docs_url": None, "redoc_url": None, "openapi_url": None} if public else {}
    app = FastAPI(title=settings.SERVICE_NAME, lifespan=lifespan, **extra)
    app.state.public = public
    app.state.limiter = public_guard.Limiter(settings.ASK_LIMIT_PER_MINUTE, settings.ASK_LIMIT_PER_DAY,
                                             settings.ASK_LIMIT_GLOBAL_PER_DAY)
    app.state.session_limiter = public_guard.Limiter(10, 200, 20 * settings.ASK_LIMIT_GLOBAL_PER_DAY)
    # The written answer: the model, and how many calls to it the whole service makes in a day.
    app.state.answer_model = answer_model.ClaudeModel()
    app.state.answer_allowance = public_guard.DayCount(settings.ANSWER_LIMIT_PER_DAY)
    # A first writer of another provider, only with its key and its model set (settings.PREMIUM), and how many
    # answers it writes in a day. None: the model above writes, as before.
    app.state.answer_first = answer_model.OpenAIWriter() if settings.PREMIUM else None
    app.state.premium_allowance = public_guard.DayCount(settings.PREMIUM_LIMIT_PER_DAY)
    # The deep mode (DEEP_MODE on): its two counts of questions (a visitor's in a day, the service's in a day),
    # how many are answered at once, and its first writer when a model of OpenAI writes a deep answer (the two
    # writers of that account stop together after a refusal).
    app.state.deep_limiter = public_guard.Limiter(10 ** 6, settings.DEEP_LIMIT_PER_VISITOR_PER_DAY, settings.DEEP_LIMIT_PER_DAY)
    app.state.deep_places = threading.BoundedSemaphore(max(1, settings.DEEP_AT_ONCE))
    app.state.deep_first = None
    if settings.DEEP_FIRST:
        shared = app.state.answer_first.pause if app.state.answer_first is not None else None
        app.state.deep_first = answer_model.OpenAIWriter(pause=shared, deep=True)
    # The web inside the answer (ASK_WEB on, the default with a search key): the two keys and their counts.
    app.state.web_search = web_search.WebSearch() if settings.WEB_IN_ANSWER else None
    # The web box of the version before, only with WEB_BOX on: its ticket key is made here, at the start, and
    # held in memory only.
    app.state.web = web_step.WebStep() if settings.WEB_BOX else None

    # The size and the time of a POST's body, before anything reads it. Added before CORS, so it stands inside it
    # (the middleware added last is the outermost): a 413 or 408 carries the CORS headers as the app's other
    # errors do. Each mounted route has its limit; any other POST under /api/ gets the smallest.
    def body_limits() -> dict:
        limits = {"/api/ask": settings.ASK_MAX_BODY_BYTES, "/api/chat": settings.CHAT_MAX_BODY_BYTES,
                  "/api/session": settings.SESSION_MAX_BODY_BYTES}
        if settings.WEB_BOX:
            limits["/api/chat/web"] = settings.WEB_MAX_BODY_BYTES
        if not public:
            limits["/api/query"] = limits["/api/query/export"] = settings.QUERY_MAX_BODY_BYTES
        return limits

    app.add_middleware(body_limit.BodyLimit, limits=body_limits,
                       default=lambda: min(settings.ASK_MAX_BODY_BYTES, settings.CHAT_MAX_BODY_BYTES,
                                           settings.WEB_MAX_BODY_BYTES))

    if public:
        app.add_middleware(
            CORSMiddleware,
            allow_origins=settings.CORS_ORIGINS,
            allow_credentials=False,
            allow_methods=["GET", "POST"],
            allow_headers=["content-type", public_guard.SESSION_HEADER, public_guard.EVAL_HEADER],
        )
    else:
        # CORS: explicit origins (wildcard is incompatible with allow_credentials=True).
        app.add_middleware(
            CORSMiddleware,
            allow_origins=settings.CORS_ORIGINS,
            allow_credentials=True,
            allow_methods=["*"],
            allow_headers=["*"],
        )

    @app.middleware("http")
    async def api_headers(request: Request, call_next):
        request.state.request_id = secrets.token_hex(6)
        response = await call_next(request)
        if request.url.path.startswith("/api") and (public or request.url.path.startswith(("/api/ask", "/api/chat", "/api/session"))):
            response.headers["Cache-Control"] = "no-store"
            response.headers["X-Robots-Tag"] = "noindex"
        response.headers["X-Request-Id"] = request.state.request_id
        return response

    @app.exception_handler(ask.ApiError)
    async def api_error(request: Request, exc: ask.ApiError) -> JSONResponse:
        headers = {"Retry-After": str(exc.retry_after)} if exc.retry_after else None
        return JSONResponse({"error": exc.code, "message": exc.message}, status_code=exc.status, headers=headers)

    if public:
        @app.exception_handler(RequestValidationError)
        async def invalid(request: Request, exc: RequestValidationError) -> JSONResponse:
            # FastAPI's default answer repeats what was sent; this one does not.
            return JSONResponse({"error": "invalid_request",
                                 "message": f"Send one question of at most {settings.ASK_MAX_QUESTION_CHARS} characters."},
                                status_code=422)

        @app.exception_handler(Exception)
        async def unexpected(request: Request, exc: Exception) -> JSONResponse:
            request_id = getattr(request.state, "request_id", None)
            log.error("unhandled %s (request %s)", type(exc).__name__, request_id)
            return JSONResponse({"error": "internal", "message": "Something went wrong. Please try again.",
                                 "request_id": request_id}, status_code=500)

    # The question path, in both modes.
    app.include_router(ask.router, prefix="/api")
    app.include_router(chat.router, prefix="/api")
    if settings.WEB_BOX:                 # off, the route does not exist
        app.include_router(chat.web_router, prefix="/api")

    if public:
        app.include_router(ask.health_router, prefix="/api")
    else:
        from app.routers import graph, mena, meta, query

        # Routers. Each router declares its own sub-prefix; mounted under /api here.
        app.include_router(graph.router, prefix="/api")
        app.include_router(meta.router, prefix="/api")
        app.include_router(query.router, prefix="/api")
        app.include_router(mena.router, prefix="/api")

        # Static page-figure crops (read-only) served under /api/figures/<file> so the
        # Next.js /api proxy forwards them and the FastAPI port stays internal. The query
        # endpoint returns these URLs in ``QueryResponse.figures``. Mounted only when the
        # directory exists so the app still boots on a machine without the figures.
        if config.FIGURES_DIR.is_dir():
            app.mount(
                "/api/figures",
                StaticFiles(directory=str(config.FIGURES_DIR)),
                name="figures",
            )

    @app.get("/", tags=["root"])
    async def root() -> dict[str, str]:
        """Service banner; in local mode also a pointer to the interactive docs."""
        return {"service": settings.SERVICE_NAME} if public else {"service": settings.SERVICE_NAME, "docs": "/docs"}

    return app


app = create_app()


if __name__ == "__main__":
    import uvicorn

    uvicorn.run("app.main:app", host=settings.API_HOST, port=settings.API_PORT, reload=False)
