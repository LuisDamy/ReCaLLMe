FROM python:3.12-slim

WORKDIR /srv
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY llm ./llm
COPY scripts ./scripts
COPY samples ./samples
COPY web ./web

EXPOSE 8000
CMD ["uvicorn", "llm.api:app", "--host", "0.0.0.0", "--port", "8000"]
