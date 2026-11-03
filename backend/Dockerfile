FROM python:3.11-slim

# Security: run as non-root user
RUN addgroup --system appgroup && adduser --system --ingroup appgroup appuser

WORKDIR /app

# Install dependencies before copying source — layer is cached unless requirements change
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

# Copy source
COPY . .

# Make sure the non-root user owns the working directory
RUN chown -R appuser:appgroup /app

USER appuser

# Render (and most hosts) provide $PORT; locally it falls back to 8000.
# --workers 1: SQLite schema cache is process-local; use 1 worker unless you've
# migrated app_database_url to Postgres (then you can safely raise workers).
CMD ["sh", "-c", "uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-8000} --workers 1"]
