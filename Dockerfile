# One image: builds the React app, then runs the API which also serves it.
FROM node:22-slim
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends openssl && rm -rf /var/lib/apt/lists/*
COPY package.json package-lock.json ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
COPY packages/shared/package.json packages/shared/
RUN npm ci
COPY . .
RUN npx prisma generate --schema apps/api/prisma/schema.prisma && npm run build -w apps/web
ENV NODE_ENV=production PORT=4000
EXPOSE 4000
# Apply migrations, then start. Seeding is a separate, explicit step (npm run db:seed -w apps/api).
CMD ["sh", "-c", "npx prisma migrate deploy --schema apps/api/prisma/schema.prisma && npm start -w apps/api"]
