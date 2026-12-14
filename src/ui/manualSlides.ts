import archBlueprintImg from '../assets/images/aegispay_architecture_blueprint_1797196991947.jpg';
import deepMlPipelineImg from '../assets/images/aegispay_deep_ml_pipeline_1797196991959.jpg';
import spatialVaultImg from '../assets/images/aegispay_spatial_vault_arena_1797196994945.jpg';
import isoZkpWireImg from '../assets/images/aegispay_iso8583_zkp_wire_1797221304861.jpg';
import raftSplitBrainImg from '../assets/images/aegispay_raft_split_brain_1797221304829.jpg';
import fraudRingTopologyImg from '../assets/images/aegispay_fraud_ring_topology_1797221303845.jpg';

export type SlideSection =
  | 'Overview'
  | 'Start & Setup'
  | 'Core Engine'
  | 'AI & Risk'
  | 'Operations & Credits';

export type SlideTemplateTheme = 'obsidian' | 'ivory';
export type SlideLayoutKind = 'cover' | 'divider' | 'visual' | 'flowchart' | 'closing';

export function getSlideLayoutKind(slide: ManualSlide): SlideLayoutKind {
  if (slide.page === 1) return 'cover';
  if (slide.isClosingSlide || slide.page === 30) return 'closing';
  if (slide.page === 4 || slide.page === 7 || slide.page === 18 || slide.page === 25) {
    return 'divider';
  }
  if (slide.imageUrl) return 'visual';
  return 'flowchart';
}

export function getChapterNumber(section: SlideSection): string {
  switch (section) {
    case 'Overview':
      return '00';
    case 'Start & Setup':
      return '01';
    case 'Core Engine':
      return '02';
    case 'AI & Risk':
      return '03';
    case 'Operations & Credits':
      return '04';
  }
}

export interface FlowchartStep {
  code: string;
  label: string;
  detail: string;
  tone: 'cyan' | 'emerald' | 'violet' | 'amber' | 'rose';
}

export interface FlowchartSpec {
  caption: string;
  layout: 'pipeline' | 'branch' | 'cycle';
  steps: FlowchartStep[];
}

export interface ManualSlide {
  page: number;
  section: SlideSection;
  kicker: string;
  title: string;
  subtitle: string;
  bullets: string[];
  howToUse: string;
  keyMetrics?: Array<{ label: string; value: string }>;
  imageUrl?: string;
  imageAlt?: string;
  imageCaption?: string;
  flowchart?: FlowchartSpec;
  isClosingSlide?: boolean;
}

export const MANUAL_IMAGES = {
  architecture: archBlueprintImg,
  deepMl: deepMlPipelineImg,
  spatialVault: spatialVaultImg,
  isoZkp: isoZkpWireImg,
  raftSplitBrain: raftSplitBrainImg,
  fraudRing: fraudRingTopologyImg,
} as const;

export const MANUAL_SLIDES: ManualSlide[] = [
  {
    page: 1,
    section: 'Overview',
    kicker: 'Slide 01 · Official User Manual & System Presentation',
    title: 'AegisPay — Payment Gateway, ACID Ledger & Fraud Defense Suite',
    subtitle:
      'An end-to-end institutional financial command center uniting high-concurrency payment routing, double-entry accounting, 2D/3D network forensics, and real-time machine learning.',
    bullets: [
      'Real-time payment telemetry streamed over WebSockets with sub-35 ms p99 authorization targets.',
      'Mathematically balanced Double-Entry Ledger anchored by a tamper-evident SHA-256 Merkle chain.',
      'Interactive 2D Entity Graph, 3D Spatial Shard Vault, ISO 8583 Wire Inspector, and ZK-KYC Proof Verifier.',
      'Complete 30-page presentation & downloadable User Manual (PPTX / PDF) — Made by Ankur Upadhyay.',
    ],
    howToUse: 'Use Next/Previous buttons, arrow keys, or slide thumbnails below to explore all 30 pages—or download the full deck in PPTX or PDF.',
    keyMetrics: [
      { label: 'Presentation Length', value: '30 Slides' },
      { label: 'Database Shards', value: '6 Shards (S0–S5)' },
      { label: 'Demo Login', value: 'ID: 001 / Pass: 001' },
    ],
    imageUrl: archBlueprintImg,
    imageAlt: 'AegisPay institutional distributed payment gateway architecture blueprint',
    imageCaption: 'AegisPay Full-Stack Distributed Payment & Risk Architecture',
  },
  {
    page: 2,
    section: 'Overview',
    kicker: 'Slide 02 · Executive Vision & Platform Scope',
    title: 'Why AegisPay Exists & Core Problems Solved',
    subtitle:
      'Modern payment rails face simultaneous pressure from millisecond authorization SLAs, double-spend retries, organized collusion rings, and strict cross-border privacy laws.',
    bullets: [
      'Zero Double-Debit Integrity: Idempotency keys and ACID double-entry journal postings guarantee SUM(Debits) === SUM(Credits).',
      'Sub-Second Fraud Interception: Combines tabular ML, 8-event sequence transformers, GraphSAGE clusters, and Tarjan cycle detection.',
      'Split-Brain Fault Tolerance: 4/6 Raft majority consensus keeps payments committing while isolating partitioned minority shards.',
      'Privacy-Preserving Compliance: Groth16 ZK-KYC proofs verify sanctions and jurisdiction compliance with zero raw PII leakage.',
    ],
    howToUse: 'Share this slide with reviewers or faculty to frame the real-world banking engineering challenges solved inside AegisPay.',
    flowchart: {
      caption: 'Core Financial Reliability Pillars',
      layout: 'pipeline',
      steps: [
        { code: 'P1', label: 'Fast Ingress', detail: 'Snowflake ID + Token Bucket', tone: 'cyan' },
        { code: 'P2', label: 'Smart Risk', detail: 'ML + DNA + Graph SCC', tone: 'violet' },
        { code: 'P3', label: 'Safe Storage', detail: '6-Shard Raft Quorum', tone: 'amber' },
        { code: 'P4', label: 'Audit Proof', detail: 'ACID + Merkle + ZK-KYC', tone: 'emerald' },
      ],
    },
  },
  {
    page: 3,
    section: 'Overview',
    kicker: 'Slide 03 · High-Level System Architecture',
    title: 'Full-Stack Architecture Blueprint',
    subtitle:
      'AegisPay runs a unified TypeScript + Express + WebSocket backend paired with a high-framerate canvas, WebGL Three.js, and ECharts frontend.',
    bullets: [
      'Backend Engine (server.ts): Hosts REST APIs (/api/*) and broadcasts live telemetry snapshots every 1.5s via /ws/telemetry.',
      'Deterministic Core (src/engine/): Runs Snowflake IDs, Consistent Hashing, ACID Ledger, ISO 8583 encoder, and ZKP verifier.',
      'Visual Command Center (src/ui/ & src/xr/): Renders 60 FPS 2D force graphs, 3D Shard Vaults, and responsive ECharts telemetry.',
      'Zero-Clutter Dark Obsidian UI: Designed on #05070B canvas with JetBrains Mono tabular numbers for instant financial scanning.',
    ],
    howToUse: 'Inspect the architectural layers on the right to see how every browser action connects to live server-side engines.',
    imageUrl: archBlueprintImg,
    imageAlt: 'AegisPay system architecture layers from edge gateway to ledger and AI engines',
    imageCaption: 'End-to-End Request Ingress, Consensus Shards, ML Risk & WebSocket UI',
  },
  {
    page: 4,
    section: 'Start & Setup',
    kicker: 'Slide 04 · Quick Start Guide (Part 1)',
    title: 'How to Start the AegisPay Application Locally',
    subtitle:
      'Get the entire platform running in under 60 seconds on any machine with Node.js installed—zero external paid keys required.',
    bullets: [
      'Step 1 — Check Environment: Ensure Node.js v20+ and npm are installed (`node -v`).',
      'Step 2 — Install Dependencies: Run `npm install` in the project root directory to install Express, Vite, Three.js, ECharts, and ML utilities.',
      'Step 3 — Start Server: Execute `npm run dev` to boot the unified Express API + Vite frontend on port 3000.',
      'Step 4 — Open Browser: Visit `http://localhost:3000` (or the hosted preview URL) to land on the AegisPay Home Page.',
    ],
    howToUse: 'Optional: Run `npm run lint` and `npx tsx --test src/engine/*.test.ts` to verify all 26 automated system tests pass.',
    flowchart: {
      caption: '4-Step Local Application Launch Flowchart',
      layout: 'pipeline',
      steps: [
        { code: '01', label: 'Clone / Open', detail: 'Open project folder', tone: 'cyan' },
        { code: '02', label: 'npm install', detail: 'Install packages', tone: 'violet' },
        { code: '03', label: 'npm run dev', detail: 'Start port 3000', tone: 'amber' },
        { code: '04', label: 'Open Browser', detail: 'Launch AegisPay', tone: 'emerald' },
      ],
    },
  },
  {
    page: 5,
    section: 'Start & Setup',
    kicker: 'Slide 05 · Quick Start Guide (Part 2)',
    title: 'How to Sign In & Unlock All Dashboards',
    subtitle:
      'AegisPay protects operational controls behind a clean analyst authentication gate with built-in reviewer credentials.',
    bullets: [
      'Step 1: Click the "Sign In" button in the top-right header or "Sign In to Open Dashboards" in the hero panel.',
      'Step 2: Enter User ID `001` and Password `001` inside the pop-up Analyst Sign In modal.',
      'Step 3: The backend verifies credentials via `POST /api/auth/login` and issues a signed session token.',
      'Step 4: The full workspace immediately unlocks with live streaming transactions, graphs, and telemetry. Click "Sign Out" anytime to lock.',
    ],
    howToUse: 'Use the credentials `001` / `001` shown directly on the Home Page to explore every live dashboard without creating an account.',
    keyMetrics: [
      { label: 'Demo User ID', value: '001' },
      { label: 'Demo Password', value: '001' },
      { label: 'Auth Endpoint', value: 'POST /api/auth/login' },
    ],
    flowchart: {
      caption: 'Authentication Gate Flow',
      layout: 'pipeline',
      steps: [
        { code: '01', label: 'Home Gate', detail: 'Click Sign In', tone: 'cyan' },
        { code: '02', label: 'Credentials', detail: 'Enter 001 / 001', tone: 'amber' },
        { code: '03', label: 'API Verify', detail: 'Token Issued', tone: 'violet' },
        { code: '04', label: 'Live Suite', detail: 'All 9 Tabs Open', tone: 'emerald' },
      ],
    },
  },
  {
    page: 6,
    section: 'Start & Setup',
    kicker: 'Slide 06 · Cross-Device Workspace',
    title: 'Desktop, Tablet, iPad, iPhone & Mobile Modes',
    subtitle:
      'Test and operate AegisPay across every screen size using real responsive breakpoints or the built-in Device View Switcher.',
    bullets: [
      'Desktop Mode (Full Width): Persistent Left Navigation Rail, dominant Central Visualizer, and Right Forensics Inspector.',
      'Tablet (1024px) & iPad (820px): Collapses secondary rails into slide-over drawers with a scrollable top KPI ticker strip.',
      'iPhone (390px) & Mobile (375px): Compact touch-friendly header with ☰ menu button, quick Stress/Search chips, and bottom ISO 8583 trigger.',
      'Zero Layout Overlap: Every chart, 2D graph, and 3D WebGL canvas resizes smoothly whenever you change device mode.',
    ],
    howToUse: 'Use the device dropdown in the top bar (Desktop / Tablet / iPad / iPhone / Mobile) on either the Home Page or Dashboard.',
    flowchart: {
      caption: 'Responsive Viewport Adaptation Matrix',
      layout: 'branch',
      steps: [
        { code: 'DT', label: 'Desktop 1440+', detail: '3-Pane Full Grid', tone: 'cyan' },
        { code: 'TB', label: 'Tablet / iPad', detail: '820–1024px Drawers', tone: 'violet' },
        { code: 'PH', label: 'iPhone / Mobile', detail: '375–390px Compact', tone: 'emerald' },
        { code: 'XR', label: 'WebXR View', detail: 'Spatial 3D Headset', tone: 'amber' },
      ],
    },
  },
  {
    page: 7,
    section: 'Core Engine',
    kicker: 'Slide 07 · Live Dataflow Architecture',
    title: 'End-to-End Transaction Lifecycle Flowchart',
    subtitle:
      'Trace how every single payment travels from card swipe to cryptographically sealed settlement in milliseconds.',
    bullets: [
      'Stage 1 (Edge): Assigns a unique 64-bit Snowflake ID, checks Token Bucket rate limits, and verifies Redis idempotency cache.',
      'Stage 2 (Routing): Computes FNV-1a consistent hash on cardholder + merchant to select one of 6 database shards.',
      'Stage 3 (Intelligence): Evaluates Tabular ML, 8-step Transaction DNA, GraphSAGE embeddings, and Tarjan SCC fraud rings.',
      'Stage 4 (Protocol & Commit): Encodes ISO 8583 MTI 0200/0210 frames, attaches ZK-KYC proofs, and posts balanced ACID journal entries.',
    ],
    howToUse: 'Watch this entire pipeline execute live in the Top KPI Bar and Right Inspector every 1.5 seconds once signed in.',
    flowchart: {
      caption: 'Live Real-Time Payment Processing Flowchart',
      layout: 'pipeline',
      steps: [
        { code: '01', label: 'Ingress & ID', detail: 'Snowflake + Redis', tone: 'cyan' },
        { code: '02', label: 'Shard Route', detail: 'FNV-1a Hash Ring', tone: 'amber' },
        { code: '03', label: 'AI & Graph', detail: 'ML + DNA + SCC', tone: 'violet' },
        { code: '04', label: 'ISO & ZKP', detail: '0210 + Groth16', tone: 'rose' },
        { code: '05', label: 'ACID Commit', detail: 'Merkle Ledger', tone: 'emerald' },
      ],
    },
  },
  {
    page: 8,
    section: 'Core Engine',
    kicker: 'Slide 08 · Edge Protection & Deduplication',
    title: '64-Bit Snowflake IDs, Rate Limiter & Redis Cache',
    subtitle:
      'Prevent duplicate charges and absorb traffic spikes before requests ever hit the core accounting database.',
    bullets: [
      'Monotonic Snowflake IDs: Generates collision-free 64-bit transaction identifiers encoding timestamp, datacenter, worker, and sequence.',
      'Hybrid Rate Limiter: Pairs a Token Bucket (burst smoothing) with a Sliding Window Log (strict per-cardholder caps).',
      'Redis Idempotency Cache: Remembers recent idempotency keys so retried network requests replay the original decision without double-billing.',
      'Dynamic Hit-Ratio Telemetry: Cache hit percentages move genuinely in real time under normal traffic, retry storms, and DDoS bursts.',
    ],
    howToUse: 'Open "System Telemetry" to watch the live Redis Hit gauge react dynamically as traffic patterns change.',
    keyMetrics: [
      { label: 'ID Precision', value: '64-Bit Time-Sorted' },
      { label: 'Retry Safety', value: '100% Idempotent' },
      { label: 'Edge Budget', value: '< 1.2 ms' },
    ],
    flowchart: {
      caption: 'Edge Ingress Guardrail Decision Flow',
      layout: 'pipeline',
      steps: [
        { code: 'ID', label: 'Snowflake', detail: 'Mint 64-bit ID', tone: 'cyan' },
        { code: 'RL', label: 'Rate Limit', detail: 'Token + Window', tone: 'amber' },
        { code: 'RC', label: 'Redis Lookup', detail: 'Idempotency Hit?', tone: 'violet' },
        { code: 'OK', label: 'Forward', detail: 'Zero Double-Pay', tone: 'emerald' },
      ],
    },
  },
  {
    page: 9,
    section: 'Core Engine',
    kicker: 'Slide 09 · Horizontal Database Scaling',
    title: 'Consistent Hashing & 6-Shard Storage Ring',
    subtitle:
      'Distribute payment write throughput evenly across six logical PostgreSQL shards with deterministic failover.',
    bullets: [
      '6 Active Shards: `shard-pg-01` through `shard-pg-06` (visualized as towers S0–S5 in the 3D Shard Vault).',
      'Virtual Node Ring: Places virtual replicas around a 32-bit FNV-1a hash ring to eliminate hot-shard skew.',
      'Automatic Failover: If a shard degrades during a Shard Failover scenario, traffic seamlessly reroutes to the next healthy clockwise node.',
      'Per-Shard Observability: Click any tower `S0`–`S5` in 3D view or inspect the Shard Heatmap in System Telemetry.',
    ],
    howToUse: 'Switch to "3D Shard Vault" and click buttons S0–S5 along the bottom HUD to inspect each shard’s live load and hash range.',
    imageUrl: spatialVaultImg,
    imageAlt: 'AegisPay 3D spatial vault core surrounded by six consistent-hashing shard towers',
    imageCaption: '6 Consistent Hashing Shard Towers Orbiting the Central ACID Vault Core',
  },
  {
    page: 10,
    section: 'Core Engine',
    kicker: 'Slide 10 · Financial Correctness',
    title: 'ACID Double-Entry Accounting Ledger',
    subtitle:
      'Every cent entering AegisPay obeys strict double-entry bookkeeping rules with mathematical balance enforcement.',
    bullets: [
      'Zero-Sum Invariant: Every settled or escrowed payment creates paired Debit and Credit postings so SUM(Debits) === SUM(Credits) always.',
      'Dedicated Accounts: Tracks Cardholder Settlement, Merchant Payable, Risk Escrow Reserve, and AegisPay Gateway Revenue.',
      'Optimistic Concurrency Control: Account version counters prevent lost updates under concurrent payment writes.',
      '50x Duplicate Retry Storm Test: Built-in stress button fires 50 identical idempotency retries to prove only ONE debit is ever posted.',
    ],
    howToUse: 'Open "Accounting Ledger" in the left rail and click "Run 50x Retry Storm" to prove duplicate requests never corrupt balances.',
    flowchart: {
      caption: 'Double-Entry Ledger Posting & Verification Flow',
      layout: 'pipeline',
      steps: [
        { code: 'DR', label: 'Debit Card', detail: 'Cardholder Pool', tone: 'cyan' },
        { code: 'CR', label: 'Credit Merch', detail: 'Payable / Escrow', tone: 'emerald' },
        { code: 'FE', label: 'Gateway Fee', detail: 'Revenue Split', tone: 'violet' },
        { code: 'EQ', label: 'Invariant', detail: 'DR === CR Proof', tone: 'amber' },
      ],
    },
  },
  {
    page: 11,
    section: 'Core Engine',
    kicker: 'Slide 11 · Cryptographic Tamper Proofing',
    title: 'SHA-256 Merkle Audit Chain',
    subtitle:
      'Anchor every ledger transaction into an append-only cryptographic hash chain verifiable in real time.',
    bullets: [
      'Chained Journal Digests: Each new ledger entry hashes its payload together with the previous entry’s SHA-256 digest.',
      'Live Merkle Root: The active Merkle root hash streams continuously in the top KPI header and bottom replay bar.',
      'Instant Tamper Detection: Modifying even a single cent in historical entries immediately breaks the chain verification.',
      'SRE Postmortem Anchoring: Exported incident reports automatically embed the current Merkle root for compliance archiving.',
    ],
    howToUse: 'Verify the green "ACID INVARIANT: BALANCED" and live Merkle Root hash inside the Accounting Ledger tab.',
    flowchart: {
      caption: 'Append-Only SHA-256 Merkle Hash Chain',
      layout: 'pipeline',
      steps: [
        { code: 'B0', label: 'Genesis Root', detail: 'SHA-256 Seed', tone: 'cyan' },
        { code: 'B1', label: 'Entry #N-1', detail: 'Hash(B0 + Tx)', tone: 'violet' },
        { code: 'B2', label: 'Entry #N', detail: 'Hash(B1 + Tx)', tone: 'amber' },
        { code: 'OK', label: 'Merkle Valid', detail: 'Zero Tampering', tone: 'emerald' },
      ],
    },
  },
  {
    page: 12,
    section: 'Core Engine',
    kicker: 'Slide 12 · 2D Network Forensics',
    title: '2D Forensic Entity Graph Visualization',
    subtitle:
      'High-clarity, Palantir-inspired financial network canvas displaying cardholders, merchants, devices, IP subnets, and fraud rings.',
    bullets: [
      'Crisp Micro-Nodes: Scaled logarithmically by transaction volume with dark obsidian cores, sharp colored rings, and radial glows.',
      'Zoom-Adaptive LoD Labels: Displays labels cleanly for fraud rings, hovered/selected 1-hop neighbors, or zoom > 1.8x to prevent clutter.',
      'Curved Bezier Edges & Live Flow Particles: Shows real-time money movement across the network without tangled overlapping lines.',
      'Interactive Filters: Toggle between "All Entities", "Fraud Rings", or click "Reset" to recenter the camera smoothly.',
    ],
    howToUse: 'In "Payment Network" (2D Payment Graph), hover any node to spotlight its 1-hop connections, scroll to zoom, or click to inspect.',
    imageUrl: fraudRingTopologyImg,
    imageAlt: '2D forensic financial entity graph highlighting a crimson circular collusion fraud ring',
    imageCaption: '2D Entity Topology with Concentric Radar Highlights on Active Fraud Rings',
  },
  {
    page: 13,
    section: 'Core Engine',
    kicker: 'Slide 13 · Graph Algorithms',
    title: 'Tarjan SCC Collusion Detection & BFS Path Tracer',
    subtitle:
      'Expose hidden money-laundering loops and shared-device syndicates automatically in linear graph time.',
    bullets: [
      'Tarjan’s Strongly Connected Components (O(V+E)): Detects circular transfer loops where funds cycle across mule accounts and shell merchants.',
      'PageRank Risk Propagation: Spreads risk scores from confirmed fraudulent devices and IP subnets to newly linked accounts.',
      'Shortest-Path Tracer (BFS): Enter any source cardholder (e.g., `CH-0001`) and merchant (`M-VELO-EX`) in the Right Inspector to highlight exact hops.',
      'Pulsing Radar Alerts: Active ring nodes pulse crimson on the 2D graph and optionally emit a Web Audio acoustic ping.',
    ],
    howToUse: 'Use the "Shortest Path Tracer (BFS)" panel in the Right Inspector or click "Fraud Rings" on the 2D graph toolbar.',
    flowchart: {
      caption: 'Graph Collusion Detection Workflow',
      layout: 'cycle',
      steps: [
        { code: 'CH', label: 'Cardholder', detail: 'Rohan / Priya', tone: 'cyan' },
        { code: 'DV', label: 'Shared Device', detail: 'FP-DEV-001', tone: 'violet' },
        { code: 'MR', label: 'Shell Merchant', detail: 'M-VORTEX-FX', tone: 'rose' },
        { code: 'SC', label: 'Tarjan SCC', detail: 'Ring Flagged', tone: 'amber' },
      ],
    },
  },
  {
    page: 14,
    section: 'Core Engine',
    kicker: 'Slide 14 · 3D Spatial Telemetry',
    title: '3D Infrastructure & Shard Vault Arena',
    subtitle:
      'Switch seamlessly from 2D graph forensics into an interactive Three.js 3D command arena synchronized to the exact same live stream.',
    bullets: [
      'Central ACID Ledger Core: Glowing crystalline vault at the center reflecting overall settlement health and risk tension.',
      '6 Live Shard Towers (S0–S5): Tower pulse intensity, color, and packet conduits react immediately to TPS, chaos events, and failover.',
      'Interactive Orbit & Picking: Drag to orbit, scroll to zoom, click any shard tower or Vault Core to load live shard details.',
      'WebXR Headset Preview: Click "WebXR View" to launch the interactive spatial passthrough simulator.',
    ],
    howToUse: 'Click "3D Shard Vault" at the top-left of the central stage (or "3D Shard Map" in the left rail) to toggle 2D ↔ 3D smoothly.',
    imageUrl: spatialVaultImg,
    imageAlt: 'Interactive Three.js 3D shard vault arena with central glowing vault core',
    imageCaption: 'Synchronized 3D Spatial Arena Connected to Live WebSocket Telemetry',
  },
  {
    page: 15,
    section: 'Core Engine',
    kicker: 'Slide 15 · Distributed Consensus Resilience',
    title: 'Split-Brain Network Partition & Raft Quorum',
    subtitle:
      'Demonstrate real distributed-systems safety by severing two shards with live 3D firewalls while proving zero ledger divergence.',
    bullets: [
      'Simulate Network Partition Toggle: Available in both Stress & Chaos Lab and the 3D Shard Vault top toolbar.',
      '3D Crimson Firewall Barriers: Physically severs minority shards `S4` (`shard-pg-05`) and `S5` (`shard-pg-06`) from the ring and central vault.',
      '4/6 Majority Quorum Continues: Leader `shard-pg-01` and healthy followers continue committing payments safely.',
      'Minority Writes Safely Halted: Requests targeting `S4`/`S5` return `PARTITION_HALTED` (ISO DE-39 = `91`), keeping the ACID ledger 100% balanced.',
    ],
    howToUse: 'Open 3D Shard Vault, click "Simulate Network Partition", inspect the red firewall + bottom banner, then check Accounting Ledger.',
    imageUrl: raftSplitBrainImg,
    imageAlt: 'Six shard towers with four connected by emerald Raft consensus and two isolated behind crimson firewalls',
    imageCaption: 'Raft 4/6 Majority Quorum Active While S4/S5 Minority Partition Halts Writes',
  },
  {
    page: 16,
    section: 'Core Engine',
    kicker: 'Slide 16 · Banking Wire Protocol',
    title: 'ISO 8583 Binary Wire Inspector',
    subtitle:
      'Inspect authentic low-level banking switch frames side-by-side with modern REST JSON payloads on every live transaction.',
    bullets: [
      'Live MTI 0200 & 0210 Switching: Toggle between Financial Request (`0200`) and Financial Response (`0210`) frames for any recent transaction.',
      '64-Bit Primary & Secondary Bitmaps: Visualizes exact active bitmap bits (Bit 1 chaining into Secondary Bitmap fields DE-70 and DE-128).',
      'Byte-Offset Hex Dump: Displays authentic raw hexadecimal wire bytes alongside decoded fields (`DE-3`, `DE-4`, `DE-11`, `DE-38`, `DE-39`).',
      'Side-by-Side JSON REST Payload: Compare binary banking switch framing directly against API JSON objects.',
    ],
    howToUse: 'Click "ISO 8583 Wire" in the bottom-right footer bar (or "ISO 8583" in the Right Inspector) to open the collapsible wire drawer.',
    imageUrl: isoZkpWireImg,
    imageAlt: 'ISO 8583 hexadecimal binary wire conduits alongside zero-knowledge cryptographic verification shield',
    imageCaption: 'Dual Binary ISO 8583 Wire Framing & Zero-Knowledge Cryptographic Attestation',
  },
  {
    page: 17,
    section: 'Core Engine',
    kicker: 'Slide 17 · Privacy-Preserving Compliance',
    title: 'ZK-KYC Compliance Attestations (zk-SNARK)',
    subtitle:
      'Prove cross-border sanctions clearance and KYC compliance mathematically without ever exposing sensitive cardholder PII.',
    bullets: [
      'Automatic Cross-Border Proofs: Cross-border transactions generate a Groth16 BN254-style commitment, nullifier hash, and proof tuple.',
      'Zero PII Exposed (`piiExposed: false`): Verifiers confirm jurisdiction, sanctions screening, and amount tier without seeing names or IDs.',
      'Interactive Proof Verifier Modal: Click any green "ZK-KYC Verified" badge in the Right Inspector or Accounting Ledger to inspect the proof.',
      'Live Mathematical Check: Click "Verify Proof Mathematically" to run pairing, nullifier, commitment, and signal integrity checks via `/api/zkp/verify`.',
    ],
    howToUse: 'Click any "ZK-KYC Verified" badge in the Right Inspector or Ledger table and run live cryptographic verification.',
    flowchart: {
      caption: 'Zero-Knowledge KYC Verification Flow (Zero PII)',
      layout: 'pipeline',
      steps: [
        { code: 'CB', label: 'Cross-Border', detail: 'Origin ≠ Dest', tone: 'cyan' },
        { code: 'PR', label: 'Groth16 Prover', detail: 'Commit + Nullifier', tone: 'violet' },
        { code: 'VF', label: 'Pairing Check', detail: 'POST /api/zkp/verify', tone: 'amber' },
        { code: 'OK', label: 'Verified', detail: 'PII Exposed: False', tone: 'emerald' },
      ],
    },
  },
  {
    page: 18,
    section: 'AI & Risk',
    kicker: 'Slide 18 · Real-Time ML Ensemble',
    title: 'Isolation Forest, XGBoost & SHAP Explainability',
    subtitle:
      'Every transaction receives a calibrated probability score backed by transparent feature-attribution bars—never a black box.',
    bullets: [
      'Dual-Model Ensemble: Blends unsupervised Isolation Forest anomaly detection with supervised XGBoost fraud classification.',
      'SHAP Feature Drivers: Displays signed impact bars for Geo-Distance Delta, Device Velocity, Merchant MCC Risk, and Shared Device Ring.',
      'Bounded Autonomy Arbitration: Automatically routes low-risk payments to SETTLED, medium-risk to 3DS CHALLENGE, and critical risk to ESCROW HOLD or BLOCKED.',
      'Human-in-the-Loop Override: High-value or high-disagreement cases escalate cleanly for analyst review.',
    ],
    howToUse: 'Inspect the "Latest ML & SHAP Ensemble" card inside the Right Inspector to see real-time feature drivers for the active transaction.',
    imageUrl: deepMlPipelineImg,
    imageAlt: 'AegisPay multi-model deep learning, sequence transformer, GraphSAGE, and reinforcement learning pipeline',
    imageCaption: 'End-to-End Financial ML Pipeline: Tabular Ensemble → DNA Transformer → GraphSAGE → Bandit RL',
  },
  {
    page: 19,
    section: 'AI & Risk',
    kicker: 'Slide 19 · Sequential Deep Learning',
    title: 'Transaction DNA Transformer & Attention Heatmap',
    subtitle:
      'Detect behavioral fraud sequences like $1.00 card-testing pings followed by high-value luxury or crypto bursts.',
    bullets: [
      '8-Event Cardholder Window: Tracks timestamps, amounts, Merchant Category Codes (MCC), and device lineage across the last 8 payments.',
      'Sequence Feature Extraction: Computes inter-arrival time entropy, amount acceleration ratios, and probe-to-burst signatures.',
      'Self-Attention Weight Heatmap: Highlights the exact historical transactions (#1 to #8) that triggered the sequence anomaly spike.',
      'Plain-English Rationale: Summarizes why the sequence looks nominal, suspicious, or indicative of adversarial smurfing.',
    ],
    howToUse: 'Scroll down in the Right Inspector to view the live 8-cell Self-Attention Weight Heatmap for any selected transaction.',
    flowchart: {
      caption: 'Sequential Transaction DNA Attention Flow',
      layout: 'pipeline',
      steps: [
        { code: 'T8', label: '8-Tx Window', detail: 'History Timeline', tone: 'cyan' },
        { code: 'FT', label: 'Entropy/Burst', detail: 'Probe Detection', tone: 'amber' },
        { code: 'AT', label: 'Self-Attention', detail: 'Peak Event Weights', tone: 'violet' },
        { code: 'SC', label: 'DNA Verdict', detail: 'Sequence Risk %', tone: 'rose' },
      ],
    },
  },
  {
    page: 20,
    section: 'AI & Risk',
    kicker: 'Slide 20 · Graph Neural Networks',
    title: 'Inductive GraphSAGE 2-Hop Latent Embeddings',
    subtitle:
      'Project live transactions into a 2D latent manifold where legitimate clusters and fraudulent rings separate visually.',
    bullets: [
      '2-Hop Neighborhood Aggregation: Aggregates cardholder, device, IP subnet, and merchant risk vectors without retraining the entire graph.',
      'Interactive 2D Latent Scatter Plot: Legitimate traffic clusters in cyan, step-up anomalies in amber, and collusion rings in crimson.',
      'Zero-Shot Generalization: Scores brand-new cards and merchants immediately based on their 2-hop structural neighbors.',
      'Hover & Zoom Inspection: Hover any plotted point inside Risk & Model Monitor to view exact embedding coordinates and risk class.',
    ],
    howToUse: 'Navigate to "Risk & Model Monitor" in the left rail to interact with the live GraphSAGE 2D Embedding Canvas.',
    imageUrl: deepMlPipelineImg,
    imageAlt: 'Inductive GraphSAGE neighborhood aggregation and deep ML risk architecture',
    imageCaption: 'Inductive 2-Hop Neighborhood Aggregation Separating Benign & Collusion Clusters',
  },
  {
    page: 21,
    section: 'AI & Risk',
    kicker: 'Slide 21 · Adaptive Policy Optimization',
    title: 'Contextual Bandit RL (LinUCB) & Risk Appetite Slider',
    subtitle:
      'Balance maximum fraud loss prevention against customer checkout friction using live reinforcement learning.',
    bullets: [
      '4-Arm LinUCB Contextual Bandit: Dynamically chooses between Approve, 3DS Challenge, Escrow Hold, or Hard Block.',
      'Business Risk Appetite Slider (0–100): Slide left for strict security (minimum fraud) or right for aggressive growth (maximum approvals).',
      'Live Pareto Frontier Chart: Instantly visualizes the tradeoff between Net Retained Revenue ($) and Fraud Loss Prevented ($).',
      'Real-Time Threshold Sync: Adjusting the slider updates operating decision boundaries immediately across the workbench.',
    ],
    howToUse: 'Open "Risk & Model Monitor", drag the Business Risk Appetite slider, and observe the Pareto revenue/fraud curve recalculate live.',
    flowchart: {
      caption: 'LinUCB Reinforcement Learning Decision Loop',
      layout: 'cycle',
      steps: [
        { code: 'CX', label: 'Tx Context', detail: 'Risk + Amount', tone: 'cyan' },
        { code: 'SL', label: 'Risk Slider', detail: 'Appetite 0–100', tone: 'amber' },
        { code: 'UC', label: 'LinUCB Arm', detail: '4 Action Policy', tone: 'violet' },
        { code: 'RW', label: 'Net Reward', detail: 'Rev − Fraud Loss', tone: 'emerald' },
      ],
    },
  },
  {
    page: 22,
    section: 'AI & Risk',
    kicker: 'Slide 22 · Session & Bot Defense',
    title: 'Behavioral Biometrics — Human vs. Scripted Bot Lab',
    subtitle:
      'Distinguish genuine human shoppers from headless Playwright/Puppeteer checkout bots using micro-kinematics.',
    bullets: [
      'Live Interactive Checkout Sensor: Move your mouse across the sandbox card and type naturally to record real pointer curvature and keystroke cadence.',
      'Kinematic Feature Telemetry: Measures velocity variance, path straightness, keystroke dwell time, and inter-key flight entropy.',
      'One-Click Bot Simulation: Trigger a simulated headless bot attack to watch straight-line trajectories and robotic 0 ms typing get flagged instantly.',
      'Real-Time Classification Gauge: Outputs instant Human vs. Automated Bot confidence with clear behavioral explanations.',
    ],
    howToUse: 'Open "Bot & Session Check", type your name in the sandbox card, then click "Simulate Scripted Bot Attack" to compare results.',
    flowchart: {
      caption: 'Behavioral Biometrics Classification Pipeline',
      layout: 'pipeline',
      steps: [
        { code: 'MS', label: 'Mouse Curve', detail: 'Jitter & Velocity', tone: 'cyan' },
        { code: 'KY', label: 'Key Cadence', detail: 'Dwell & Flight ms', tone: 'violet' },
        { code: 'EN', label: 'Entropy Score', detail: 'Human vs Linear', tone: 'amber' },
        { code: 'VR', label: 'Verdict', detail: 'Allow or Block Bot', tone: 'emerald' },
      ],
    },
  },
  {
    page: 23,
    section: 'AI & Risk',
    kicker: 'Slide 23 · Policy Engineering',
    title: 'Natural-Language Rule Builder & 5,000-Event Backtester',
    subtitle:
      'Turn plain-English fraud rules into executable policy ASTs and measure their exact financial impact before deploying.',
    bullets: [
      'Plain-English Policy Compiler: Write rules such as "Escrow hold transactions >= $2,000 on high-risk crypto MCC".',
      'Deterministic 5,000-Event Replay: Tests your compiled policy against 5,000 realistic historical transactions in milliseconds.',
      'Impact Scorecard: Reports exact Caught Fraud ($), False Positive Rate (%), Affected Customers, and Net Dollar Savings.',
      'One-Click Activation: Promote validated rules directly into the live AegisPay arbitration engine.',
    ],
    howToUse: 'Open "Rule Builder", select a preset or type your own rule, click "Compile & Backtest (5,000 Tx)", then activate if satisfied.',
    flowchart: {
      caption: 'Policy-as-Code Compilation & Backtesting Flow',
      layout: 'pipeline',
      steps: [
        { code: 'NL', label: 'English Rule', detail: 'Analyst Prompt', tone: 'cyan' },
        { code: 'AS', label: 'Policy AST', detail: 'Structured Logic', tone: 'violet' },
        { code: '5K', label: '5k Backtest', detail: 'Fraud vs FP Rate', tone: 'amber' },
        { code: 'GO', label: 'Deploy Live', detail: 'Active Guardrail', tone: 'emerald' },
      ],
    },
  },
  {
    page: 24,
    section: 'AI & Risk',
    kicker: 'Slide 24 · Production Model Governance',
    title: 'MLOps PSI Drift Monitor & Shadow Model Promotion',
    subtitle:
      'Keep models reliable under shifting adversarial attacks using SR 11-7 style drift monitoring and safe shadow rollouts.',
    bullets: [
      'Population Stability Index (PSI): Continuously measures feature distribution drift between baseline traffic and live streaming windows.',
      'Automated Drift Alerts: Spikes visibly during Adversarial Smurfing or Collusion Ring attacks so engineers know when to retrain.',
      'Champion vs. Challenger Shadow Scoring: Compares the production model against a candidate challenger model without risking live payments.',
      'Audited Model Promotion: Click "Promote Challenger to Production" to swap models with a timestamped governance log entry.',
    ],
    howToUse: 'Open "Risk & Model Monitor", trigger "Adversarial Smurfing" in Stress Tests, and watch PSI drift rise before promoting the Challenger model.',
    flowchart: {
      caption: 'MLOps Governance & Safe Promotion Lifecycle',
      layout: 'pipeline',
      steps: [
        { code: 'PS', label: 'PSI Monitor', detail: 'Track Feature Drift', tone: 'cyan' },
        { code: 'SH', label: 'Shadow Run', detail: 'Champion vs New', tone: 'violet' },
        { code: 'EV', label: 'AUC / F1 Gate', detail: 'Validate Lift', tone: 'amber' },
        { code: 'PR', label: 'Promote', detail: 'Audited Swap', tone: 'emerald' },
      ],
    },
  },
  {
    page: 25,
    section: 'Operations & Credits',
    kicker: 'Slide 25 · Real-Time SRE Observability',
    title: 'System Telemetry & Live Moving Redis/Kafka Gauges',
    subtitle:
      'Monitor every millisecond of infrastructure health with animated ECharts gauges, latency percentiles, and hardware utilization.',
    bullets: [
      'Genuine Live-Moving Dual Gauge: Redis Idempotency Hit Ratio (%) and Kafka Consumer Lag (msg) react dynamically every tick with smooth needle physics.',
      'p50 / p95 / p99 Latency Curves: Track tail-latency spikes immediately when you inject DDoS or Shard Outage scenarios.',
      '6-Shard Load Heatmap: Inspect write distribution across `shard-pg-01` through `shard-pg-06` in real time.',
      'CPU/GPU Hardware Monitor: Click the top KPI CPU/GPU pill anytime to jump directly to hardware and throughput diagnostics.',
    ],
    howToUse: 'Open "System Telemetry" and trigger a Stress Test to watch the Redis Hit and Kafka Lag needles move genuinely in real time.',
    keyMetrics: [
      { label: 'Update Cadence', value: '1.5s WebSocket' },
      { label: 'Redis Gauge', value: 'Live Rolling Window' },
      { label: 'Kafka Gauge', value: 'Stateful Backlog' },
    ],
    flowchart: {
      caption: 'Live Telemetry Collection Pipeline',
      layout: 'pipeline',
      steps: [
        { code: 'WS', label: 'Stream Tick', detail: 'Every 1,500 ms', tone: 'cyan' },
        { code: 'RD', label: 'Redis Window', detail: 'Live Hit Ratio %', tone: 'emerald' },
        { code: 'KF', label: 'Kafka Queue', detail: 'Lag Integrator', tone: 'violet' },
        { code: 'EC', label: 'ECharts UI', detail: 'Animated Gauges', tone: 'amber' },
      ],
    },
  },
  {
    page: 26,
    section: 'Operations & Credits',
    kicker: 'Slide 26 · Chargeback & Dispute Forensics',
    title: 'Dispute Desk & Multimodal Receipt Inspection',
    subtitle:
      'Automate chargeback evidence collection by cross-checking uploaded merchant receipts against signed ledger telemetry.',
    bullets: [
      'Receipt & Invoice Upload: Drag-and-drop or upload a receipt image (`PNG/JPG`) directly into the Dispute Desk inspector.',
      'Cross-Check Discrepancy Detection: Compares extracted merchant name, line totals, and timestamps against the transaction ledger record.',
      'Signed Rebuttal Dossiers: Generates Visa 10.4 / Mastercard 4837 compliant evidence bundles with cryptographic signature hashes.',
      'Human Override Controls: Analysts can approve, escalate, or override automated dispute recommendations with full audit trails.',
    ],
    howToUse: 'Click "Dispute Desk" from the left rail (or from any transaction in the Right Inspector) to test receipt verification and dossier generation.',
    flowchart: {
      caption: 'Multimodal Dispute Resolution Workflow',
      layout: 'pipeline',
      steps: [
        { code: 'UP', label: 'Upload Receipt', detail: 'PNG / JPG / PDF', tone: 'cyan' },
        { code: 'XC', label: 'Cross-Check', detail: 'Compare Ledger', tone: 'amber' },
        { code: 'PL', label: 'Network Policy', detail: 'Visa / MC Rules', tone: 'violet' },
        { code: 'DS', label: 'Signed Dossier', detail: 'Ready to File', tone: 'emerald' },
      ],
    },
  },
  {
    page: 27,
    section: 'Operations & Credits',
    kicker: 'Slide 27 · Analyst Productivity',
    title: 'Forensics Inspector, What-If Lab & Command Assistant',
    subtitle:
      'Investigate any entity in depth, simulate counterfactual threshold flips, and execute operational tools from one unified side drawer.',
    bullets: [
      'Forensics & What-If Tab: Shows selected node/shard metadata, BFS path tracer, ML/SHAP drivers, ZK-KYC badge, and Transaction DNA heatmap.',
      'Counterfactual Boundary Explorer: Reveals the exact amount or risk change required to flip a transaction between Approve, 3DS, and Block.',
      'Command Assistant Tab: Execute instant analyst tools (`isolateGraphNode`, `runCycleDetection`, `simulateAttackScenario`, `executeEscrowHold`).',
      'Global Cmd+K Search & Time-Travel Bar: Press `Cmd+K` (`Ctrl+K`) to search any ID/name, or pause live mode to scrub historical telemetry.',
    ],
    howToUse: 'Click "Inspector" in the top bar (always open on desktop) and switch between "Forensics & What-If" and "Command Assistant".',
    flowchart: {
      caption: 'Analyst Rapid Response Workflow',
      layout: 'pipeline',
      steps: [
        { code: '⌘K', label: 'Find Entity', detail: 'Search ID / Name', tone: 'cyan' },
        { code: 'IN', label: 'Inspect Risk', detail: 'SHAP + DNA + ZKP', tone: 'violet' },
        { code: 'WI', label: 'What-If Test', detail: 'Flip Boundary', tone: 'amber' },
        { code: 'AC', label: 'Take Action', detail: 'Isolate / Escrow', tone: 'emerald' },
      ],
    },
  },
  {
    page: 28,
    section: 'Operations & Credits',
    kicker: 'Slide 28 · Chaos Engineering & SRE Reporting',
    title: 'Stress & Chaos Lab + Automated SRE Postmortem',
    subtitle:
      'Prove system resilience under live simulated attacks and export complete Markdown incident postmortems with one click.',
    bullets: [
      '6 Chaos Scenarios: Normal Traffic, Collusion Fraud Ring, Card-Testing DDoS, Adversarial Smurfing, Database Shard Outage, and Geo-Velocity Spoofing.',
      'Live Split-Brain Toggle: Sever `S4`/`S5` on demand and watch Raft quorum protect financial consistency.',
      'One-Click SRE Postmortem (.md): Compiles live TPS, latency, Redis/Kafka metrics, Merkle root hash, Raft quorum state, active SCC rings, and remediation steps.',
      'Instant Timestamped Download: Saves `aegispay-sre-postmortem-YYYY-MM-DD....md` straight to your computer for incident review.',
    ],
    howToUse: 'Click "Stress Tests" in the top bar, activate any attack or Network Partition, then click "Export Incident Postmortem (.md)".',
    imageUrl: raftSplitBrainImg,
    imageAlt: 'Split-brain chaos simulation isolating minority shards while majority Raft quorum remains operational',
    imageCaption: 'Live Chaos Injection Paired with Automated Cryptographic SRE Postmortem Exports',
  },
  {
    page: 29,
    section: 'Operations & Credits',
    kicker: 'Slide 29 · 3-Minute Demo Playbook',
    title: 'Complete Reviewer & Faculty Demo Flowchart',
    subtitle:
      'Follow this 5-step guided tour to showcase every major engineering highlight of AegisPay cleanly in under 3 minutes.',
    bullets: [
      'Step 1 (Login & Network): Sign in (`001`/`001`), inspect the 2D Fraud Ring graph, then switch to 3D Shard Vault.',
      'Step 2 (Split-Brain & Ledger): Click "Simulate Network Partition" in 3D view, then open "Accounting Ledger" to verify 4/6 Raft Quorum + Balanced ACID Invariant.',
      'Step 3 (Protocol & Privacy): Open "ISO 8583 Wire" in the footer for raw hex frames, then click any "ZK-KYC Verified" badge to run mathematical verification.',
      'Step 4 (ML & Telemetry): Explore "Risk & Model Monitor", "Bot & Session Check", "System Telemetry" moving gauges, and export an SRE Postmortem.',
    ],
    howToUse: 'Use this checklist during live college presentations, technical interviews, or architecture reviews.',
    flowchart: {
      caption: '5-Step Live Demo & Evaluation Flowchart',
      layout: 'pipeline',
      steps: [
        { code: '01', label: 'Sign In', detail: 'ID 001 / Pass 001', tone: 'cyan' },
        { code: '02', label: '2D & 3D', detail: 'Rings + Split-Brain', tone: 'rose' },
        { code: '03', label: 'ISO & ZKP', detail: 'Hex + Groth16', tone: 'violet' },
        { code: '04', label: 'AI & Bots', detail: 'ML + Rules + Bio', tone: 'amber' },
        { code: '05', label: 'SRE Report', detail: 'Export Postmortem', tone: 'emerald' },
      ],
    },
  },
  {
    page: 30,
    section: 'Operations & Credits',
    kicker: 'Slide 30 · Project Attribution & Closing',
    title: 'Made by Ankur Upadhyay',
    subtitle:
      'Thank you for exploring AegisPay — an end-to-end distributed payment gateway, double-entry ledger, and real-time fraud defense platform.',
    bullets: [
      'Project Author & Architect: Ankur Upadhyay.',
      'Core Engineering Stack: TypeScript, Express, WebSockets, Vite, Three.js WebGL, ECharts, Graph Forensics, ISO 8583, and Groth16 ZK-KYC.',
      'Verified Quality: 26/26 automated unit tests passing across distributed primitives, ACID invariants, deep ML, and banking wire protocols.',
      'Download this entire 30-page presentation anytime as a native PowerPoint (.pptx) or PDF (.pdf) directly from the AegisPay Home Page.',
    ],
    howToUse: 'Click "Sign In to Open Dashboards" above to experience AegisPay live, or download the 30-page User Manual in PPTX or PDF format.',
    keyMetrics: [
      { label: 'Created By', value: 'Ankur Upadhyay' },
      { label: 'Platform', value: 'AegisPay Suite' },
      { label: 'Manual Format', value: '30-Page PPTX & PDF' },
    ],
    imageUrl: archBlueprintImg,
    imageAlt: 'AegisPay closing architecture artwork — Made by Ankur Upadhyay',
    imageCaption: 'AegisPay Institutional Payment & Risk Platform — Made by Ankur Upadhyay',
    isClosingSlide: true,
  },
];

const DARK_TONE_PALETTE: Record<
  FlowchartStep['tone'],
  { stroke: string; fill: string; text: string; badge: string; title: string }
> = {
  cyan: {
    stroke: '#22D3EE',
    fill: '#0A1926',
    text: '#BAE6FD',
    badge: '#22D3EE',
    title: '#F8FAFC',
  },
  emerald: {
    stroke: '#10B981',
    fill: '#081D18',
    text: '#A7F3D0',
    badge: '#34D399',
    title: '#F8FAFC',
  },
  violet: {
    stroke: '#8B5CF6',
    fill: '#151029',
    text: '#DDD6FE',
    badge: '#A78BFA',
    title: '#F8FAFC',
  },
  amber: {
    stroke: '#D99B26',
    fill: '#21180A',
    text: '#FDE68A',
    badge: '#FBBF24',
    title: '#F8FAFC',
  },
  rose: {
    stroke: '#F43F5E',
    fill: '#240D14',
    text: '#FECDD3',
    badge: '#FB7185',
    title: '#F8FAFC',
  },
};

const IVORY_TONE_PALETTE: Record<
  FlowchartStep['tone'],
  { stroke: string; fill: string; text: string; badge: string; title: string }
> = {
  cyan: {
    stroke: '#0284C7',
    fill: '#F0F9FF',
    text: '#0369A1',
    badge: '#0284C7',
    title: '#0F172A',
  },
  emerald: {
    stroke: '#059669',
    fill: '#ECFDF5',
    text: '#047857',
    badge: '#059669',
    title: '#0F172A',
  },
  violet: {
    stroke: '#4F46E5',
    fill: '#EEF2FF',
    text: '#4338CA',
    badge: '#4F46E5',
    title: '#0F172A',
  },
  amber: {
    stroke: '#B45309',
    fill: '#FFFBEB',
    text: '#92400E',
    badge: '#B45309',
    title: '#0F172A',
  },
  rose: {
    stroke: '#BE123C',
    fill: '#FFF1F2',
    text: '#9F1239',
    badge: '#BE123C',
    title: '#0F172A',
  },
};

function escSvg(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * Renders an executive 16:9 vector flowchart matching either Obsidian Executive or Boardroom Ivory theme.
 */
export function renderSlideFlowchartSvg(
  spec: FlowchartSpec,
  theme: SlideTemplateTheme = 'obsidian',
): string {
  const isIvory = theme === 'ivory';
  const palette = isIvory ? IVORY_TONE_PALETTE : DARK_TONE_PALETTE;
  const bg = isIvory ? '#FFFFFF' : '#070C16';
  const gridStroke = isIvory ? 'rgba(15,23,42,0.06)' : 'rgba(148,163,184,0.07)';
  const captionColor = isIvory ? '#475569' : '#94A3B8';
  const subColor = isIvory ? '#64748B' : '#64748B';
  const arrowColor = isIvory ? '#0284C7' : '#22D3EE';
  const ruleColor = isIvory ? 'rgba(15,23,42,0.12)' : 'rgba(148,163,184,0.18)';
  const uid = `${theme}-${spec.layout}-${spec.steps.length}`;

  const steps = spec.steps;
  const n = steps.length;
  const W = 640;
  const H = 360;

  if (spec.layout === 'cycle' && n === 4) {
    const coords = [
      { x: 64, y: 68 },
      { x: 356, y: 68 },
      { x: 356, y: 206 },
      { x: 64, y: 206 },
    ];
    const bw = 220;
    const bh = 86;

    const boxes = steps
      .map((s, idx) => {
        const c = coords[idx];
        const pal = palette[s.tone];
        return `
          <g>
            <rect x="${c.x}" y="${c.y}" width="${bw}" height="${bh}" rx="10" fill="${pal.fill}" stroke="${pal.stroke}" stroke-width="1.5" />
            <rect x="${c.x + 12}" y="${c.y + 13}" width="32" height="20" rx="4" fill="${pal.stroke}" fill-opacity="${isIvory ? '0.12' : '0.18'}" stroke="${pal.stroke}" stroke-opacity="0.55" stroke-width="1" />
            <text x="${c.x + 28}" y="${c.y + 27}" text-anchor="middle" fill="${pal.badge}" font-family="JetBrains Mono, monospace" font-size="10.5" font-weight="700">${escSvg(s.code)}</text>
            <text x="${c.x + 54}" y="${c.y + 28}" fill="${pal.title}" font-family="Inter, sans-serif" font-size="13.5" font-weight="700">${escSvg(s.label)}</text>
            <text x="${c.x + 14}" y="${c.y + 60}" fill="${pal.text}" font-family="JetBrains Mono, monospace" font-size="11">${escSvg(s.detail)}</text>
          </g>`;
      })
      .join('');

    return `
      <svg viewBox="0 0 ${W} ${H}" class="w-full h-full block" role="img" aria-label="${escSvg(spec.caption)}">
        <defs>
          <marker id="arr-${uid}" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
            <path d="M 0 1 L 9 5 L 0 9 z" fill="${arrowColor}" />
          </marker>
          <pattern id="grid-${uid}" width="24" height="24" patternUnits="userSpaceOnUse">
            <path d="M 24 0 L 0 0 0 24" fill="none" stroke="${gridStroke}" stroke-width="1" />
          </pattern>
        </defs>
        <rect width="${W}" height="${H}" rx="10" fill="${bg}" />
        <rect width="${W}" height="${H}" rx="10" fill="url(#grid-${uid})" />
        <text x="24" y="34" fill="${captionColor}" font-family="JetBrains Mono, monospace" font-size="10.5" font-weight="600" letter-spacing="1.1">${escSvg(spec.caption.toUpperCase())}</text>
        <line x1="24" y1="46" x2="${W - 24}" y2="46" stroke="${ruleColor}" stroke-width="1" />
        <line x1="284" y1="111" x2="350" y2="111" stroke="${arrowColor}" stroke-width="1.8" marker-end="url(#arr-${uid})" />
        <line x1="466" y1="154" x2="466" y2="200" stroke="${arrowColor}" stroke-width="1.8" marker-end="url(#arr-${uid})" />
        <line x1="356" y1="249" x2="290" y2="249" stroke="${arrowColor}" stroke-width="1.8" marker-end="url(#arr-${uid})" />
        <line x1="174" y1="206" x2="174" y2="160" stroke="${arrowColor}" stroke-width="1.8" marker-end="url(#arr-${uid})" />
        ${boxes}
        <text x="320" y="334" text-anchor="middle" fill="${subColor}" font-family="JetBrains Mono, monospace" font-size="10">Continuous Real-Time Feedback &amp; Verification Loop · AegisPay</text>
      </svg>`;
  }

  if (spec.layout === 'branch' && n === 4) {
    const targets = [
      { x: 350, y: 58 },
      { x: 350, y: 128 },
      { x: 350, y: 198 },
      { x: 350, y: 268 },
    ];
    const bw = 248;
    const bh = 56;

    const nodes = steps
      .map((s, idx) => {
        const t = targets[idx];
        const pal = palette[s.tone];
        const midY = t.y + bh / 2;
        return `
          <path d="M 230 186 C 285 186, 290 ${midY}, 344 ${midY}" fill="none" stroke="${pal.stroke}" stroke-opacity="0.8" stroke-width="1.8" marker-end="url(#arr-${uid})" />
          <rect x="${t.x}" y="${t.y}" width="${bw}" height="${bh}" rx="8" fill="${pal.fill}" stroke="${pal.stroke}" stroke-width="1.4" />
          <text x="${t.x + 14}" y="${t.y + 24}" fill="${pal.title}" font-family="Inter, sans-serif" font-size="12.5" font-weight="700">${escSvg(s.code)} · ${escSvg(s.label)}</text>
          <text x="${t.x + 14}" y="${t.y + 43}" fill="${pal.text}" font-family="JetBrains Mono, monospace" font-size="10.5">${escSvg(s.detail)}</text>`;
      })
      .join('');

    return `
      <svg viewBox="0 0 ${W} ${H}" class="w-full h-full block" role="img" aria-label="${escSvg(spec.caption)}">
        <defs>
          <marker id="arr-${uid}" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
            <path d="M 0 1 L 9 5 L 0 9 z" fill="${arrowColor}" />
          </marker>
          <pattern id="grid-${uid}" width="24" height="24" patternUnits="userSpaceOnUse">
            <path d="M 24 0 L 0 0 0 24" fill="none" stroke="${gridStroke}" stroke-width="1" />
          </pattern>
        </defs>
        <rect width="${W}" height="${H}" rx="10" fill="${bg}" />
        <rect width="${W}" height="${H}" rx="10" fill="url(#grid-${uid})" />
        <text x="24" y="34" fill="${captionColor}" font-family="JetBrains Mono, monospace" font-size="10.5" font-weight="600" letter-spacing="1.1">${escSvg(spec.caption.toUpperCase())}</text>
        <line x1="24" y1="46" x2="${W - 24}" y2="46" stroke="${ruleColor}" stroke-width="1" />
        <rect x="40" y="140" width="190" height="92" rx="10" fill="${isIvory ? '#0F172A' : '#0A1926'}" stroke="${arrowColor}" stroke-width="1.6" />
        <text x="135" y="178" text-anchor="middle" fill="${isIvory ? '#38BDF8' : '#22D3EE'}" font-family="JetBrains Mono, monospace" font-size="12" font-weight="700">AEGISPAY CORE</text>
        <text x="135" y="200" text-anchor="middle" fill="#E2E8F0" font-family="Inter, sans-serif" font-size="11.5">Adaptive Shell Engine</text>
        ${nodes}
      </svg>`;
  }

  const padX = 24;
  const gap = 16;
  const bw = Math.floor((W - padX * 2 - gap * (n - 1)) / n);
  const bh = 156;
  const topY = 102;

  const boxes = steps
    .map((s, idx) => {
      const x = padX + idx * (bw + gap);
      const pal = palette[s.tone];
      const arrow =
        idx < n - 1
          ? `<line x1="${x + bw + 2}" y1="${topY + bh / 2}" x2="${x + bw + gap - 4}" y2="${topY + bh / 2}" stroke="${arrowColor}" stroke-width="1.8" marker-end="url(#arr-${uid})" />`
          : '';
      return `
        <g>
          <rect x="${x}" y="${topY}" width="${bw}" height="${bh}" rx="10" fill="${pal.fill}" stroke="${pal.stroke}" stroke-width="1.5" />
          <rect x="${x + 8}" y="${topY + 12}" width="34" height="20" rx="4" fill="${pal.stroke}" fill-opacity="${isIvory ? '0.12' : '0.18'}" stroke="${pal.stroke}" stroke-opacity="0.55" stroke-width="1" />
          <text x="${x + 25}" y="${topY + 26}" text-anchor="middle" fill="${pal.badge}" font-family="JetBrains Mono, monospace" font-size="10.5" font-weight="700">${escSvg(s.code)}</text>
          <text x="${x + 8}" y="${topY + 62}" fill="${pal.title}" font-family="Inter, sans-serif" font-size="${n >= 5 ? 11.5 : 13.5}" font-weight="700">${escSvg(s.label)}</text>
          <line x1="${x + 8}" y1="${topY + 76}" x2="${x + bw - 8}" y2="${topY + 76}" stroke="${pal.stroke}" stroke-opacity="0.28" stroke-width="1" />
          <text x="${x + 8}" y="${topY + 103}" fill="${pal.text}" font-family="JetBrains Mono, monospace" font-size="${n >= 5 ? 8.6 : 10.6}">${escSvg(s.detail)}</text>
          <text x="${x + 8}" y="${topY + 136}" fill="${subColor}" font-family="JetBrains Mono, monospace" font-size="9.5">STAGE 0${idx + 1}</text>
        </g>
        ${arrow}`;
    })
    .join('');

  return `
    <svg viewBox="0 0 ${W} ${H}" class="w-full h-full block" role="img" aria-label="${escSvg(spec.caption)}">
      <defs>
        <marker id="arr-${uid}" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
          <path d="M 0 1 L 9 5 L 0 9 z" fill="${arrowColor}" />
        </marker>
        <pattern id="grid-${uid}" width="24" height="24" patternUnits="userSpaceOnUse">
          <path d="M 24 0 L 0 0 0 24" fill="none" stroke="${gridStroke}" stroke-width="1" />
        </pattern>
      </defs>
      <rect width="${W}" height="${H}" rx="10" fill="${bg}" />
      <rect width="${W}" height="${H}" rx="10" fill="url(#grid-${uid})" />
      <text x="24" y="36" fill="${captionColor}" font-family="JetBrains Mono, monospace" font-size="10.5" font-weight="600" letter-spacing="1.1">${escSvg(spec.caption.toUpperCase())}</text>
      <line x1="24" y1="48" x2="${W - 24}" y2="48" stroke="${ruleColor}" stroke-width="1" />
      ${boxes}
      <text x="${W / 2}" y="314" text-anchor="middle" fill="${subColor}" font-family="JetBrains Mono, monospace" font-size="10">AegisPay Architecture Flowchart · Deterministic Execution Pipeline</text>
    </svg>`;
}
