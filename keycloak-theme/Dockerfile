# syntax=docker/dockerfile:1
# The sign-in pages and emails as one file, for the image of the login service:
#   COPY --from=ghcr.io/timecalendar/keycloak-theme@sha256:... /timecalendar-keycloak-theme.jar /opt/keycloak/providers/
# The build context is the root of the repository.
FROM node:24.22.1-alpine AS builder
ENV COREPACK_ENABLE_DOWNLOAD_PROMPT=0 HUSKY=0 PNPM_CONFIG_VIRTUAL_STORE_TYPE=project
# Keycloakify packs the theme with Maven.
RUN apk add --no-cache libc6-compat maven openjdk21-jdk
WORKDIR /app
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY keycloak-theme/package.json ./keycloak-theme/
COPY design/package.json ./design/
RUN corepack enable && pnpm fetch --filter @timecalendar/keycloak-theme...
COPY . .
RUN pnpm install --frozen-lockfile --offline --ignore-scripts --filter @timecalendar/keycloak-theme...
WORKDIR /app/keycloak-theme
RUN pnpm run build-keycloak-theme

FROM scratch
COPY --from=builder /app/keycloak-theme/dist_keycloak/timecalendar-keycloak-theme.jar /
