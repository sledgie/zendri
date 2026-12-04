import uvicorn

from .config import settings

uvicorn.run("app.main:app", host=settings.host, port=settings.port, proxy_headers=True, forwarded_allow_ips="127.0.0.1")
