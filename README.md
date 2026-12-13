# AegisPay AI — High-Concurrency Payment Gateway, ACID Double-Entry Ledger & Agentic Fraud Command

**AegisPay AI** is a real-time financial risk, ACID double-entry ledger, GPU-accelerated transaction topology, and bounded-autonomy Agentic AI dispute resolution platform built with **XR Blocks**, **Three.js**, **Sigma.js + Graphology**, **Apache ECharts**, **Cloud SQL for PostgreSQL (Drizzle ORM)**, and **Google Gemini API**.

---

## Architecture Overview

```mermaid
flowchart LR
  Client["Command Center UI + XR Blocks 3D\n(Sigma.js WebGL + ECharts + Three.js)"] -->|REST / WS| Gateway["AegisPay Core Gateway\n(Express + Snowflake + Rate Limiter)"]
  Gateway -->|Idempotency SETNX| Cache["Idempotency Store & Token Bucket"]
  Gateway -->|SERIALIZABLE + FOR UPDATE| PG["Cloud SQL PostgreSQL\nDouble-Entry Immutable Ledger"]
  Gateway -->|Events| Kafka["Kafka Topics\npayments.authorized / risk.evaluated / fraud.ring.detected"]
  Kafka --> Graph["Graph Forensics Engine\n(Tarjan SCC, PageRank, Louvain)"]
  Kafka --> ML["ML Anomaly Scorer\n(Isolation Forest + XGBoost + SHAP)"]
  Graph --> Agents["5-Node LangGraph War Room\n(Bounded Autonomy Arbitrator)"]
  ML --> Agents
  Agents -->|Signed Decision + HITL| PG
```

## Sequence Diagram: Payment Authorization & Agentic Bounded Autonomy

```mermaid
sequenceDiagram
  autonumber
  participant Caller as Merchant / Simulator
  participant GW as Gateway (Snowflake + Rate Limiter)
  participant Idem as Idempotency Store
  participant DB as PostgreSQL (SERIALIZABLE)
  participant ML as Graph Forensics + ML SHAP
  participant AI as 5-Node Agentic Arbitrator

  Caller->>GW: POST /api/payments/authorize (Idempotency-Key)
  GW->>Idem: Check SHA-256 request hash
  alt Replay Detected
    Idem-->>Caller: 200 OK (X-Idempotent-Replay: true)
  else Fresh Request
    GW->>ML: Run Tarjan SCC + PageRank + Isolation Forest + XGBoost
    ML-->>GW: Ensemble Risk Score + Top SHAP Drivers
    GW->>DB: BEGIN ISOLATION LEVEL SERIALIZABLE + SELECT ... FOR UPDATE
    DB-->>GW: Balanced Postings (SUM(debits) == SUM(credits))
    alt risk_score > 0.72 or SCC Ring
      GW->>AI: Fan-out Supervisor -> Graph + SHAP + Policy RAG
      AI-->>GW: Deterministic Arbitrator Gate (ESCROW_HOLD / 3DS / ESCALATE)
    end
    GW-->>Caller: 201 Created + Signed Dossier
  end
```

## Database & Kafka Schemas

- **PostgreSQL (`src/db/schema.ts`)**: `users`, `accounts`, `journal_entries`, `ledger_postings`, `idempotency_records`, `disputes`
- **Kafka Topics**: `payments.authorized`, `risk.evaluated`, `fraud.ring.detected`, `disputes.arbitrated`, `dlq.retries`

## Running Locally

```bash
npm install
npm run dev
```

Run deterministic unit tests for Snowflake IDs, Rate Limiter, Consistent Hash Ring, Tarjan SCC / PageRank / Louvain, ML SHAP Scorer, ACID Ledger Invariants, and Bounded Autonomy Arbitrator:

```bash
npx --yes tsx --test src/engine/engine.test.ts
```

## XR & Simulator Handoff

- Open `http://localhost:3000` for the Command Center immediately.
- Switch to the **3D Spatial XR** tab (`?formFactor=desktop`) to inspect the composite 3D Consistent Hashing Ring and Vault Hub in Three.js / XR Blocks, or launch an immersive WebXR / Simulator session via **Enter Spatial XR**.
