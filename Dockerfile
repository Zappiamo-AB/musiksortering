# Containern för jobbet i Cloud Run (R22 punkt 3 och 4 i specs/002-sortering). Node kör
# TypeScript direkt, så det finns inget byggsteg. Basbilden är låst med digest.
FROM node:24-slim@sha256:57701ab7c5e907b8a28c043c4ae5dad66156fc2016bc05602f07d688cf2c0202

WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci --omit=dev

COPY src/ src/
COPY config/sortering/ config/sortering/

# Basbildens användare utan root. Filerna ägs av root, så jobbet kan inte ändra sin egen kod.
USER node

# Kommandot i contracts/jobbet.md. Argumenten i Cloud Run (--args=--prov) ersätter CMD men inte
# ENTRYPOINT, så kommandot står här.
ENTRYPOINT ["node", "src/ingangar/jobb.ts"]
