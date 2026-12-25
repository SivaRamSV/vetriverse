# The town's brain on Cloud Run: Annachi, the shop staff, Vetri, the voices, and Vetri's real screens (served through one port).
FROM python:3.12-slim
ENV PYTHONUNBUFFERED=1 PIP_NO_CACHE_DIR=1
WORKDIR /app
COPY vetri-src/ /app/vetri-src/
RUN pip install /app/vetri-src && rm -rf /app/vetri-src
COPY brain/ /app/brain/
WORKDIR /app/brain
# listen on Cloud Run's port, on all interfaces; Vetri's screens stay inside and are passed through
ENV TOWN_HOST=0.0.0.0 TOWN_PROXY_SCREENS=1
RUN useradd --create-home town && chown -R town /app
USER town
CMD ["python", "server.py"]
