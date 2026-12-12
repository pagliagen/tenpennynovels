# =============================================================================
# TenPennyNovels Embeddings Worker (Unified) - Single-stage Dockerfile
# Python base + Node.js (Debian-based for PyTorch compatibility)
# =============================================================================

FROM python:3.12-slim

WORKDIR /app

# Install Node.js 24.x from NodeSource.
# NB: niente `curl ... | bash` (docker:S8482 / esecuzione di script remoto non
# verificato). Si registra il keyring GPG di NodeSource e da lì in poi apt
# verifica la firma di ogni pacchetto.
RUN apt-get update && \
    apt-get install -y --no-install-recommends ca-certificates curl gnupg && \
    mkdir -p /etc/apt/keyrings && \
    curl --proto "=https" --tlsv1.2 -fsSL https://deb.nodesource.com/gpgkey/nodesource-repo.gpg.key \
      | gpg --dearmor -o /etc/apt/keyrings/nodesource.gpg && \
    echo "deb [signed-by=/etc/apt/keyrings/nodesource.gpg] https://deb.nodesource.com/node_24.x nodistro main" \
      > /etc/apt/sources.list.d/nodesource.list && \
    apt-get update && \
    apt-get install -y --no-install-recommends nodejs && \
    apt-get clean && \
    rm -rf /var/lib/apt/lists/*

# Install Python dependencies
COPY python/requirements.txt /tmp/requirements.txt
RUN pip install --no-cache-dir -r /tmp/requirements.txt

# Pre-download HuggingFace models to cache
ARG HUGGINGFACE_TOKEN
ENV HUGGINGFACE_TOKEN=${HUGGINGFACE_TOKEN}
# Stesso modello di config.embeddings.model (src/config/index.ts) e python/embedding_server.py
RUN python3 -c "from sentence_transformers import SentenceTransformer; SentenceTransformer('intfloat/multilingual-e5-small')"
RUN python3 -c "from transformers import pipeline; pipeline('text-classification', model='MilaNLProc/hate-ita')"

# Copy Python scripts
COPY python/ /app/python

# Copy Node.js application files
COPY package.json package-lock.json tsconfig.json ./
COPY src ./src

# Install ALL dependencies (including devDependencies for build).
# --ignore-scripts: nessun lifecycle script dalle dipendenze transitive
# (docker:S6505). Il build usa tsc, esbuild arriva da optionalDependencies
# prebuilt — verificato con build+run.
RUN npm ci --ignore-scripts

# Build TypeScript
RUN npm run build

# Prune devDependencies after build (keep only production deps)
RUN npm prune --production

# Expose HTTP port
EXPOSE 5001

# Health check - verify HTTP endpoint responds
HEALTHCHECK --interval=30s --timeout=10s --start-period=90s --retries=3 \
  CMD node -e "require('http').get('http://localhost:5001/health', (r) => {process.exit(r.statusCode === 200 ? 0 : 1)})"

# Environment variables (can be overridden in docker-compose.yml)
ENV NODE_ENV=production
ENV HTTP_PORT=5001
ENV PYTHON_PATH=python3
ENV MONGODB_URI=mongodb://mongodb:27017/tenpennynovels
ENV REDIS_URL=redis://redis:6379
ENV QDRANT_URL=http://qdrant:6333
ENV LOG_LEVEL=info
ENV HUGGINGFACE_TOKEN=${HUGGINGFACE_TOKEN}

# Start unified embeddings service
CMD ["node", "dist/index.js"]
