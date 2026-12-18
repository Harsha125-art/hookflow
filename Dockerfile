
FROM node:24-bookworm-slim

WORKDIR /app

# Install dependencies, including Prisma CLI and tsx
COPY package*.json ./
RUN npm ci

# Copy application source and Prisma schema
COPY . .

# Prisma config needs a datasource URL during generation.
# This is only a build-time placeholder.
ENV DATABASE_URL="postgresql://hookflow:hookflow_dev@postgres:5432/hookflow"

# Generate Prisma Client
RUN npx prisma generate

EXPOSE 3000

CMD ["npm", "start"]
