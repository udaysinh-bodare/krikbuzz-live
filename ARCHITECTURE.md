# Krikbuzz Live — Architecture

## 1. Project Overview

Krikbuzz Live is a real-time cricket match platform that provides live scores, ball-by-ball updates, predictions, leaderboard, fan chat and AI-powered match questions.

## 2. Technology Stack

- Frontend: React, Vite, Tailwind CSS
- Backend: Node.js, Express.js
- Real-time communication: WebSocket
- Database: MySQL-compatible TiDB Cloud
- Authentication: JWT
- AI integration: Google Gemini

## 3. High-Level Architecture

```text
                 Fan / Admin
                      |
                      v
              React Frontend
                      |
              HTTP REST API
                      |
                      v
              Express Backend
                /     |      \
               /      |       \
          MySQL/TiDB  WebSocket  Gemini AI
               |        |
               v        v
          Persistent   Live ball
             Data      Updates
```

## 4. Main Backend Responsibilities

- Authentication and role-based authorization.
- Match and ball data management.
- Ball-by-ball simulation.
- WebSocket broadcasting and replay.
- Prediction submission and scoring.
- Fan chat and moderation.
- AI-powered commentary and Ask the Match.

## 5. Real-Time Data Flow

1. The match simulator generates delivery updates.
2. Each delivery is stored in the database with a sequence number.
3. The backend broadcasts delivery updates through WebSocket.
4. Connected clients receive live scoreboard updates.
5. Reconnecting clients can request missed deliveries using the sequence number.

## 6. Security

- Password hashing.
- JWT-based authentication.
- Server-side role authorization.
- Environment variables for secrets and credentials.
- Chat moderation and rate limiting.

## 7. Deployment

- Frontend: Vercel
- Backend: Render
- Database: TiDB Cloud

Configuration and secret values are supplied through environment variables.