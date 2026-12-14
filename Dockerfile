# Stage 1: Build React + Vite + Phaser 3 Frontend
FROM node:24-alpine AS frontend-builder

WORKDIR /app/frontend

COPY frontend/package.json frontend/package-lock.json* ./
RUN npm install

COPY frontend/ .

ARG VITE_API_URL=/api/v1
ARG VITE_WS_URL=/ws
ARG VITE_LIVEKIT_URL=

ENV VITE_API_URL=$VITE_API_URL
ENV VITE_WS_URL=$VITE_WS_URL
ENV VITE_LIVEKIT_URL=$VITE_LIVEKIT_URL

RUN npm run build

# Stage 2: Build Go Backend Server
FROM golang:1.27-alpine AS backend-builder

WORKDIR /app/backend

RUN apk add --no-cache ca-certificates tzdata

COPY backend/go.mod backend/go.sum ./
RUN go mod download

COPY backend/ .
RUN CGO_ENABLED=0 GOOS=linux go build -trimpath -ldflags="-s -w" -o /out/pixo-server ./cmd/server

# Stage 3: Unified Runtime Image (Backend API + WS + Built Frontend SPA)
FROM alpine:3.21

WORKDIR /app
RUN apk add --no-cache ca-certificates tzdata && mkdir -p /app/uploads /app/web

COPY --from=backend-builder /out/pixo-server /app/pixo-server
COPY --from=frontend-builder /app/frontend/dist /app/web

ENV BACKEND_PORT=8080
ENV STATIC_DIR=/app/web
ENV UPLOAD_DIR=/app/uploads

EXPOSE 8080
ENTRYPOINT ["/app/pixo-server"]
