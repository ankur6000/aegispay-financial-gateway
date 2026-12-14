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
  | '3D Defense & Math'
  | 'Operations & Credits'
  | 'Distributed Core & DST';

export type SlideTemplateTheme = 'obsidian' | 'ivory';
export type SlideLayoutKind = 'cover' | 'divider' | 'visual' | 'flowchart' | 'closing';

export function getSlideLayoutKind(slide: ManualSlide): SlideLayoutKind {
  if (slide.page === 1) return 'cover';
  if (slide.isClosingSlide || slide.page === 70) return 'closing';
  if ([5, 9, 23, 36, 52, 60].includes(slide.page)) {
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
    case '3D Defense & Math':
      return '04';
    case 'Operations & Credits':
      return '05';
    case 'Distributed Core & DST':
      return '06';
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
  // ===========================================================================
  // CHAPTER 00: OVERVIEW (Slides 01 – 04)
  // ===========================================================================
  {
    page: 1,
    section: 'Overview',
    kicker: 'Slide 01 · Official User Manual & System Presentation',
    title: 'AegisPay — Safe Rupee Payment, ACID Ledger & 3D Fraud Defense Suite',
    subtitle:
      'An end-to-end payment platform combining high-speed Rupee (₹) routing, balanced double-entry accounting, 3D live hacker defense with instant Bank refunds, and 5 real-time mathematical security engines.',
    bullets: [
      'Live Rupee (₹) payment streaming over WebSockets with sub-35 ms authorization speed and full retry protection.',
      'Mathematically balanced Double-Entry Accounting Ledger guarded by an append-only SHA-256 Merkle chain.',
      '3D Live Hacker Defense Arena with Customer Card, Safety Shield Wall, 5-second alarm, Safe Bank lock & 100% Bank refund.',
      'Complete 70-page presentation & downloadable User Manual (PPTX / PDF) + 10-Minute HD Demo Tour — Made by Ankur Upadhyay.',
    ],
    howToUse:
      'Use Next/Previous buttons, arrow keys, or the slide dropdown to explore all 70 pages—or download the full deck as PPTX or PDF.',
    keyMetrics: [
      { label: 'Presentation Length', value: '70 Slides' },
      { label: 'Tour Video Length', value: '10 Minutes (HD)' },
      { label: 'Demo Login', value: 'ID: 001 / Pass: 001' },
    ],
    imageUrl: archBlueprintImg,
    imageAlt: 'AegisPay institutional distributed payment gateway architecture blueprint',
    imageCaption: 'AegisPay Full-Stack Rupee Payment, Ledger & 3D Cyber Defense Architecture',
  },
  {
    page: 2,
    section: 'Overview',
    kicker: 'Slide 02 · Executive Vision & Real-World Problems Solved',
    title: 'Why AegisPay Exists & Core Problems Solved',
    subtitle:
      'Digital payment systems face constant threats: duplicate network charges, card-testing bots, organized money-laundering rings, server split-brains, and cross-border privacy rules.',
    bullets: [
      'Zero Double-Debit Guarantee: Unique Idempotency keys and ACID double-entry journal rows ensure Money In === Money Out always.',
      '3D Hacker Interception & Instant Refunds: Detects cyber attacks mid-flight, rings a 5-second alarm, locks funds in the Safe Bank, and refunds 100% back to the customer.',
      'Multi-Layer Fraud Intelligence: Unites ML ensembles, 8-event DNA attention, Tarjan scam-ring cycles, Ricci curvature, FFT botnet sonar, and Pearl causality.',
      'Free-Plan Smart AI Consensus: Automatically discovers allowed Groq and Gemini models on the backend and reads PDF, DOCX, XLSX, CSV, and receipt images cleanly.',
    ],
    howToUse: 'Share this slide with reviewers or faculty to explain every practical fraud and banking reliability problem solved in AegisPay.',
    flowchart: {
      caption: 'Five Pillars of AegisPay Payment Safety',
      layout: 'pipeline',
      steps: [
        { code: 'P1', label: 'Fast Ingress', detail: 'Snowflake + Redis', tone: 'cyan' },
        { code: 'P2', label: 'AI & Math', detail: 'ML + 5 Lab Engines', tone: 'violet' },
        { code: 'P3', label: '3D Shield', detail: 'Wall + 5s Bank Lock', tone: 'rose' },
        { code: 'P4', label: 'Safe Shards', detail: '6-Shard Raft Ring', tone: 'amber' },
        { code: 'P5', label: 'Audit Proof', detail: 'ACID + Merkle + ZKP', tone: 'emerald' },
      ],
    },
  },
  {
    page: 3,
    section: 'Overview',
    kicker: 'Slide 03 · High-Level System Architecture',
    title: 'Unified Full-Stack Architecture Blueprint',
    subtitle:
      'AegisPay pairs a deterministic TypeScript + Express + WebSocket engine with real-time HTML5 Canvas, Three.js WebGL 3D scenes, and ECharts dashboards.',
    bullets: [
      'Backend Engine (server.ts): Serves REST APIs (/api/*), Threat Intel feeds, AI Auto-Selector routes, and broadcasts live snapshots every 1.5s via /ws/telemetry.',
      'Core Security Engines (src/engine/): Runs Snowflake IDs, Consistent Hashing, ACID Rupee Ledger, ISO 8583 wire frames, ZK-KYC, and 5 Frontier Math engines.',
      'Interactive 2D & 3D UI (src/ui/ & src/xr/): Renders 60 FPS force graphs, 3D Hacker Defense movie arena, 3D Shard Vault, and live gauges.',
      'Safe JSON API Boundary: Returns strict JSON responses on all /api/* routes so HTML fallback errors never leak to the screen.',
    ],
    howToUse: 'Inspect the architectural tiers to trace how browser actions invoke real server-side payment and mathematical safety engines.',
    imageUrl: archBlueprintImg,
    imageAlt: 'AegisPay system architecture layers from edge gateway to ledger and AI engines',
    imageCaption: 'End-to-End Request Ingress, Consensus Shards, ML Risk, 3D Defense & WebSocket UI',
  },
  {
    page: 4,
    section: 'Overview',
    kicker: 'Slide 04 · Clear Language & Rupee Standardization',
    title: 'Human-Friendly Plain English & Rupee (₹) Design',
    subtitle:
      'Complex banking and mathematical security tools are translated into clear Indian Rupee (₹) amounts and everyday language anyone can understand.',
    bullets: [
      '100% Indian Rupee (₹) Formatting: Every transaction, saved amount, ledger balance, rule backtest, and 3D refund arc uses clean en-IN Rupee formatting (₹1,25,000).',
      'Plain-English Navigation & Labels: Tabs use clear labels like Payment Map, Smart Risk Check, Safety Rules, Money Records, and Live Hacker Defense.',
      'Zero Technical Error Leaks: Internal provider errors are hidden; backend AI auto-selection quietly delivers clean plain-English answers.',
      'Synchronized Documentation: Both the 70-slide presentation and the 10-minute website tour explain every feature in straightforward steps.',
    ],
    howToUse: 'Notice how both non-technical reviewers and senior engineers can understand KPIs, alerts, and 3D animations immediately.',
    keyMetrics: [
      { label: 'Currency Standard', value: 'INR (₹) en-IN' },
      { label: 'UI Language', value: 'Plain English' },
      { label: 'Design Aesthetic', value: 'Obsidian #05070B' },
    ],
    flowchart: {
      caption: 'Human-First Financial Clarity Flow',
      layout: 'pipeline',
      steps: [
        { code: '₹', label: 'Rupee Format', detail: 'en-IN Locale Totals', tone: 'emerald' },
        { code: 'AA', label: 'Plain Copy', detail: 'Clear Labels & Alerts', tone: 'cyan' },
        { code: '3D', label: 'Visual Story', detail: 'Customer -> Bank Arc', tone: 'violet' },
        { code: 'OK', label: 'Zero Jargon', detail: 'Clean Final Answers', tone: 'amber' },
      ],
    },
  },

  // ===========================================================================
  // CHAPTER 01: START & SETUP (Slides 05 – 08)
  // ===========================================================================
  {
    page: 5,
    section: 'Start & Setup',
    kicker: 'Slide 05 · Chapter 01 — Getting Started',
    title: 'How to Launch AegisPay Locally in 60 Seconds',
    subtitle:
      'Boot the entire full-stack server, 3D rendering engine, and AI workspace on localhost port 3000 with one command.',
    bullets: [
      'Step 1 — Verify Runtime: Confirm Node.js v20+ (`node -v`) and project dependencies are available in the workspace.',
      'Step 2 — Install Packages: Run `npm install` to set up Express, Vite, Three.js, ECharts, and TypeScript tooling.',
      'Step 3 — Launch Unified Server: Run `npm run dev` to start both the REST/WebSocket backend and frontend bundle on port 3000.',
      'Step 4 — Configure Optional AI Keys: Add `GEMINI_API_KEY` or `GROQ_API_KEY` on the server; deterministic fallbacks work even offline.',
    ],
    howToUse: 'Run `npm run lint`, `npm run build`, and `npx tsx --test src/engine/*.test.ts src/ui/*.test.ts src/services/*.test.ts` to verify all 40 tests.',
    flowchart: {
      caption: '4-Step Local Application Launch Flowchart',
      layout: 'pipeline',
      steps: [
        { code: '01', label: 'Open Folder', detail: 'Check Node v20+', tone: 'cyan' },
        { code: '02', label: 'npm install', detail: 'Restore Packages', tone: 'violet' },
        { code: '03', label: 'npm run dev', detail: 'Boot Port 3000', tone: 'amber' },
        { code: '04', label: 'Open Browser', detail: 'localhost:3000', tone: 'emerald' },
      ],
    },
  },
  {
    page: 6,
    section: 'Start & Setup',
    kicker: 'Slide 06 · Analyst Access & Authentication Gate',
    title: 'Sign In Gate & One-Click Demo Unlock (001 / 001)',
    subtitle:
      'Every live operational dashboard is protected behind an authentication screen with quick demo credentials for fast evaluation.',
    bullets: [
      'Click "Sign In" in the top bar or "Sign In to Open Dashboards" on the landing page to open the analyst login modal.',
      'Click "Fill Demo Credentials" or type User ID `001` and Password `001`, then submit to authenticate via `POST /api/auth/login`.',
      'Upon sign-in, all 12 tabs unlock, the WebSocket live payment stream connects, and the 5-second Web Audio alarm system arms on user interaction.',
      'Click "Sign Out" in the top right at any moment to revoke the session token cleanly and return to the landing overview.',
    ],
    howToUse: 'Use ID `001` and Password `001` shown directly on the landing page to unlock the full workbench.',
    keyMetrics: [
      { label: 'Demo User ID', value: '001' },
      { label: 'Demo Password', value: '001' },
      { label: 'Unlocked Tabs', value: '12 Workspaces' },
    ],
    flowchart: {
      caption: 'Authentication Gate & Session Unlock Flow',
      layout: 'pipeline',
      steps: [
        { code: '01', label: 'Home Gate', detail: 'Click Sign In', tone: 'cyan' },
        { code: '02', label: 'Fill 001/001', detail: 'Demo Credentials', tone: 'amber' },
        { code: '03', label: 'Token Check', detail: 'POST /api/auth/login', tone: 'violet' },
        { code: '04', label: 'Workspace', detail: 'All 12 Tabs Live', tone: 'emerald' },
      ],
    },
  },
  {
    page: 7,
    section: 'Start & Setup',
    kicker: 'Slide 07 · Cross-Device Workspace Preview',
    title: 'Desktop, Tablet, iPad, iPhone & Mobile Modes',
    subtitle:
      'Switch viewport form factors live from the top bar so faculty and reviewers can verify responsive engineering without leaving Desktop.',
    bullets: [
      'Desktop Mode (Full Width): Shows the 3-column workbench—Left Navigation Rail, Center Interactive Canvas, and Right Forensics Drawer.',
      'Tablet (1024px) & iPad (820px): Adapts panels into crisp drawer overlays with a horizontally scrollable Rupee KPI header bar.',
      'iPhone (390px) & Mobile (375px): Touch-first layout with compact hamburger menu, quick Stress/Search actions, and responsive charts.',
      'Automatic Canvas Resize: Every 2D force graph, Three.js 3D scene, and ECharts gauge recalculates dimensions cleanly on device switch.',
    ],
    howToUse: 'Pick Desktop, Tablet, iPad, iPhone, or Mobile from the top bar dropdown to inspect every dashboard at that screen width.',
    flowchart: {
      caption: 'Responsive Device Preview Adaptation',
      layout: 'branch',
      steps: [
        { code: 'DT', label: 'Desktop Full', detail: '3-Pane Command Grid', tone: 'cyan' },
        { code: 'TB', label: 'Tablet / iPad', detail: '820–1024px Drawers', tone: 'violet' },
        { code: 'MB', label: 'iPhone / Mobile', detail: '375–390px Compact', tone: 'emerald' },
        { code: 'XR', label: 'WebXR Headset', detail: 'Spatial 3D Preview', tone: 'amber' },
      ],
    },
  },
  {
    page: 8,
    section: 'Start & Setup',
    kicker: 'Slide 08 · 10-Minute Tour Video & 70-Page Deck Controls',
    title: 'Built-In 10-Minute Full Feature Tour & Interactive Manual',
    subtitle:
      'Everything needed to learn or present AegisPay lives right on the Home Page—an HD 10-minute video tour with 14 chapter jumps and this 70-slide deck.',
    bullets: [
      '10-Minute Website Tour MP4: Real browser walkthrough covering Home, 2D/3D Network, Hacker Defense + 5s Alarm, Frontier Math Lab, ML, Ledger, Disputes, AI Lookup, and the Distributed Core & DST Lab.',
      '14 Clickable Chapter Buttons: Jump straight to any timestamp from `0:00` to `9:00` or click "Download Video (.mp4)" for offline playback.',
      'Dual-Theme 70-Slide Viewer: Switch between Dark Executive and Light Boardroom themes right inside the browser.',
      'Native PPTX & PDF Download: Export all 70 slides including vector flowcharts and exhibit images in a single click.',
    ],
    howToUse: 'Click "Watch Video" for the 10-minute guided tour, or open "Download User Manual (PPT / PDF)" to save the 70-slide deck.',
    keyMetrics: [
      { label: 'Tour Duration', value: '10:00 (600s HD)' },
      { label: 'Video Chapters', value: '14 Direct Jumps' },
      { label: 'Export Formats', value: 'PPTX & PDF (70p)' },
    ],
    flowchart: {
      caption: 'Reviewer Self-Service Learning Experience',
      layout: 'pipeline',
      steps: [
        { code: 'HD', label: '10-Min Tour', detail: '14 Feature Chapters', tone: 'cyan' },
        { code: '70', label: '70-Slide Deck', detail: 'Interactive Viewer', tone: 'violet' },
        { code: 'TH', label: 'Dark / Light', detail: 'Live Theme Swap', tone: 'amber' },
        { code: 'DL', label: 'Export File', detail: 'MP4, PPTX & PDF', tone: 'emerald' },
      ],
    },
  },

  // ===========================================================================
  // CHAPTER 02: CORE ENGINE (Slides 09 – 22)
  // ===========================================================================
  {
    page: 9,
    section: 'Core Engine',
    kicker: 'Slide 09 · Chapter 02 — Core Payment Infrastructure',
    title: 'End-to-End Transaction Lifecycle (Millisecond Pipeline)',
    subtitle:
      'Trace every single Rupee (₹) payment from initial card tap through rate checks, shard routing, fraud scoring, wire encoding, and balanced ledger commit.',
    bullets: [
      'Stage 1 — Edge Gate: Assigns a monotonic 64-bit Snowflake ID, checks Hybrid Rate Limiter quotas, and verifies Redis Idempotency-Key cache.',
      'Stage 2 — Consistent Hash Routing: Computes FNV-1a ring hash over cardholder + merchant to route deterministically to Shards S0–S5.',
      'Stage 3 — Risk & Graph Intelligence: Scores tabular ML, 8-event DNA, GraphSAGE, Tarjan scam cycles, and active Safety Rules.',
      'Stage 4 — Protocol & Balanced Commit: Formats ISO 8583 MTI 0200/0210 wire frames, attaches Groth16 ZK-KYC proof, and seals an ACID Merkle entry.',
    ],
    howToUse: 'Watch live payments traverse this exact pipeline in the Top KPI Strip, Bottom Replay Ticker, and Right Inspector every 1.5 seconds.',
    flowchart: {
      caption: '5-Stage Live Transaction Processing Pipeline',
      layout: 'pipeline',
      steps: [
        { code: '01', label: 'Edge & ID', detail: 'Snowflake + Redis', tone: 'cyan' },
        { code: '02', label: 'Shard Ring', detail: 'FNV-1a S0–S5', tone: 'amber' },
        { code: '03', label: 'AI & Math', detail: 'ML + DNA + SCC', tone: 'violet' },
        { code: '04', label: 'Wire & ZKP', detail: 'ISO + Groth16', tone: 'rose' },
        { code: '05', label: 'ACID Seal', detail: 'Merkle Ledger', tone: 'emerald' },
      ],
    },
  },
  {
    page: 10,
    section: 'Core Engine',
    kicker: 'Slide 10 · Edge Protection & Deduplication',
    title: '64-Bit Snowflake IDs, Hybrid Rate Limiter & Redis Cache',
    subtitle:
      'Stop duplicate charges during flaky mobile networks and absorb automated floods before database locks are ever acquired.',
    bullets: [
      'Time-Sorted 64-Bit Snowflake IDs: Encodes millisecond epoch timestamp, datacenter ID, worker node ID, and per-ms sequence counter.',
      'Token Bucket + Sliding Window Limiter: Smooths normal checkout bursts while blocking abusive high-frequency BIN/card probing.',
      'Redis Idempotency Cache: Stores committed responses by `Idempotency-Key`, returning HTTP 200 `X-Idempotent-Replay: true` with zero duplicate debits.',
      'Snowflake Bit-Field Decoder: Inspect exact timestamp, datacenter, shard worker, and sequence bits inside System Health.',
    ],
    howToUse: 'Open "System Health" and click any transaction Snowflake ID to inspect its decoded 64-bit layout live.',
    keyMetrics: [
      { label: 'ID Width', value: '64-Bit Monotonic' },
      { label: 'Retry Safety', value: 'Zero Double-Debit' },
      { label: 'Edge Budget', value: '< 1.2 ms' },
    ],
    flowchart: {
      caption: 'Edge Ingress Guardrail Decision Flow',
      layout: 'pipeline',
      steps: [
        { code: 'ID', label: 'Snowflake', detail: 'Mint 64-bit ID', tone: 'cyan' },
        { code: 'RL', label: 'Rate Limit', detail: 'Token + Window', tone: 'amber' },
        { code: 'RC', label: 'Redis Cache', detail: 'Idempotent Hit?', tone: 'violet' },
        { code: 'OK', label: 'Safe Pass', detail: 'Zero Double-Pay', tone: 'emerald' },
      ],
    },
  },
  {
    page: 11,
    section: 'Core Engine',
    kicker: 'Slide 11 · Horizontal Database Scaling',
    title: 'Consistent Hashing & 6-Shard Storage Ring (S0–S5)',
    subtitle:
      'Spread transaction writes smoothly across six partitioned PostgreSQL shard nodes (`shard-pg-01` to `shard-pg-06`) with automatic failover.',
    bullets: [
      'Virtual Node FNV-1a Ring: Maps each shard across multiple ring angles so hotspot merchants never overwhelm one database server.',
      'Deterministic Routing: Every cardholder + merchant pair maps consistently to its owning shard while maintaining causal ordering.',
      'Automatic Clockwise Failover: When a shard goes offline during a Shard Outage stress test, traffic immediately fails over to the next healthy node.',
      'Interactive 3D & Heatmap Views: Inspect every shard as glowing 3D towers (`S0`–`S5`) or live load bars in System Health.',
    ],
    howToUse: 'Switch to "3D Bank & Servers" (or "3D Shard Vault") and click `S0`–`S5` buttons along the HUD to inspect individual shards.',
    imageUrl: spatialVaultImg,
    imageAlt: 'AegisPay 3D spatial vault core surrounded by six consistent-hashing shard towers',
    imageCaption: 'Six Consistent-Hashing Shard Towers (S0–S5) Orbiting the Central ACID Vault Core',
  },
  {
    page: 12,
    section: 'Core Engine',
    kicker: 'Slide 12 · Mathematical Accounting Correctness',
    title: 'ACID Double-Entry Rupee (₹) Ledger',
    subtitle:
      'Every Rupee entering or moving through AegisPay enforces strict double-entry bookkeeping with zero-sum verification.',
    bullets: [
      'Unbreakable Ledger Invariant: Every settled or escrowed payment creates matched Debit and Credit postings so `SUM(Debits) === SUM(Credits)` always holds.',
      'Isolated Ledger Accounts: Tracks Cardholder Settlement Pool, Merchant Payables, Risk Escrow Reserve, and Gateway Revenue separately in ₹.',
      'Optimistic Version Locking: Prevents lost-update race conditions when concurrent transactions hit the same account.',
      'Live Interactive Payment Terminal: Send custom Rupee payments directly from "Money Records" and watch balances update atomically.',
    ],
    howToUse: 'Open "Money Records" in the left rail to inspect live accounts, send test Rupee payments, and confirm the green BALANCED badge.',
    flowchart: {
      caption: 'ACID Double-Entry Rupee Posting Flow',
      layout: 'pipeline',
      steps: [
        { code: 'DR', label: 'Debit User', detail: 'Customer Pool (₹)', tone: 'cyan' },
        { code: 'CR', label: 'Credit Shop', detail: 'Payable / Escrow', tone: 'emerald' },
        { code: 'FE', label: 'Service Fee', detail: 'Gateway Split (₹)', tone: 'violet' },
        { code: 'EQ', label: 'Proof Check', detail: 'Debits === Credits', tone: 'amber' },
      ],
    },
  },
  {
    page: 13,
    section: 'Core Engine',
    kicker: 'Slide 13 · Concurrency & Network Resilience Proof',
    title: '50x Duplicate Retry Storm & Idempotent Replay Proof',
    subtitle:
      'Prove under real concurrent load that 50 simultaneous retries with the same Idempotency-Key result in exactly ONE Rupee debit.',
    bullets: [
      '50x Concurrent Storm Simulator: Fires 50 parallel `POST /api/payments/authorize` requests carrying an identical `Idempotency-Key`.',
      'Redis SETNX Mutual Exclusion: Only 1 request wins execution (HTTP 201 Committed); all 49 duplicates receive cached HTTP 200 replays.',
      'Zero Extra Ledger Rows: Debit Delta matches the single payment amount—never multiplied by 50x network retries.',
      'Quantum-Safe Settlement Seal: High-value storms (`≥ ₹10,000`) automatically trigger an ML-DSA Level 3 lattice signature receipt.',
    ],
    howToUse: 'Click "Run 50x Retry Storm" inside "Money Records" to watch live proof of 1 commit + 49 safe replays.',
    keyMetrics: [
      { label: 'Concurrent Calls', value: '50 Parallel Requests' },
      { label: 'Actual Debits', value: 'Exactly 1 Debit' },
      { label: 'Replayed Hits', value: '49 Cache Replays' },
    ],
    flowchart: {
      caption: '50x Concurrent Retry Storm Deduplication',
      layout: 'pipeline',
      steps: [
        { code: '50', label: '50x Burst', detail: 'Same Idem Key', tone: 'rose' },
        { code: 'NX', label: 'Redis SETNX', detail: '1 Lock Winner', tone: 'amber' },
        { code: '49', label: '49 Replays', detail: 'HTTP 200 Cached', tone: 'violet' },
        { code: '1X', label: '1 Debit', detail: 'Ledger Uncorrupted', tone: 'emerald' },
      ],
    },
  },
  {
    page: 14,
    section: 'Core Engine',
    kicker: 'Slide 14 · Immutable Audit Trail',
    title: 'SHA-256 Merkle Audit Chain & Instant Tamper Detection',
    subtitle:
      'Every accounting journal entry links cryptographically to the previous entry so even a ₹0.01 alteration breaks verification immediately.',
    bullets: [
      'Chained SHA-256 Hashes: Each journal entry hashes its accounts, Rupee amount, Snowflake ID, and previous digest into a rolling root hash.',
      'Live Top & Bottom Ticker Display: Current Merkle Root hash streams live in the bottom replay bar and audit snapshots.',
      'Tamper-Proof Verification: Recomputes the full chain length and confirms `MERKLE VALID` alongside the ACID balance check.',
      'Postmortem Integration: Incident reports capture the exact Merkle Root at the moment of an attack for forensic auditing.',
    ],
    howToUse: 'Watch the Merkle Root hash update live in the bottom footer as new Rupee transactions commit.',
    flowchart: {
      caption: 'Append-Only SHA-256 Merkle Hash Chain',
      layout: 'pipeline',
      steps: [
        { code: 'B0', label: 'Genesis Seed', detail: 'Initial SHA-256', tone: 'cyan' },
        { code: 'B1', label: 'Entry #N-1', detail: 'Hash(B0 + Tx)', tone: 'violet' },
        { code: 'B2', label: 'Entry #N', detail: 'Hash(B1 + Tx)', tone: 'amber' },
        { code: 'OK', label: 'Merkle Valid', detail: 'Zero Alteration', tone: 'emerald' },
      ],
    },
  },
  {
    page: 15,
    section: 'Core Engine',
    kicker: 'Slide 15 · Real-Time Card Protection',
    title: 'Automatic Card Freeze (DE-39: 59) & Suspicious Flagging',
    subtitle:
      'When fraud rings or high-risk anomalies trigger, AegisPay immediately blocks the compromised card with zero money stolen.',
    bullets: [
      'Zero-Loss Card Block: Suspicious charges return ISO 8583 Response Code `59` (Suspected Fraud), freezing the card before settlement.',
      'Blocked Cards Registry: Lists every frozen masked card (`5412 **** **** 0024`), customer name, lock reason, and one-click Analyst Unblock control.',
      'Flagged Transactions Queue: Highlights suspicious attempts with risk percentages and SHAP reason explanations for quick review.',
      'Test Suspicious Payment Button: Simulate a compromised high-risk card attempt anytime from Money Records.',
    ],
    howToUse: 'Click "Test Suspicious Payment" in Money Records, inspect the Frozen Card entry, then click "Unblock Card" to restore.',
    flowchart: {
      caption: 'Suspicious Payment Auto-Block Workflow',
      layout: 'pipeline',
      steps: [
        { code: 'TX', label: 'Risk > Gate', detail: 'Ring / Geo Spike', tone: 'amber' },
        { code: '59', label: 'ISO DE-39: 59', detail: 'Suspected Fraud', tone: 'rose' },
        { code: '🔒', label: 'Card Frozen', detail: '₹0.00 Debited', tone: 'violet' },
        { code: 'UB', label: 'Analyst Review', detail: 'Escalate or Unblock', tone: 'emerald' },
      ],
    },
  },
  {
    page: 16,
    section: 'Core Engine',
    kicker: 'Slide 16 · 2D Network Forensics',
    title: '2D Forensic Payment Map & Curved Flow Particles',
    subtitle:
      'Explore live relationships across customers, shops, shared devices, IP subnets, and collusion rings at a smooth 60 FPS.',
    bullets: [
      'Logarithmic Micro-Nodes: Nodes scale cleanly by transaction volume with sharp obsidian cores, status rings, and fraud glows.',
      'Zoom-Adaptive Detail Labels: Prevents visual clutter—shows labels clearly on scam rings, hovered neighbors, or zoom > 1.8x.',
      'Curved Bezier Paths & Moving Packets: Directional particles flow along curved edges so overlapping transfers stay crystal clear.',
      'One-Click Filters: Toggle "All Entities", "Fraud Rings", or enable the "Ricci Curvature Lens" overlay directly from the canvas bar.',
    ],
    howToUse: 'Hover any node in "Payment Map" to spotlight its 1-hop connections, scroll to zoom, or click a circle to inspect details.',
    imageUrl: fraudRingTopologyImg,
    imageAlt: '2D forensic financial entity graph highlighting a crimson circular collusion fraud ring',
    imageCaption: '2D Forensic Payment Map Highlighting Circular Money-Mule Collusion Rings',
  },
  {
    page: 17,
    section: 'Core Engine',
    kicker: 'Slide 17 · Graph Collusion Algorithms',
    title: 'Tarjan SCC Fraud Rings, PageRank & BFS Shortest Path',
    subtitle:
      'Detect hidden circular wash-trading syndicates automatically in linear `O(V+E)` time and trace exact money-laundering hops.',
    bullets: [
      'Tarjan’s Strongly Connected Components: Finds closed transfer cycles where multiple accounts funnel Rupee funds through shell shops.',
      'Risk PageRank Propagation: Spreads suspicion scores outward from compromised device fingerprints (`FP-DEV-*`) and shared IPs.',
      'BFS Shortest Path Tracer: Enter any customer and merchant in the Right Inspector (e.g., `CH-0001 -> M-VELO-EX`) to illuminate exact hops.',
      'Pulsing Red Radar Rings: Confirmed collusion rings pulse visibly in crimson and trigger real-time alerts in the telemetry ticker.',
    ],
    howToUse: 'Use "Find Connection Between Two People" in the Right Inspector to highlight the shortest path across the 2D graph.',
    flowchart: {
      caption: 'Graph Collusion Ring Detection Cycle',
      layout: 'cycle',
      steps: [
        { code: 'CH', label: 'Customer', detail: 'Mule Account Pool', tone: 'cyan' },
        { code: 'DV', label: 'Shared Phone', detail: 'Same Fingerprint', tone: 'violet' },
        { code: 'MR', label: 'Shell Shop', detail: 'M-VORTEX-FX', tone: 'rose' },
        { code: 'SC', label: 'Tarjan SCC', detail: 'Ring Exposed', tone: 'amber' },
      ],
    },
  },
  {
    page: 18,
    section: 'Core Engine',
    kicker: 'Slide 18 · 3D Spatial Infrastructure',
    title: '3D Bank & Shard Vault Arena + WebXR View',
    subtitle:
      'Switch seamlessly from the 2D Payment Map into a live Three.js WebGL 3D server vault synchronized to real-time WebSocket telemetry.',
    bullets: [
      'Glowing Central Vault Core: Reflects overall settlement throughput, Merkle health, and live fraud pressure.',
      '6 Interactive Shard Towers (S0–S5): Packet beams travel between shards and vault core proportional to live TPS.',
      '3D Mouse Orbit & Raycast Picking: Drag to orbit 360°, scroll to zoom, and click any tower or vault core to inspect live server stats.',
      'WebXR Spatial Mode: Click "WebXR View" to test an interactive spatial headset-ready passthrough simulator.',
    ],
    howToUse: 'Click "3D Shard Vault" at the top of Payment Map or "3D Bank & Servers" in the left navigation rail.',
    imageUrl: spatialVaultImg,
    imageAlt: 'Interactive Three.js 3D shard vault arena with central glowing vault core',
    imageCaption: 'Synchronized 3D Server & Vault Arena Connected to Live Payment Streams',
  },
  {
    page: 19,
    section: 'Core Engine',
    kicker: 'Slide 19 · Distributed Consensus Resilience',
    title: 'Split-Brain Network Partition & 4/6 Raft Quorum Safety',
    subtitle:
      'Sever two database shards behind 3D crimson firewalls and prove the majority quorum keeps payments moving with zero balance corruption.',
    bullets: [
      'Live Network Partition Toggle: Trigger from the 3D Shard Vault toolbar or Stress Lab to cut off minority shards `S4` and `S5`.',
      'Visual 3D Crimson Firewalls: Renders animated barrier walls around isolated shards so network splits are unmistakable.',
      '4/6 Majority Quorum Continues: Healthy shards `S0`–`S3` maintain Raft leadership and commit normal Rupee payments smoothly.',
      'Safe Minority Rejection (`DE-39: 91`): Any write hitting partitioned `S4`/`S5` halts safely with `PARTITION_HALTED`, preserving 100% ACID balance.',
    ],
    howToUse: 'In "3D Bank & Servers", click "Simulate Network Partition", observe the 3D red barrier walls, and check Money Records.',
    imageUrl: raftSplitBrainImg,
    imageAlt: 'Six shard towers with four connected by emerald Raft consensus and two isolated behind crimson firewalls',
    imageCaption: 'Raft 4/6 Majority Quorum Active While Isolated Minority Shards Halt Safely',
  },
  {
    page: 20,
    section: 'Core Engine',
    kicker: 'Slide 20 · Authentic Banking Wire Protocol',
    title: 'ISO 8583 Binary Wire Frame Inspector (MTI 0200 / 0210)',
    subtitle:
      'Inspect low-level card-network binary hex packets alongside modern JSON payloads on every single payment.',
    bullets: [
      'MTI 0200 & 0210 Toggle: Switch between outgoing Authorization Request (`0200`) and issuer Authorization Response (`0210`) frames.',
      'Primary + Secondary 64-Bit Bitmaps: Bit 1 dynamically chains into Secondary Bitmap fields (`DE-70`, `DE-128` MAC signature).',
      'Byte-Offset Hexadecimal Dump: Inspect raw hex bytes mapped cleanly to `DE-3` Processing Code, `DE-4` Rupee Amount, `DE-11` STAN, and `DE-39` Response.',
      'Dual Protocol View: Compare traditional ISO 8583 banking wire encoding side-by-side with REST JSON.',
    ],
    howToUse: 'Click "Payment Message" (ISO 8583 Wire) in the bottom-right footer or Right Inspector to open the hex & JSON drawer.',
    imageUrl: isoZkpWireImg,
    imageAlt: 'ISO 8583 hexadecimal binary wire conduits alongside zero-knowledge cryptographic verification shield',
    imageCaption: 'Low-Level ISO 8583 Binary Hex Frames Paired with Zero-Knowledge Proofs',
  },
  {
    page: 21,
    section: 'Core Engine',
    kicker: 'Slide 21 · Privacy-Preserving Cross-Border Compliance',
    title: 'ZK-KYC Attestations (Groth16 zk-SNARK, Zero PII)',
    subtitle:
      'Verify international sanctions screening and KYC validity mathematically without ever revealing a customer name, PAN, or passport.',
    bullets: [
      'Automatic Cross-Border Generation: Any payment spanning two countries automatically produces a Groth16 commitment, nullifier hash, and pairing tuple.',
      'Strict Zero-PII Guarantee (`piiExposed: false`): Auditors verify compliance tier and jurisdiction clearance without touching private personal records.',
      'Interactive Proof Inspector Modal: Click any green "ZK-KYC Verified" badge in the Right Inspector or Money Records ledger.',
      'Live Mathematical Pairing Check: Click "Verify Proof Mathematically" to validate commitment, nullifier uniqueness, and public signals via `/api/zkp/verify`.',
    ],
    howToUse: 'Click any green "ZK-KYC Verified" badge on a cross-border payment and press "Verify Proof Mathematically".',
    flowchart: {
      caption: 'Zero-Knowledge KYC Verification Flow (Zero PII)',
      layout: 'pipeline',
      steps: [
        { code: 'CB', label: 'Cross-Border', detail: 'Origin ≠ Dest', tone: 'cyan' },
        { code: 'PR', label: 'Groth16 Proof', detail: 'Commit + Nullifier', tone: 'violet' },
        { code: 'VF', label: 'Pairing Check', detail: 'POST /api/zkp/verify', tone: 'amber' },
        { code: 'OK', label: '0 PII Exposed', detail: 'Privacy Preserved', tone: 'emerald' },
      ],
    },
  },
  {
    page: 22,
    section: 'Core Engine',
    kicker: 'Slide 22 · Forensic Scrubbing & Rapid Search',
    title: 'Time-Travel Replay Scrub Bar & Global Search (Cmd+K)',
    subtitle:
      'Pause the live payment stream at any instant, rewind through historical snapshots, and jump directly to any customer or shop in milliseconds.',
    bullets: [
      'Pause Live & Replay Scrubber: Pause streaming in the bottom footer bar and drag the offset slider back across recent snapshots to inspect past attacks.',
      'Resume Live Seamlessly: Click "Resume Live" to snap back to real-time WebSocket payment streaming.',
      'Global Search Modal (`Cmd+K` / `Ctrl+K`): Search any Cardholder ID (`CH-0001`), Name (`Rohan`), Merchant (`M-VORTEX-FX`), or Transaction ID.',
      'Instant Cross-Tab Focus: Selecting a search match selects the entity in the Right Forensics Inspector and centers the 2D map on it.',
    ],
    howToUse: 'Press `Cmd+K` (`Ctrl+K`) anywhere in the workspace to search, or click "Pause Live" in the footer to scrub history.',
    keyMetrics: [
      { label: 'Quick Shortcut', value: 'Cmd+K / Ctrl+K' },
      { label: 'Replay Buffer', value: 'Rolling Offset Window' },
      { label: 'Sync Cadence', value: '1.5s Live Stream' },
    ],
    flowchart: {
      caption: 'Analyst Search & Time-Travel Scrubbing',
      layout: 'pipeline',
      steps: [
        { code: '⌘K', label: 'Global Search', detail: 'ID / Name / Shop', tone: 'cyan' },
        { code: '⏸', label: 'Pause Live', detail: 'Freeze Stream', tone: 'amber' },
        { code: '⏪', label: 'Scrub Offset', detail: 'Inspect Snapshot', tone: 'violet' },
        { code: '▶', label: 'Resume Live', detail: 'Sync Stream', tone: 'emerald' },
      ],
    },
  },

  // ===========================================================================
  // CHAPTER 03: AI & RISK (Slides 23 – 35)
  // ===========================================================================
  {
    page: 23,
    section: 'AI & Risk',
    kicker: 'Slide 23 · Chapter 03 — AI, Machine Learning & Policy Intelligence',
    title: 'Isolation Forest, XGBoost & SHAP Plain-English Drivers',
    subtitle:
      'Every payment receives a transparent fraud probability backed by exact feature contribution bars—never an opaque black box.',
    bullets: [
      'Dual-Model Tabular Ensemble: Combines unsupervised Isolation Forest anomaly scoring with supervised XGBoost fraud prediction.',
      'Signed SHAP Attribution Bars: Breaks down each score into Geo-Distance Delta, Device Velocity, Merchant MCC Risk, and Shared Device Ring.',
      'Bounded Autonomy Gateways: Routes transactions cleanly to SETTLED, 3DS BIOMETRIC STEP-UP, ESCROW HOLD, or HARD DECLINE.',
      'Split-Payment Smurfing Test: One-click test inside Smart Risk Check exposes structured micro-transfers trying to stay under reporting limits.',
    ],
    howToUse: 'Inspect the "Latest Payment Risk Score" card in the Right Inspector to see live SHAP risk factors for each payment.',
    imageUrl: deepMlPipelineImg,
    imageAlt: 'AegisPay multi-model deep learning, sequence transformer, GraphSAGE, and reinforcement learning pipeline',
    imageCaption: 'End-to-End Risk Pipeline: Tabular ML -> DNA Transformer -> GraphSAGE -> Bandit RL',
  },
  {
    page: 24,
    section: 'AI & Risk',
    kicker: 'Slide 24 · Sequential Deep Learning',
    title: 'Transaction DNA Transformer & 8-Event Attention Heatmap',
    subtitle:
      'Recognize behavioral attack sequences—such as ₹50 card-testing probes followed minutes later by an abrupt high-value burst.',
    bullets: [
      '8-Event Cardholder Sequence Memory: Tracks amounts, timestamps, merchant categories, and devices across the last 8 payments.',
      'Timing Entropy & Amount Jump Ratios: Quantifies sudden breaks from a customer’s normal spending cadence.',
      'Self-Attention Heatmap Cells (#1–#8): Visualizes which past transactions contributed the strongest risk spike.',
      'Plain-English Pattern Verdict: Summarizes whether the customer sequence looks Normal, Unusual, or Probe-to-Burst.',
    ],
    howToUse: 'Check the "Recent Payment Pattern" 8-cell heatmap inside the Right Inspector while live traffic streams.',
    flowchart: {
      caption: '8-Event Sequential Transaction DNA Flow',
      layout: 'pipeline',
      steps: [
        { code: 'T8', label: '8-Tx Window', detail: 'History Timeline', tone: 'cyan' },
        { code: 'Δt', label: 'Timing & Jump', detail: 'Probe Detection', tone: 'amber' },
        { code: 'AT', label: 'Attention Map', detail: 'Peak Cell Weights', tone: 'violet' },
        { code: 'VR', label: 'Pattern Score', detail: 'Sequence Risk %', tone: 'rose' },
      ],
    },
  },
  {
    page: 25,
    section: 'AI & Risk',
    kicker: 'Slide 25 · Graph Neural Networks',
    title: 'Inductive GraphSAGE 2-Hop Spending Group Map',
    subtitle:
      'Project live transactions onto a 2D embedding space where safe customer clusters separate sharply from scam groups.',
    bullets: [
      '2-Hop Neighborhood Aggregation: Combines customer, device, IP subnet, and merchant risk vectors without full-graph retraining.',
      'Live Spending Group Scatter Plot: Safe customers cluster in cyan, extra-check outliers in amber, and scam groups in crimson.',
      'Interactive Point Inspection: Click any dot on the map inside "Smart Risk Check" to inspect its 2-hop neighbor risk and highlight it in 2D.',
      'Zero-Shot Generalization: Scores newly created cards instantly using their structural graph neighborhood.',
    ],
    howToUse: 'Open "Smart Risk Check", click any point in the Spending Group Map, or trigger "Test Split-Payment Trick".',
    imageUrl: deepMlPipelineImg,
    imageAlt: 'Inductive GraphSAGE neighborhood aggregation and deep ML risk architecture',
    imageCaption: 'Inductive 2-Hop Aggregation Separating Safe Clusters from Scam Syndicates',
  },
  {
    page: 26,
    section: 'AI & Risk',
    kicker: 'Slide 26 · Adaptive Policy Optimization',
    title: 'Contextual Bandit RL (LinUCB) & Strictness Balance Slider',
    subtitle:
      'Tune the tradeoff between fast customer checkouts and strict zero-loss fraud blocking dynamically with one slider.',
    bullets: [
      '4-Arm LinUCB Contextual Bandit: Chooses optimally among Frictionless Approve, 3DS Step-Up, 15m Escrow Hold, and Hard Decline.',
      'Strictness Level Slider (0–100): Syncs live with `/api/ml/bandit/appetite`, recalculating Safe Sales Kept (₹), Scam Money Saved (₹), and Wrongly Blocked Rate (%).',
      'Live Decision Cutoff Tuning: Automatically shifts Step-Up, Micro-Hold, and Hard Decline probability cutoffs in real time.',
      'Instant Operational Feedback: Displays live arm counts and percentages across recent transactions.',
    ],
    howToUse: 'Open "Smart Risk Check", drag the Strictness Level slider (e.g., to 85 / 100), and watch Rupee savings vs. friction update live.',
    flowchart: {
      caption: 'Contextual Bandit RL Optimization Loop',
      layout: 'cycle',
      steps: [
        { code: 'CX', label: 'Payment Info', detail: 'Risk + ₹ Amount', tone: 'cyan' },
        { code: 'SL', label: 'Strict Slider', detail: 'Level 0 to 100', tone: 'amber' },
        { code: 'RL', label: 'LinUCB Arm', detail: '4 Decision Tiers', tone: 'violet' },
        { code: 'RW', label: 'Net Rupee Win', detail: 'Sales − Fraud Loss', tone: 'emerald' },
      ],
    },
  },
  {
    page: 27,
    section: 'AI & Risk',
    kicker: 'Slide 27 · Behavioral Session Security',
    title: 'Human vs. Scripted Bot Biometrics Lab',
    subtitle:
      'Catch automated Playwright/Selenium checkout bots before they submit stolen cards by analyzing mouse curvature and typing rhythm.',
    bullets: [
      'Live Checkout Sandbox Sensor: Move your pointer and type naturally in the test box to stream live dwell, flight, and angular curvature features.',
      'Headless Bot Detector: Flags robotic straight-line paths (`straightness ≈ 1.0`), zero acceleration jitter, and constant 0 ms key cadence.',
      'One-Click Bot Attack Simulator: Click "Simulate Scripted Bot Attack" to trigger an immediate `HEADLESS_BOT_DETECTED` alert.',
      'Explainable Kinematic Gauges: Displays exact human confidence vs. bot signature drivers clearly.',
    ],
    howToUse: 'Open "Human vs. Bot Check", type naturally in the sandbox, then click "Simulate Scripted Bot Attack" to compare.',
    flowchart: {
      caption: 'Behavioral Biometrics Classification Pipeline',
      layout: 'pipeline',
      steps: [
        { code: 'MS', label: 'Pointer Curve', detail: 'Jitter & Speed', tone: 'cyan' },
        { code: 'KY', label: 'Typing Rhythm', detail: 'Dwell & Flight ms', tone: 'violet' },
        { code: 'EN', label: 'Entropy Check', detail: 'Natural vs Linear', tone: 'amber' },
        { code: 'VR', label: 'Session Gate', detail: 'Human or Bot Block', tone: 'emerald' },
      ],
    },
  },
  {
    page: 28,
    section: 'AI & Risk',
    kicker: 'Slide 28 · Declarative Policy Engineering',
    title: 'Natural-Language Safety Rules & 5,000-Payment Backtester',
    subtitle:
      'Write payment safety rules in plain English, compile them into deterministic policies, and backtest over 5,000 Rupees transactions instantly.',
    bullets: [
      'AI & Local Rule Compiler: Translates sentences like "Hold payments over ₹5,000 with velocity > 4/hr" into structured rule ASTs.',
      '5,000-Payment Historical Replay: Runs the compiled rule across 5,000 realistic synthetic Rupee transactions in milliseconds.',
      'Clear Financial Scorecard: Computes Caught Fraud (₹), False Positive Rate (%), Triggered Count, and Net Savings (₹).',
      'Live Rule Activation: Activate tested rules straight into the streaming Bounded Autonomy Arbitrator.',
    ],
    howToUse: 'Open "Safety Rules", pick a preset or enter custom conditions, click "Compile & Backtest (5,000 Tx)", then activate.',
    flowchart: {
      caption: 'Safety Rule Compilation & 5,000-Tx Backtest Flow',
      layout: 'pipeline',
      steps: [
        { code: 'NL', label: 'Plain Rule', detail: 'English Prompt', tone: 'cyan' },
        { code: 'AS', label: 'Rule AST', detail: 'Field + Operator', tone: 'violet' },
        { code: '5K', label: '5,000 Replay', detail: 'Caught ₹ vs FP %', tone: 'amber' },
        { code: 'ON', label: 'Activate Rule', detail: 'Live Guardrail', tone: 'emerald' },
      ],
    },
  },
  {
    page: 29,
    section: 'AI & Risk',
    kicker: 'Slide 29 · Production Model Governance',
    title: 'PSI Drift Monitor & Champion vs. Challenger Safe Promotion',
    subtitle:
      'Monitor feature distribution shift continuously (SR 11-7 style) and swap backup AI models safely with full audit history.',
    bullets: [
      'Population Stability Index (PSI): Tracks live shifts in transaction amount, velocity, and risk distribution against baseline windows.',
      'Automated Drift Badges: Flags `STABLE`, `MODERATE DRIFT`, or `CRITICAL DRIFT` automatically when adversarial stress attacks change traffic patterns.',
      'Shadow Champion vs. Challenger Scoring: Evaluates candidate `v3.0-Challenger` quietly alongside `v2.4-Champion` with zero checkout risk.',
      'One-Click Model Swap: Promote the Challenger or switch back to the Main Model cleanly inside Smart Risk Check.',
    ],
    howToUse: 'Trigger an attack in "Test Attacks", then inspect PSI drift and test "Switch Model" inside "Smart Risk Check".',
    flowchart: {
      caption: 'MLOps Drift & Shadow Rollout Lifecycle',
      layout: 'pipeline',
      steps: [
        { code: 'PS', label: 'PSI Monitor', detail: 'Live Feature Drift', tone: 'cyan' },
        { code: 'SH', label: 'Shadow Run', detail: 'Champion vs Backup', tone: 'violet' },
        { code: 'EV', label: 'Lift Gate', detail: 'Compare Precision', tone: 'amber' },
        { code: 'SW', label: 'Safe Swap', detail: 'Audited Rollout', tone: 'emerald' },
      ],
    },
  },
  {
    page: 30,
    section: 'AI & Risk',
    kicker: 'Slide 30 · Zero-Failure Backend AI Engineering',
    title: 'Dynamic Free-Plan AI Model Auto-Selector',
    subtitle:
      'Eliminate `404 model_not_found` failures by dynamically querying your live Groq & Gemini free-plan model catalogs.',
    bullets: [
      'Live Groq Model Discovery: Queries `GET https://api.groq.com/openai/v1/models` with smart caching and excludes non-chat TTS, Whisper, and Prompt-Guard models.',
      'Priority Free-Plan Ranking: Automatically ranks allowed chat models (`openai/gpt-oss-120b` > `qwen/qwen3.8-27b` > `openai/gpt-oss-20b` > `openai/gpt-oss-safeguard-20b`).',
      'Automatic Retry Loop: If one model hits rate limits or errors, the selector steps cleanly to the next allowed model behind the scenes.',
      'Unit-Tested Selector Logic: Verified by automated tests in `aiModelSelector.test.ts` so deprecated IDs like `llama-3.3-70b-versatile` never break your plan.',
    ],
    howToUse: 'No manual configuration needed—every AI lookup automatically selects the strongest working model permitted by your active key.',
    keyMetrics: [
      { label: 'Discovery Mode', value: 'Live Catalog Query' },
      { label: 'Non-Chat Filter', value: 'Drops TTS / Whisper' },
      { label: '404 Resilience', value: 'Auto Fallback Loop' },
    ],
    flowchart: {
      caption: 'Dynamic Free-Plan Model Auto-Selection Flow',
      layout: 'pipeline',
      steps: [
        { code: 'LS', label: 'Query /models', detail: 'Fetch Allowed List', tone: 'cyan' },
        { code: 'FL', label: 'Filter Chat', detail: 'Skip Audio / Guard', tone: 'amber' },
        { code: 'RK', label: 'Rank Models', detail: 'gpt-oss-120b First', tone: 'violet' },
        { code: 'OK', label: 'Clean Run', detail: 'Zero 404 Errors', tone: 'emerald' },
      ],
    },
  },
  {
    page: 31,
    section: 'AI & Risk',
    kicker: 'Slide 31 · Multi-Provider Resilience & Consensus',
    title: 'Dual-AI Backend Consensus (Gemini + Groq + Smart Backup)',
    subtitle:
      'Run Gemini and Groq in parallel on the server, synthesize their best insights invisibly, and guarantee clean plain-English answers every time.',
    bullets: [
      'Parallel Dual-Provider Execution: Queries Gemini free-tier models (`gemini-4-hydrogen`, `gemini-3.5-flash-lite`) alongside Groq auto-selected models.',
      'Best-Response Synthesis: When both succeed, merges unique insights cleanly; if Gemini is unavailable, Groq seamlessly serves the full answer.',
      'Noisy Error Shielding: Strips raw HTTP errors, stack traces, and provider tags so the user sees only polished, helpful results.',
      'Offline Deterministic Fallback: Even with zero external API keys, structured Rupee-formatted fallback logic keeps every tool working.',
    ],
    howToUse: 'Run any tool in Help & Lookup, Safety Rules, or Dispute Cases—the backend consensus layer handles routing automatically.',
    flowchart: {
      caption: 'Dual-AI Consensus & Error-Shielding Pipeline',
      layout: 'branch',
      steps: [
        { code: 'GM', label: 'Gemini Tier', detail: '4-Hydrogen / 3.5', tone: 'cyan' },
        { code: 'GQ', label: 'Groq Free', detail: 'gpt-oss / qwen3.8', tone: 'violet' },
        { code: 'SY', label: 'Synthesize', detail: 'Merge Best Insights', tone: 'amber' },
        { code: 'FB', label: 'Safe Backup', detail: 'Deterministic Ready', tone: 'emerald' },
      ],
    },
  },
  {
    page: 32,
    section: 'AI & Risk',
    kicker: 'Slide 32 · Live Web & Geo Verification Tools',
    title: 'Help & Lookup — Live Rule Search & Shop Address Checker',
    subtitle:
      'Check Visa/card dispute rules with live search grounding and verify merchant GPS coordinates against real commercial districts.',
    bullets: [
      'Card Safety & Rule Lookup: Answers plain-English questions about zero-liability Rupee (₹0) protections, 48-hour reporting, and 90-day chargeback deadlines.',
      'Clean Rich Text Rendering: Converts AI output into scannable bold headings and clean bullet lines without raw Markdown symbols.',
      'Shop Address & Map Checker: Evaluates store descriptions and latitude/longitude coordinates (`1.2797, 103.8545`) for commercial plausibility.',
      'Source & Place Citations: Renders verified web source and map links cleanly beneath each answer.',
    ],
    howToUse: 'Open "Help & Lookup" in the left rail and click "Search" or "Check Shop Location" with custom or preset queries.',
    flowchart: {
      caption: 'Grounded Web Search & Geo Verification Flow',
      layout: 'pipeline',
      steps: [
        { code: 'Q', label: 'User Query', detail: 'Rule or GPS Lat/Lng', tone: 'cyan' },
        { code: 'AI', label: 'Dual Consensus', detail: 'Gemini + Groq', tone: 'violet' },
        { code: 'GR', label: 'Grounding', detail: 'Sources & Places', tone: 'amber' },
        { code: 'UI', label: 'Clean Card', detail: 'Formatted Answer', tone: 'emerald' },
      ],
    },
  },
  {
    page: 33,
    section: 'AI & Risk',
    kicker: 'Slide 33 · Universal Document Parsing',
    title: 'Receipt & Document Reader (PDF, DOCX, XLSX, CSV, TXT, Images)',
    subtitle:
      'Upload invoices, PDF receipts, bank CSV logs, spreadsheets, or images safely up to 30 MB with zero HTML/JSON parser errors.',
    bullets: [
      'Universal File Support: Reads `.pdf`, `.docx`, `.xlsx`, `.pptx`, `.csv`, `.txt`, `.json`, `.png`, `.jpg`, and `.webp` via automatic MIME inference.',
      'Deep PDF & Binary Text Extraction: Extracts readable text blocks and PDF literal operators server-side so both Gemini and Groq analyze real content.',
      'Strict Safe-Fetch Guard: Prevents Vite/Express HTML error pages from causing `Unexpected token <` JSON errors under large payloads (50 MB body limit).',
      'Clean Tabular Summary: Displays invoice numbers, merchant GSTIN verification, Rupee totals, and integrity findings cleanly.',
    ],
    howToUse: 'In "Help & Lookup" Card 3, pick any receipt PDF/image/CSV via "Choose File" and click "Read Document".',
    flowchart: {
      caption: 'Safe Document Upload & Extraction Pipeline',
      layout: 'pipeline',
      steps: [
        { code: 'UP', label: 'Client Read', detail: 'Infer MIME <= 30MB', tone: 'cyan' },
        { code: 'EX', label: 'Server Parse', detail: 'PDF / Text Extract', tone: 'amber' },
        { code: 'AI', label: 'Dual Check', detail: 'Extract + Verify', tone: 'violet' },
        { code: 'OK', label: 'Clean Output', detail: 'Zero JSON Errors', tone: 'emerald' },
      ],
    },
  },
  {
    page: 34,
    section: 'AI & Risk',
    kicker: 'Slide 34 · Similarity Search & Multilingual Support',
    title: 'Scam Pattern Finder & Live Voice Translator',
    subtitle:
      'Match suspicious behavior against known fraud typologies using vector embeddings, plus live multi-language voice translation.',
    bullets: [
      'Vector Embedding Matcher: Uses `gemini-embedding-2` (with non-zero norm verification and deterministic cosine token fallback) so scores never zero out.',
      'Ranked Typology Scores: Compares queries like "Four accounts cycling ₹5k through currency shops" against Wash Rings, Geo-Velocity, Card Testing, and Retry Storms.',
      'Recommended Defense Gate: Displays exact percentage match (`74.1%`, `67.0%`) alongside the recommended automated control.',
      'Live Voice Translator: Connects browser microphone streaming to multi-language real-time translation (Spanish, French, German, Japanese, Hindi).',
    ],
    howToUse: 'Click "Find Match" in Help & Lookup Card 4 to score a fraud scenario, or select a language and click "Start Mic".',
    flowchart: {
      caption: 'Semantic Pattern Matching & Voice Pipeline',
      layout: 'pipeline',
      steps: [
        { code: 'TX', label: 'Query Text', detail: 'Describe Behaviour', tone: 'cyan' },
        { code: 'EM', label: 'Embed Vector', detail: 'Norm Check + Cosine', tone: 'violet' },
        { code: '%', label: 'Rank Corpus', detail: 'Top Scam Matches', tone: 'amber' },
        { code: '🛡', label: 'Apply Gate', detail: 'Escrow / 3DS / Block', tone: 'emerald' },
      ],
    },
  },
  {
    page: 35,
    section: 'AI & Risk',
    kicker: 'Slide 35 · Safe AI Governance',
    title: 'Bounded Autonomy Arbitrator & Human-in-the-Loop Controls',
    subtitle:
      'Guarantee AI assistants and risk models never exceed strict financial safety invariants without human confirmation.',
    bullets: [
      'Deterministic Invariant Guardrails: Hard-coded safety gates override risky AI suggestions whenever critical collusion or ledger mismatches appear.',
      'Escrow Micro-Hold Quarantine: Suspicious high-value transfers hold safely in the Bank Escrow Reserve instead of draining customer funds.',
      'Audited Analyst Overrides: Dispute officers can Approve, Escrow Hold, or Escalate directly inside the Dispute Cases workspace.',
      'Full Decision Traceability: Every automated or human action logs timestamp, reason code, Rupee impact, and Merkle anchor.',
    ],
    howToUse: 'Review automated arbitration verdicts in the Right Inspector or override decisions cleanly inside "Dispute Cases".',
    flowchart: {
      caption: 'Bounded Autonomy & Human Escalation Gate',
      layout: 'branch',
      steps: [
        { code: 'LO', label: 'Low Risk', detail: 'Auto-Settle Safe', tone: 'emerald' },
        { code: 'MD', label: 'Medium Risk', detail: '3DS Biometric Ask', tone: 'amber' },
        { code: 'HI', label: 'High Risk', detail: '15m Bank Escrow', tone: 'violet' },
        { code: 'CR', label: 'Critical / AI', detail: 'Block + Human HITL', tone: 'rose' },
      ],
    },
  },

  // ===========================================================================
  // CHAPTER 04: 3D DEFENSE & FRONTIER MATH (Slides 36 – 51)
  // ===========================================================================
  {
    page: 36,
    section: '3D Defense & Math',
    kicker: 'Slide 36 · Chapter 04 — 3D Live Hacker Defense & Frontier Security Math',
    title: 'Real-Time 3D Payment Wall, Bank Refunds & 5 Live Math Engines',
    subtitle:
      'See cyber fraud defense come alive in interactive 3D alongside five 60 FPS mathematical telemetry engines.',
    bullets: [
      'Cinematic 3D Hacker Defense Arena: Visualizes Human Customer + Card -> Safety Shield Wall -> Hacker at PC -> Safe Bank Vault -> Shop Settlement.',
      '5-Second Cyber Alarm & Visual Countdown: Arms automatically on first click and sounds a 5.0-second alert whenever a hacker attack triggers.',
      '100% Instant Bank Refund Arc: Blocked attacks lock funds inside the Safe Bank 3D vault and return every Rupee cleanly back to the customer.',
      'Security Math Lab (5 Engines): Ollivier-Ricci Curvature, Nash Minimax War-Game, Radix-2 FFT Sonar, Causal DAG do(X), and 3D Post-Quantum ML-DSA.',
    ],
    howToUse: 'Open "Live Hacker Defense" for the 3D attack & refund simulation, and "Security Math Lab" for all 5 live 60 FPS math engines.',
    flowchart: {
      caption: '3D Cyber Defense & Frontier Math Architecture',
      layout: 'pipeline',
      steps: [
        { code: '3D', label: '3D Wall Arena', detail: 'Human -> Shield -> Bank', tone: 'cyan' },
        { code: '🔔', label: '5s Alarm', detail: 'Auto-Armed Audio', tone: 'rose' },
        { code: '₹', label: 'Bank Refund', detail: '100% Money Saved', tone: 'emerald' },
        { code: '∑', label: '5 Math Labs', detail: '60 FPS Telemetry', tone: 'violet' },
      ],
    },
  },
  {
    page: 37,
    section: '3D Defense & Math',
    kicker: 'Slide 37 · 3D Defense Spatial Layout',
    title: '5-Actor 3D Defense Pipeline (Customer → Wall → Bank → Shop)',
    subtitle:
      'Every step of a digital card payment is rendered in real-time Three.js 3D with clear floating status labels and animated flow arrows.',
    bullets: [
      'Actor 1 — Human Customer & Card Terminal (Left): Initiates live Rupee (₹) payments with animated card swipe and coin packet launch.',
      'Actor 2 — Safety Shield Wall (Center Front): Twin glowing emerald/cyan pylons project an energy barrier scanning packets in real time.',
      'Actor 3 — Cyber Hacker at Dual-Monitor PC (Center Rear): Animated threat character typing exploits and firing crimson hijack bolts.',
      'Actor 4 & 5 — Safe Bank Vault & Shop Settlement (Right): Bank locks unsafe money inside vault columns and flies green Rupee coins safely back.',
    ],
    howToUse: 'Drag anywhere inside the 3D canvas in "Live Hacker Defense" to orbit around the Customer, Hacker PC, Wall, Bank, and Shop.',
    flowchart: {
      caption: '5-Stage 3D Payment Defense Flow',
      layout: 'pipeline',
      steps: [
        { code: '👤', label: 'Customer Card', detail: 'Sends ₹ Payment', tone: 'cyan' },
        { code: '🛡', label: 'Safety Wall', detail: 'Scans & Blocks', tone: 'emerald' },
        { code: '👾', label: 'Hacker PC', detail: 'Red Attack Repelled', tone: 'rose' },
        { code: '🏦', label: 'Safe Bank', detail: 'Locks & Refunds ₹', tone: 'violet' },
        { code: '🏪', label: 'Shop Node', detail: 'Safe Pay Only', tone: 'amber' },
      ],
    },
  },
  {
    page: 38,
    section: '3D Defense & Math',
    kicker: 'Slide 38 · Interactive Cyber Attack Scenarios',
    title: '4 Live Attack Scenarios + Continuous Auto-Defense Loop',
    subtitle:
      'Test realistic cyber attacks on demand or watch the continuous autonomous defense wave loop protect Rupee funds automatically.',
    bullets: [
      'Stolen Password Attack (₹64,500): Simulates credential stuffing trying to hijack a live customer session mid-transfer.',
      'Card Guessing Attack (₹32,800): Simulates rapid BIN/CVV brute-forcing deflected at the Safety Shield Wall.',
      'Fake Website Hijack (₹1,18,000): Simulates Man-in-the-Middle checkout tampering caught before merchant settlement.',
      'Bot Flood Attack (₹87,400) & Safe Shop Payment Test: Compare full hacker interception against clean legitimate customer settlement.',
    ],
    howToUse: 'Click any of the 4 colored attack buttons below the 3D arena (or "Try Safe Shop Payment") to trigger that scenario immediately.',
    keyMetrics: [
      { label: 'Stolen Password', value: '₹64,500 Blocked' },
      { label: 'Fake Website Hijack', value: '₹1,18,000 Saved' },
      { label: 'Bot Flood Wave', value: '₹87,400 Saved' },
    ],
    flowchart: {
      caption: 'Interactive Attack & Safe-Flow Branching',
      layout: 'branch',
      steps: [
        { code: 'PW', label: 'Stolen Pass', detail: '₹64,500 Intercept', tone: 'rose' },
        { code: 'CG', label: 'Card Guess', detail: '₹32,800 Blocked', tone: 'amber' },
        { code: 'FW', label: 'Fake Website', detail: '₹1,18,000 Held', tone: 'violet' },
        { code: 'OK', label: 'Safe Payment', detail: 'Clean Shop Settle', tone: 'emerald' },
      ],
    },
  },
  {
    page: 39,
    section: '3D Defense & Math',
    kicker: 'Slide 39 · Mid-Flight Interception Visuals',
    title: 'Safety Shield Wall Activation & Hacker Bolt Deflection',
    subtitle:
      'Watch the glowing barrier wall energize from calm cyan to intense shield overdrive the instant a hacker bolt reaches the payment conduit.',
    bullets: [
      'Dynamic Shield Energy Curtain: Pulsing transparent barrier shader intensifies opacity, pylon beacons, and shockwave rings on impact.',
      'Red Hacker Hijack Beam: Animated crimson projectile shoots from the Hacker’s dual-monitor workstation toward the traveling Rupee coin.',
      'Mid-Air Sparks & Deflection Burst: Particle sparks burst outward when the wall neutralizes the exploit packet before it passes.',
      'Clear 3D Story Progress Bar: Tracks stage progression cleanly from `SENDING CARD PAYMENT` through `HACKER BLOCKED` to `BANK REFUND COMPLETE`.',
    ],
    howToUse: 'Pause/Play the 3D movie anytime with the "Pause 3D Movie" button or click "Reset 3D View" to snap back to the wide cinema angle.',
    flowchart: {
      caption: 'Shield Wall Interception Mechanics',
      layout: 'pipeline',
      steps: [
        { code: '01', label: 'Bolt Fired', detail: 'Hacker PC Attack', tone: 'rose' },
        { code: '02', label: 'Wall Flare', detail: 'Pylons Lock Barrier', tone: 'cyan' },
        { code: '03', label: 'Sparks Burst', detail: 'Payload Deflected', tone: 'amber' },
        { code: '04', label: 'Pass Clean', detail: 'Zero Leak to Shop', tone: 'emerald' },
      ],
    },
  },
  {
    page: 40,
    section: '3D Defense & Math',
    kicker: 'Slide 40 · Acoustic Alert System',
    title: 'Always-On 5-Second Cyber Alarm & Visual Countdown Badge',
    subtitle:
      'Built directly with the browser Web Audio API so every cyber attack triggers a crisp 5.0-second siren cadence plus safe lock chime.',
    bullets: [
      'Armed by Default (`muted = false`): Starts with `5s Alarm Sound: On` and automatically unlocks the `AudioContext` on your first pointer or key gesture.',
      'Synchronized 5.0s Visual Timer: A crimson `5S ALARM: 5.0s -> 0.0s` countdown pill pulses next to the stage header during every alert.',
      'Synthesized Siren + Safe Lock Triad: Generates urgent alternating cyber-alarm tones followed by a clean emerald Safe-Lock chord at completion.',
      'Synced Toggle Everywhere: Toggling sound from either the top header (`Audio: Live`) or the 3D Defense bar keeps both controls synchronized.',
    ],
    howToUse: 'Click anywhere in the dashboard and trigger any attack in "Live Hacker Defense" to hear the 5-second alarm and watch the timer.',
    keyMetrics: [
      { label: 'Alarm Duration', value: 'Exact 5.0 Seconds' },
      { label: 'Audio Engine', value: 'Web Audio API Synth' },
      { label: 'Default State', value: 'Armed & Auto-Unlock' },
    ],
    flowchart: {
      caption: '5-Second Alarm & Gesture Unlock Sequence',
      layout: 'pipeline',
      steps: [
        { code: '👆', label: 'First Click', detail: 'Resume AudioContext', tone: 'cyan' },
        { code: '🚨', label: 'Attack Start', detail: 'Trigger 5.0s Timer', tone: 'rose' },
        { code: '🔊', label: 'Siren Pulses', detail: '5s Cyber Cadence', tone: 'amber' },
        { code: '🛡', label: 'Lock Chime', detail: 'Safe Vault Triad', tone: 'emerald' },
      ],
    },
  },
  {
    page: 41,
    section: '3D Defense & Math',
    kicker: 'Slide 41 · Customer Fund Protection',
    title: 'Safe Bank Lock & 100% Instant Rupee (₹) Refund Arc',
    subtitle:
      'Make sure the customer never loses a single Rupee—watch blocked money enter the Safe Bank vault and fly back along a glowing green refund arc.',
    bullets: [
      'Safe Bank Vault Capture: After the wall stops the hacker, the suspicious transfer diverts safely into the 3D Safe Bank pillar building.',
      'Escrow Protection Flash: The Bank roof badge and lock ring pulse green while the transfer is verified as an unauthorized hijack attempt.',
      'Curved 3D Refund Arc: Multiple glowing green Rupee coins soar along a high parabolic arc directly from the Safe Bank back to the Customer terminal.',
      'Cumulative Saved Metrics: Live counters increment Total Attacks Stopped and Total Customer Money Saved (₹) in real time.',
    ],
    howToUse: 'Watch Step 4 & Step 5 of any attack animation in Live Hacker Defense to see the green Rupee coins arc back to the Customer.',
    flowchart: {
      caption: 'Bank Lock & Customer Refund Cycle',
      layout: 'cycle',
      steps: [
        { code: '🛑', label: 'Wall Block', detail: 'Hijack Stopped', tone: 'rose' },
        { code: '🏦', label: 'Bank Lock', detail: 'Vault Holds ₹ Safely', tone: 'violet' },
        { code: '💚', label: 'Refund Arc', detail: 'Coins Return Home', tone: 'emerald' },
        { code: '✓', label: '100% Safe', detail: '₹ Balance Restored', tone: 'cyan' },
      ],
    },
  },
  {
    page: 42,
    section: '3D Defense & Math',
    kicker: 'Slide 42 · Live Charts & Event Stream',
    title: 'Real-Time Threat Velocity Chart & Interception Terminal',
    subtitle:
      'Pair the 3D spectacle with crisp live working graphs, blocked Rupee totals, and a chronological security interception log.',
    bullets: [
      'Live Threat Velocity & Interception Rate Graph: Smoothly animated rolling 60-second line & area chart showing attacks deflected per second.',
      'Total Money Saved Counter: Tracks cumulative Rupee (₹) losses prevented across autonomous and manual defense waves.',
      'Color-Coded Terminal Log: Records `[ALARM]`, `[BLOCKED]`, `[BANK LOCK]`, `[REFUNDED]`, and `[PAID]` milestones in clean human-readable English.',
      'Zero Freeze Under Tab Switches: Resizes canvas dimensions smoothly whenever switching back into Live Hacker Defense.',
    ],
    howToUse: 'Check the right column in "Live Hacker Defense" to monitor the moving line graph and event log alongside the 3D scene.',
    flowchart: {
      caption: 'Live Defense Telemetry & Logging Loop',
      layout: 'pipeline',
      steps: [
        { code: 'EV', label: 'Wave Event', detail: 'Block or Settle', tone: 'cyan' },
        { code: '📈', label: 'Chart Update', detail: '60s Velocity Curve', tone: 'violet' },
        { code: '₹', label: 'Save Counter', detail: 'Add Protected ₹', tone: 'emerald' },
        { code: '📜', label: 'Live Log', detail: 'Plain-English Trace', tone: 'amber' },
      ],
    },
  },
  {
    page: 43,
    section: '3D Defense & Math',
    kicker: 'Slide 43 · External Cyber Intelligence',
    title: 'Live External Threat Intelligence Feed Widget',
    subtitle:
      'Stream live suspicious IP ranges, botnet signatures, and card-testing Indicators of Compromise (IOCs) directly inside the Defense Console.',
    bullets: [
      'Server-Fed Threat Feed (`/api/threat-intel/feed`): Delivers continuously refreshed IPv4/CIDR blocks, ASN botnets, and credential-stuffing advisories.',
      'Severity & Confidence Badges: Categorizes incoming advisories clearly by Critical, High, or Elevated severity.',
      'Direct Firewall Context: Connects external threat IP signatures (`185.220.*`, `198.51.*`) directly to simulated attacks in the 3D arena.',
      'Auto-Refresh & Manual Refresh: Analysts can inspect updated external indicators anytime without leaving the Defense Console.',
    ],
    howToUse: 'Scroll to the External Threat Intelligence Feed panel inside "Live Hacker Defense" to review active IPs and botnet indicators.',
    flowchart: {
      caption: 'External IOC Ingestion & Correlation Flow',
      layout: 'pipeline',
      steps: [
        { code: 'FD', label: 'Threat Feed', detail: 'GET /api/threat-intel', tone: 'cyan' },
        { code: 'IP', label: 'Parse IOCs', detail: 'CIDR + Botnet Tags', tone: 'amber' },
        { code: '⚖', label: 'Correlate', detail: 'Match Live Attack', tone: 'violet' },
        { code: '🛡', label: 'Auto Shield', detail: 'Boost Wall Readiness', tone: 'emerald' },
      ],
    },
  },
  {
    page: 44,
    section: '3D Defense & Math',
    kicker: 'Slide 44 · Frontier Mathematical Suite Overview',
    title: 'Security Math Lab — 5 Live 60 FPS Mathematical Engines',
    subtitle:
      'Go beyond standard dashboards with five interactive, real-time differential geometry, game theory, signal processing, causal, and quantum labs.',
    bullets: [
      'Module 1 — Ollivier-Ricci Curvature: Detects negative-curvature mule bottlenecks across payment graphs.',
      'Module 2 — Nash Equilibrium War-Game: Solves attacker-vs-defender minimax strategies via Fictitious Play.',
      'Module 3 — Spectral Botnet Sonar: Applies Radix-2 FFT over inter-arrival times to spot periodic bot heartbeats.',
      'Module 4 & 5 — Causal DAG do(X) & Post-Quantum ML-DSA: Isolates true fraud causes and seals ₹ transfers with a 3D spinning lattice cube.',
    ],
    howToUse: 'Click "Security Math Lab" in the top header or left rail to inspect and perturb all 5 live math engines.',
    keyMetrics: [
      { label: 'Render Target', value: '60 FPS Procedural' },
      { label: 'Unit-Tested Math', value: '100% Pure TS Core' },
      { label: 'Interactive Modes', value: '5 Live Controls' },
    ],
    flowchart: {
      caption: 'Frontier Security Math Lab 5-Engine Suite',
      layout: 'pipeline',
      steps: [
        { code: 'κ', label: 'Ricci Curve', detail: 'Graph Bottlenecks', tone: 'cyan' },
        { code: '⚔', label: 'Nash Game', detail: 'Minimax Simplex', tone: 'rose' },
        { code: 'FFT', label: 'Sonar 4 Hz', detail: 'Bot Harmonics', tone: 'amber' },
        { code: 'do', label: 'Causal DAG', detail: 'Sever Confounders', tone: 'violet' },
        { code: 'PQ', label: 'ML-DSA Cube', detail: 'Level 3 Lattice', tone: 'emerald' },
      ],
    },
  },
  {
    page: 45,
    section: '3D Defense & Math',
    kicker: 'Slide 45 · Engine 1 — Differential Geometry',
    title: 'Ollivier-Ricci Curvature (κ) & Bottleneck Lens',
    subtitle:
      'Measure discrete graph curvature across payment edges to separate dense legitimate merchant clusters from narrow money-mule bridges.',
    bullets: [
      'Jaccard / Wasserstein Neighborhood Overlap: Computes `κ(x, y)` cleanly on every edge between customers, devices, and shops.',
      'Positive vs. Negative Signature: Dense normal neighborhoods yield positive curvature (`κ > +0.15`), while mule funnels yield sharp negative curvature (`κ < -0.20`).',
      'Ricci Curvature Lens Toggle: Toggle on the 2D Payment Map to warp negative-curvature bottlenecks inward with pulsing gravitational rings.',
      'Accelerating Packet Physics: Shows illicit Rupee funds rushing rapidly across stretched bottleneck bridges.',
    ],
    howToUse: 'Toggle "Ricci Curvature Lens" on the 2D Payment Map toolbar or inspect live κ readings inside Security Math Lab.',
    flowchart: {
      caption: 'Ollivier-Ricci Topological Bottleneck Detection',
      layout: 'pipeline',
      steps: [
        { code: 'N(x)', label: 'Neighbors', detail: '1-Hop Node Sets', tone: 'cyan' },
        { code: 'W1', label: 'Overlap Dist', detail: 'Jaccard / Transport', tone: 'violet' },
        { code: 'κ<0', label: 'Pinch Bridge', detail: 'Negative Curvature', tone: 'rose' },
        { code: '⚡', label: 'Lens Alert', detail: 'Warp + Field Rings', tone: 'amber' },
      ],
    },
  },
  {
    page: 46,
    section: '3D Defense & Math',
    kicker: 'Slide 46 · Engine 2 — Game Theory',
    title: 'Adversarial Nash Equilibrium War-Game (Minimax Fictitious Play)',
    subtitle:
      'Model an adaptive cyber attacker against AegisPay’s defender mix in real time using iterative fictitious play over probability simplices.',
    bullets: [
      'Continuous Strategy Updates: Defender shifts probability weight across 3DS Step-Up, Velocity Caps, Escrow Hold, and Silent ML Audit.',
      'Adaptive Attacker Response: Red-team agent probes Smurfing, BIN Spray, Geo-Spoofing, and Mule Cycling against current defenses.',
      'Releash Red Team Perturbation: Inject a coordinated attack surge and watch both players converge back toward a mixed Nash Equilibrium.',
      'Real-Time Payoff Matrix & Canvas Plot: Visualizes defender regret decay and equilibrium stability at 60 FPS.',
    ],
    howToUse: 'Open "Security Math Lab" and click "Unleash Red-Team Attack" to perturb strategies and watch equilibrium converge.',
    flowchart: {
      caption: 'Minimax Fictitious Play Equilibrium Loop',
      layout: 'cycle',
      steps: [
        { code: 'A', label: 'Attacker Mix', detail: 'Smurf / Spoof / Ring', tone: 'rose' },
        { code: 'D', label: 'Defender Mix', detail: 'Escrow / 3DS / Cap', tone: 'cyan' },
        { code: 'BR', label: 'Best Response', detail: 'Regret Minimization', tone: 'violet' },
        { code: '★', label: 'Nash Balance', detail: 'Simplex Converged', tone: 'emerald' },
      ],
    },
  },
  {
    page: 47,
    section: '3D Defense & Math',
    kicker: 'Slide 47 · Engine 3 — Signal Processing',
    title: 'Spectral Botnet Sonar (Radix-2 FFT & 1/f^α Spectrogram)',
    subtitle:
      'Transform payment inter-arrival timings into the frequency domain using Radix-2 Fast Fourier Transform to expose rhythmic botnets.',
    bullets: [
      'Natural Human `1/f` Pink Noise: Organic shopper checkouts follow fractal `1/f^α` spectral slopes with no sharp periodic spikes.',
      'Periodic Botnet Harmonics: Automated cron scripts and botnets emit crisp narrowband frequency spikes (such as a `4.0 Hz` pulse).',
      'Live Waveform + Rolling Waterfall Heatmap: Watch the horizontal time-domain wave spike and the spectrogram band glow on detection.',
      'Inject Bot Attack Pulse Button: Inject a synthetic 4 Hz botnet burst live to verify FFT harmonic peak detection.',
    ],
    howToUse: 'Click "Inject Bot Attack Pulse" in Security Math Lab and watch the 4 Hz harmonic spike illuminate the waterfall heatmap.',
    flowchart: {
      caption: 'Radix-2 FFT Botnet Harmonic Detection',
      layout: 'pipeline',
      steps: [
        { code: 'Δt', label: 'Timing Stream', detail: '64-Sample Buffer', tone: 'cyan' },
        { code: 'FFT', label: 'Radix-2 FFT', detail: 'Time -> Frequency', tone: 'violet' },
        { code: '4Hz', label: 'Peak Ratio', detail: 'Harmonic vs 1/f', tone: 'rose' },
        { code: '🚨', label: 'Bot Flagged', detail: 'Light Up Heatmap', tone: 'amber' },
      ],
    },
  },
  {
    page: 48,
    section: '3D Defense & Math',
    kicker: 'Slide 48 · Engine 4 — Causal Inference',
    title: 'Causal Discovery DAG & Pearl’s do(X) Intervention Engine',
    subtitle:
      'Separate genuine root fraud causes from spurious correlations using interactive causal graph interventions.',
    bullets: [
      'Causal Directed Acyclic Graph: Links `VIP_Travel`, `Foreign_IP`, `Device_Spoof`, `Merchant_MCC`, and `Velocity_Burst` toward `True_Fraud_P`.',
      'Pearl’s `do(X)` Surgery Operator: Click any node button (`do(VIP_Travel)`, `do(Device_Spoof)`) to sever all incoming confounding arrows mathematically.',
      'Spurious Confounder Elimination: Proves when high VIP travel is harmless once device spoofing is ruled out, cutting false declines.',
      'Live Bias Counter: Displays exact difference between Surface Correlation Risk (%) and True Causal Risk (%).',
    ],
    howToUse: 'Click any node toggle under the Causal DAG in Security Math Lab to compare `Observe` vs `do(X)` true causal risk.',
    flowchart: {
      caption: 'Pearl do-Calculus Causal Intervention Flow',
      layout: 'pipeline',
      steps: [
        { code: 'G', label: 'Causal DAG', detail: 'Nodes & Confounders', tone: 'cyan' },
        { code: 'do', label: 'Apply do(X)', detail: 'Cut Incoming Edges', tone: 'violet' },
        { code: 'P*', label: 'Propagate', detail: 'Updated Posterior', tone: 'amber' },
        { code: '✓', label: 'True Cause', detail: 'Remove False Bias', tone: 'emerald' },
      ],
    },
  },
  {
    page: 49,
    section: '3D Defense & Math',
    kicker: 'Slide 49 · Engine 5 — Post-Quantum Security',
    title: 'Post-Quantum Bank Signature Lock (ML-DSA / 3D Lattice Cube)',
    subtitle:
      'Protect large Rupee settlements against future quantum computers using NIST-aligned lattice signature cryptography.',
    bullets: [
      'Interactive 3D Spinning Lattice Cube: Continuously rotates a high-dimensional lattice projection (`256x5` Safe Grid) inside Security Math Lab.',
      'Sub-Millisecond Verification: Emits deterministic NIST Level 3 receipt hashes with ~0.39 ms signature verification speed.',
      'Seal Large Payment (₹2,50,000) Test: Fires an energetic purple quantum shockwave across the 3D cube and logs the live signed receipt.',
      'Hybrid Mode Toggle: Runs alongside classical SHA-256 Merkle proofs so legacy and post-quantum checks verify together.',
    ],
    howToUse: 'Click "Seal Large Payment (₹2,50,000)" in Security Math Lab to trigger the 3D lattice shockwave and inspect the ML-DSA receipt.',
    keyMetrics: [
      { label: 'Lattice Matrix', value: '256x5 Safe Grid' },
      { label: 'Verify Latency', value: '0.39 ms (Level 3)' },
      { label: 'Seal Trigger', value: '≥ ₹10,000 Transfers' },
    ],
    flowchart: {
      caption: 'Post-Quantum ML-DSA Settlement Signing',
      layout: 'pipeline',
      steps: [
        { code: '₹', label: 'High-Value Tx', detail: '₹10,000+ / ₹2.5L', tone: 'cyan' },
        { code: 'M', label: 'Lattice Poly', detail: '256x5 Matrix', tone: 'violet' },
        { code: '⚡', label: '3D Shockwave', detail: 'Visual Cube Seal', tone: 'amber' },
        { code: 'L3', label: 'NIST Level 3', detail: 'Tamper-Proof Hash', tone: 'emerald' },
      ],
    },
  },
  {
    page: 50,
    section: '3D Defense & Math',
    kicker: 'Slide 50 · Cross-System Lattice Integration',
    title: 'Automatic Post-Quantum Seals on High-Value Money Records',
    subtitle:
      'Bridge the Security Math Lab directly with Money Records so large settlements automatically carry quantum-resistant signatures.',
    bullets: [
      'Automatic High-Value Hook: Sending a Rupee transfer ≥ ₹10,000 (or running a 50x Retry Storm) in Money Records invokes the ML-DSA signer.',
      'Dual-Canvas Lattice Display: Both Money Records and Security Math Lab share the live `sharedMlDsaEngine` event bus.',
      'Live Signature Receipts Table: Displays Snowflake ID, Rupee amount sealed, verification time, and NIST Level 3 status.',
      'Zero Checkout Delay: Post-quantum signing completes in < 1 ms without slowing customer authorizations.',
    ],
    howToUse: 'Send a ₹15,000 payment in "Money Records" and watch the Lattice Cube card pulse violet with the new receipt.',
    flowchart: {
      caption: 'Cross-Tab Quantum Settlement Event Bus',
      layout: 'pipeline',
      steps: [
        { code: 'LD', label: 'Ledger Commit', detail: 'Amount ≥ ₹10,000', tone: 'cyan' },
        { code: 'EB', label: 'Shared Engine', detail: 'mlDsa.sign()', tone: 'violet' },
        { code: 'CB', label: '3D Cube Pulse', detail: 'Violet Shockwave', tone: 'rose' },
        { code: 'RC', label: 'Receipt Saved', detail: 'Verify: 0.39 ms', tone: 'emerald' },
      ],
    },
  },
  {
    page: 51,
    section: '3D Defense & Math',
    kicker: 'Slide 51 · Graphics & Performance Architecture',
    title: '60 FPS Software-Safe Canvas & WebGL Rendering Architecture',
    subtitle:
      'Engineered to stay fast, flicker-free, and responsive across GPU desktops, laptops, tablets, and headless review environments.',
    bullets: [
      'Visibility-Gated Render Loops: Heavy Three.js and 2D physics loops automatically pause when tabs are hidden so CPU stays cool.',
      'ResizeObserver Sync: Automatically adapts canvas backing resolution (`devicePixelRatio` capped cleanly) on drawer toggle or device switch.',
      'ForceAtlas2 Worker & Fast Canvas Batching: Keeps 2D graphs responsive even during high-volume DDoS or Collusion Ring stress bursts.',
      'Zero Memory Leaks: Properly disposes geometries, materials, animation frames, and Web Audio nodes on teardown.',
    ],
    howToUse: 'Switch rapidly between Payment Map, 3D Bank & Servers, Live Hacker Defense, and Security Math Lab to observe smooth transitions.',
    flowchart: {
      caption: '60 FPS Visibility-Aware Render Loop',
      layout: 'cycle',
      steps: [
        { code: 'AF', label: 'rAF Scheduler', detail: '16.6ms Frame Budget', tone: 'cyan' },
        { code: 'VG', label: 'Visible Check', detail: 'Skip Hidden Tabs', tone: 'amber' },
        { code: 'GL', label: 'WebGL / 2D', detail: '3D + Particles', tone: 'violet' },
        { code: 'RO', label: 'Auto Resize', detail: 'Zero Clip / Blurriness', tone: 'emerald' },
      ],
    },
  },

  // ===========================================================================
  // CHAPTER 05: OPERATIONS, TELEMETRY & CREDITS (Slides 52 – 60)
  // ===========================================================================
  {
    page: 52,
    section: 'Operations & Credits',
    kicker: 'Slide 52 · Chapter 05 — Operations, Disputes & SRE Reporting',
    title: 'System Health Telemetry & Live Moving Redis/Kafka Gauges',
    subtitle:
      'Watch real-time gateway latency percentiles, stateful Redis hit ratios, and Kafka consumer lag react live to every attack and load spike.',
    bullets: [
      'Genuine Moving Dual Gauges: ECharts speedometer needles animate dynamically as rolling Redis cache hit % and Kafka backlog shift.',
      'p50 / p95 / p99 Latency Curves: Track tail-latency spikes immediately when injecting DDoS or Shard Outage chaos scenarios.',
      'Real-Time Throughput Bar: Displays current Rupee payments per second alongside blocked card totals.',
      'Click Top CPU/GPU Pill Anytime: Jumps straight from the top KPI bar into System Health diagnostics.',
    ],
    howToUse: 'Open "System Health" and run any stress scenario from "Test Attacks" to watch the Redis & Kafka needles respond live.',
    keyMetrics: [
      { label: 'Stream Cadence', value: '1.5s WebSocket' },
      { label: 'Target p99', value: '< 35 ms Nominal' },
      { label: 'Live Gauges', value: 'Redis + Kafka ECharts' },
    ],
    flowchart: {
      caption: 'Live Telemetry Collection & Gauge Pipeline',
      layout: 'pipeline',
      steps: [
        { code: 'WS', label: 'Stream Tick', detail: 'Every 1,500 ms', tone: 'cyan' },
        { code: 'RD', label: 'Redis Window', detail: 'Rolling Hit %', tone: 'emerald' },
        { code: 'KF', label: 'Kafka Queue', detail: 'Stateful Lag', tone: 'violet' },
        { code: 'EC', label: 'ECharts UI', detail: 'Live Needles', tone: 'amber' },
      ],
    },
  },
  {
    page: 53,
    section: 'Operations & Credits',
    kicker: 'Slide 53 · Infrastructure Balance & Hardware Monitoring',
    title: '6-Shard Write Heatmap & CPU / GPU Diagnostics',
    subtitle:
      'Inspect per-shard transaction load (`shard-pg-01` to `shard-pg-06`), hardware load percentages, and decoded 64-bit Snowflake IDs.',
    bullets: [
      '6-Shard Load Distribution: Confirms consistent hashing distributes writes cleanly—and highlights failover load shift when a shard drops.',
      'CPU & GPU Utilization Pill: Surfaces system compute pressure directly in the top ticker header.',
      'Interactive Snowflake Decoder: Inspect exact timestamp, worker node, datacenter, and sequence count of any transaction ID.',
      'Live Event Audit Table: Lists settled, challenged, escrowed, and blocked Rupee transactions chronologically.',
    ],
    howToUse: 'Click any recent payment inside System Health or click the Snowflake decoder button to inspect shard assignment and bit fields.',
    flowchart: {
      caption: 'Shard Balance & Hardware Diagnostic Loop',
      layout: 'pipeline',
      steps: [
        { code: 'HR', label: 'Hash Ring', detail: 'Route to S0–S5', tone: 'cyan' },
        { code: 'HM', label: 'Shard Heatmap', detail: 'Track Write Load', tone: 'amber' },
        { code: 'HW', label: 'CPU / GPU %', detail: 'Monitor Headroom', tone: 'violet' },
        { code: 'SF', label: 'Bit Decoder', detail: 'Verify Origin Shard', tone: 'emerald' },
      ],
    },
  },
  {
    page: 54,
    section: 'Operations & Credits',
    kicker: 'Slide 54 · Dispute Resolution Desk',
    title: 'Dispute Cases — Altered Receipt Detection & Evidence Bundles',
    subtitle:
      'Cross-check uploaded customer or merchant receipts against tamper-proof Rupee ledger records to catch altered invoices automatically.',
    bullets: [
      'Sample Altered Receipt Demo: Load a built-in tampered receipt with one click or upload your own PNG/JPG/PDF receipt.',
      'Automatic Ledger Cross-Check: Flags mismatched Rupee totals, altered tax amounts, timestamp drift, or offshore terminal spoofing.',
      'Visa 10.4 / Mastercard 4837 Rebuttals: Generates clear, evidence-backed verdicts (`TAMPERING_DETECTED`, `ESCALATED`).',
      'Human-in-the-Loop Override Buttons: Analysts can confirm Escrow Hold, Approve Settlement, or Escalate to Fraud Review.',
    ],
    howToUse: 'Open "Dispute Cases", click "Load Sample Altered Receipt", then run the Receipt Check to inspect flagged discrepancies.',
    flowchart: {
      caption: 'Multimodal Dispute Forensics Workflow',
      layout: 'pipeline',
      steps: [
        { code: 'UP', label: 'Load Receipt', detail: 'Sample or Upload', tone: 'cyan' },
        { code: 'XC', label: 'Compare Books', detail: 'Check ₹ & Time', tone: 'amber' },
        { code: '⚠', label: 'Spot Tamper', detail: 'Flag Mismatches', tone: 'rose' },
        { code: '📋', label: 'Close Case', detail: 'Evidence + HITL', tone: 'emerald' },
      ],
    },
  },
  {
    page: 55,
    section: 'Operations & Credits',
    kicker: 'Slide 55 · Analyst Productivity',
    title: 'Forensics Details Drawer, What-If Boundary & Quick Actions',
    subtitle:
      'Inspect every selected node or payment, calculate exact counterfactual flip points, and trigger rapid containment tools from the right rail.',
    bullets: [
      'Details & What-If Tab: Shows selected customer/merchant metadata, Shortest-Path Tracer, SHAP bars, ZK-KYC badge, and 8-cell DNA strip.',
      'What-If Flip Explorer: Calculates the exact Rupee amount or risk score change needed to flip between Approve, 3DS Check, and Block.',
      'Quick Actions Tab: Provides one-click analyst tools (`isolateGraphNode`, `runCycleDetection`, `simulateAttackScenario`, `executeEscrowHold`).',
      'Instant Cross-Link: Jump directly from any high-risk payment in the drawer straight into Dispute Cases or ISO 8583 Wire view.',
    ],
    howToUse: 'Click any circle on the 2D Payment Map or click "Details" in the top header to inspect live SHAP and What-If metrics.',
    flowchart: {
      caption: 'Analyst Rapid Investigation Workflow',
      layout: 'pipeline',
      steps: [
        { code: '🔍', label: 'Select Entity', detail: '2D Map or Search', tone: 'cyan' },
        { code: '📊', label: 'Read SHAP/DNA', detail: 'Check Risk Drivers', tone: 'violet' },
        { code: '⚖', label: 'What-If Lab', detail: 'See Flip Boundary', tone: 'amber' },
        { code: '⚡', label: 'Quick Action', detail: 'Isolate or Hold ₹', tone: 'emerald' },
      ],
    },
  },
  {
    page: 56,
    section: 'Operations & Credits',
    kicker: 'Slide 56 · Automated Incident Copilot',
    title: 'War-Room Smart Copilot & Autonomous Resolver',
    subtitle:
      'Ask plain-English operational questions inside Dispute Cases and let the server copilot inspect telemetry and execute safe remediation tools.',
    bullets: [
      'Natural-Language Copilot Prompt: Ask "Run a quick health check and isolate suspicious nodes" inside the Dispute Cases copilot panel.',
      'Deterministic Tool Calling: Executes verified tools like `runCycleDetection`, `isolateGraphNode`, and `executeEscrowHold` on the server.',
      'Zero Provider Dependency: Works seamlessly via Gemini, Groq free-plan auto-selection, or clean built-in audit logic.',
      'Autonomous Security Audit Mode: Runs a full system check over ACID ledger balance, shard quorum, and active fraud rings in one click.',
    ],
    howToUse: 'Open "Dispute Cases" and test the "Autonomous Safety Check" or send a prompt in the Copilot panel.',
    flowchart: {
      caption: 'War-Room Copilot Tool Execution Flow',
      layout: 'pipeline',
      steps: [
        { code: '💬', label: 'Plain Prompt', detail: 'Ask Copilot', tone: 'cyan' },
        { code: 'AI', label: 'Plan Tools', detail: 'Gemini + Groq', tone: 'violet' },
        { code: '⚙', label: 'Run on Server', detail: 'Isolate / Verify', tone: 'amber' },
        { code: '✓', label: 'Report Result', detail: 'Update UI State', tone: 'emerald' },
      ],
    },
  },
  {
    page: 57,
    section: 'Operations & Credits',
    kicker: 'Slide 57 · Chaos Engineering',
    title: 'Stress & Chaos Test Drawer (6 Attack & Outage Scenarios)',
    subtitle:
      'Prove resilience under live simulated cyber attacks, database crashes, and network partitions right from the top header.',
    bullets: [
      '6 Chaos Scenarios: Normal Traffic, Collusion Fraud Ring, Card-Testing DDoS, Adversarial Smurfing, Database Shard Outage, and Geo-Velocity Spoofing.',
      'Live Graph & Telemetry Impact: Immediately spawns pulsing rings, spikes latency curves, shifts PSI drift, and activates 3D packet storms.',
      'Shard Partition & Recovery: Combine chaos modes with Split-Brain Partitioning to stress-test 4/6 Raft consensus.',
      'Instant Reset to Normal: Return to healthy baseline traffic with a single click.',
    ],
    howToUse: 'Click "Test Attacks" in the top bar, toggle any scenario, and watch every tab react across the platform.',
    imageUrl: raftSplitBrainImg,
    imageAlt: 'Split-brain chaos simulation isolating minority shards while majority Raft quorum remains operational',
    imageCaption: 'Chaos Engineering Lab Testing Fraud Attacks, DDoS Bursts & Shard Outages Live',
  },
  {
    page: 58,
    section: 'Operations & Credits',
    kicker: 'Slide 58 · Incident Documentation',
    title: 'One-Click Cryptographic SRE Postmortem Export (.md)',
    subtitle:
      'Compile live TPS, latency, Redis/Kafka gauges, Merkle root hash, Raft state, and remediation checklists into a clean Markdown report.',
    bullets: [
      'Instant Snapshot Capture: Reads live TPS, p99 latency, active chaos scenario, Merkle Root hash, and Raft quorum health.',
      'Structured SRE Template: Includes Incident Summary, Financial Integrity Proof (`SUM(Debits) == SUM(Credits)`), Active Rings, and Action Items.',
      'Timestamped `.md` Download: Saves `aegispay-sre-postmortem-YYYY-MM-DD....md` straight to your device.',
      'Audit & Compliance Ready: Ideal for engineering reviews, security audits, and academic project documentation.',
    ],
    howToUse: 'Open the "Test Attacks" drawer (or System Health) and click "Export Incident Postmortem (.md)".',
    flowchart: {
      caption: 'Automated SRE Postmortem Compilation',
      layout: 'pipeline',
      steps: [
        { code: '📸', label: 'Snapshot', detail: 'TPS + p99 + Chaos', tone: 'cyan' },
        { code: '🔐', label: 'Seal Hash', detail: 'Merkle + Raft Quorum', tone: 'violet' },
        { code: '📝', label: 'Format MD', detail: 'Incident Timeline', tone: 'amber' },
        { code: '⬇', label: 'Save .md', detail: 'Download Report', tone: 'emerald' },
      ],
    },
  },
  {
    page: 59,
    section: 'Operations & Credits',
    kicker: 'Slide 59 · 10-Minute Full Feature Walkthrough Guide',
    title: 'Complete 10-Minute Demo Tour & Reviewer Evaluation Checklist',
    subtitle:
      'Follow this exact 14-chapter sequence (matching our 10:00 HD video tour) to demonstrate every capability of AegisPay seamlessly.',
    bullets: [
      '0:00–2:58 (Core & 3D Defense): Tour Home, 70-slide deck, Sign In (001/001), 2D/3D Maps, 3D Live Hacker Defense + Bank ₹ Refund, and 5 Frontier Math engines.',
      '2:58–6:00 (AI, Ledger & Help): Tune Risk Strictness, test Bot Check, backtest 5,000 ₹ rules, run 50x Retry Storm, inspect ISO 8583 + ZK-KYC, and parse a PDF.',
      '6:00–8:00 (VOPR DST & 2-Phase Ledger): Run 1,000-Tick VOPR Fault Fuzz, replay failing seed #404911, reserve a PENDING ₹ hold, and capture the 97.1/2.4/0.5% split.',
      '8:00–10:00 (Saga, CoDel & Jepsen): Crash mid-saga to prove 0 duplicate TXN-PROV credits, fire 10x Flash-Sale Surge, and catch the Jepsen race bug violation.',
    ],
    howToUse: 'Play the 10-minute HD Walkthrough Video on the Home Page or jump directly to any of the 14 timestamped chapters.',
    flowchart: {
      caption: '10-Minute Complete Website Evaluation Roadmap',
      layout: 'pipeline',
      steps: [
        { code: '01', label: '0:00–2:58', detail: '3D Defense + 5 Math', tone: 'cyan' },
        { code: '02', label: '2:58–6:00', detail: 'ML, Ledger, ZKP, AI', tone: 'violet' },
        { code: '03', label: '6:00–8:00', detail: 'VOPR + 2-Phase Split', tone: 'emerald' },
        { code: '04', label: '8:00–9:00', detail: 'Saga WAL Crash Test', tone: 'amber' },
        { code: '05', label: '9:00–10:00', detail: 'CoDel + Jepsen Catch', tone: 'rose' },
      ],
    },
  },
  // ===========================================================================
  // CHAPTER 06: DISTRIBUTED CORE & DST LAB (Slides 60 – 69)
  // ===========================================================================
  {
    page: 60,
    section: 'Distributed Core & DST',
    kicker: 'Chapter 06 · Core Banking Distributed Infrastructure',
    title: 'Distributed Core & Deterministic Simulation Testing (DST) Lab',
    subtitle:
      'Five TigerBeetle-grade distributed systems engines engineered for deterministic fault verification, atomic two-phase Rupee settlement, durable sagas, adaptive load shedding, and live linearizability checking.',
    bullets: [
      'Engine 1 — VOPR DST Simulator: Seeded Mulberry32 PRNG, virtual monotonic clock, fault-injecting network router, and 3-replica Raft-style failover.',
      'Engine 2 — Two-Phase Pending Ledger: 4 immutable Rupee counters per account with auto-expiring PENDING holds and indivisible 97.1% / 2.4% / 0.5% linked captures.',
      'Engine 3 — Durable Dispute Saga FSM: Write-Ahead Log (WAL) checkpointing that proves zero duplicate TXN-PROV provisional credits across mid-saga worker crashes.',
      'Engines 4 & 5 — GCRA + CoDel & Jepsen Verifier: O(1) TAT rate limiting, 10ms sojourn Tier-3 shedding, and a live 4-client linearizability checker.',
    ],
    howToUse: 'Click "DST Core Lab" in the top bar (or "Distributed Core & DST" in the left menu) to interact with all 5 60 FPS engines.',
    keyMetrics: [
      { label: 'DST PRNG', value: 'Mulberry32 Seeded' },
      { label: 'Atomic Split', value: '97.1 / 2.4 / 0.5%' },
      { label: 'Tier-1 SLA', value: 'p99 < 18 ms' },
    ],
    flowchart: {
      caption: 'Five Pillars of the AegisPay Distributed Core & DST Lab',
      layout: 'pipeline',
      steps: [
        { code: '01', label: 'VOPR DST', detail: '1,000-Tick Fuzz', tone: 'cyan' },
        { code: '02', label: '2-Phase ₹', detail: 'Hold & Linked Split', tone: 'emerald' },
        { code: '03', label: 'WAL Saga', detail: '0 Duplicate Credits', tone: 'violet' },
        { code: '04', label: 'GCRA/CoDel', detail: 'Shed Tier-3 @10ms', tone: 'amber' },
        { code: '05', label: 'Jepsen', detail: 'Catch Race Bugs', tone: 'rose' },
      ],
    },
  },
  {
    page: 61,
    section: 'Distributed Core & DST',
    kicker: 'Slide 61 · Deterministic Simulation Testing (Engine 01)',
    title: 'VOPR Simulator: Seeded Virtual Time & Reproducible Chaos',
    subtitle:
      'Eliminate flaky concurrency bugs by driving an entire 3-replica payment cluster from one single-threaded Mulberry32 seed and virtual clock.',
    bullets: [
      'Bit-Exact Determinism: Identical integer seeds (e.g., #849201 or #404911) reproduce the exact same packet drops, reorderings, and commit indices every run.',
      'Virtual Monotonic Clock: Advances virtualTimeMs deterministically at 1x, 10x, or 100x time dilation so hours of faults run in milliseconds.',
      'Fault-Injecting Virtual Router: Adjust Packet Drop % (0–50%) and Packet Reorder % (0–50%) live while watching glowing proposals traverse the mesh.',
      '1,000-Tick Fault Fuzz: Executes 1,000 ticks of automated partitions, primary SIGKILL crashes, and WAL catch-up in one click.',
    ],
    howToUse: 'Enter any integer seed, click "Run 1,000-Tick Fault Fuzz", or press "Replay Failing Seed (#404911)" to reproduce high-chaos recovery.',
    flowchart: {
      caption: 'VOPR Single-Threaded Deterministic Tick Loop',
      layout: 'cycle',
      steps: [
        { code: 'SEED', label: 'Mulberry32 PRNG', detail: 'Deterministic RNG', tone: 'cyan' },
        { code: 'NET', label: 'Virtual Router', detail: 'Drop / Reorder / Split', tone: 'amber' },
        { code: 'RAFT', label: '3 Replicas', detail: '2/3 Majority Quorum', tone: 'violet' },
        { code: 'INV', label: 'Assert Strip', detail: '0 Violations Verified', tone: 'emerald' },
      ],
    },
  },
  {
    page: 62,
    section: 'Distributed Core & DST',
    kicker: 'Slide 62 · Automatic Leader Failover & External Invariants',
    title: '3-Replica Consensus, Failover & External Invariant Strip',
    subtitle:
      'Whenever Replica-0 is partitioned or crashed, Replica-1 and Replica-2 elect a new Primary immediately without losing a single acknowledged Rupee write.',
    bullets: [
      'Live Asymmetric Partition Wall: Clicking "Partition Primary" isolates Replica-0 behind an amber dashed barrier and triggers a Term increment.',
      'Zero Lost Writes Guarantee: Every transaction acknowledged to the Client must already reside on a 2/3 majority quorum before commit confirmation.',
      'Conservation of Funds Check: Verifies the total Rupee pool across healthy replicas remains strictly invariant across crashes and heals.',
      'Strict Serializability Strip: Continuously asserts Strict Serializability, Conservation of Funds, and Zero Lost Writes as PASS badges.',
    ],
    howToUse: 'Toggle "Partition Primary" or "Crash Primary" and watch Replica-1 take leadership while committed entries keep climbing cleanly.',
    imageUrl: raftSplitBrainImg,
    imageAlt: 'Three-replica consensus and automatic failover visualization',
    imageCaption: 'VOPR 3-Replica Majority Quorum & Automatic Leader Election Under Asymmetric Partition',
  },
  {
    page: 63,
    section: 'Distributed Core & DST',
    kicker: 'Slide 63 · TigerBeetle Accounting Model (Engine 02)',
    title: 'Two-Phase Pending Reservations & 4 Immutable Counters',
    subtitle:
      'Separating pending holds from posted settlement prevents double-spends during hotel/merchant pre-authorizations without mutable overwrites.',
    bullets: [
      'Four Immutable Account Counters: Every account tracks debits_pending, debits_posted, credits_pending, and credits_posted in exact paise.',
      'Instant Available Balance Formula: available_balance = credits_posted - debits_posted - debits_pending, updated atomically on every reservation.',
      'POST /v1/authorizations with timeout_ms: Reserves funds in PENDING state with a live 60 FPS countdown progress bar (8s / 15s / 30s).',
      'Automatic Hold Expiry & POST /v1/voids: Uncaptured holds automatically expire at 0.0s (or via manual Void), restoring 100% of available Rupee funds.',
    ],
    howToUse: 'Enter a Rupee amount (e.g., ₹15,000), select 8,000 ms timeout, click "Reserve PENDING Hold", and watch the live countdown bar.',
    flowchart: {
      caption: 'Two-Phase Reservation Lifecycle (PENDING → POST / VOID / EXPIRED)',
      layout: 'branch',
      steps: [
        { code: 'HOLD', label: 'POST /v1/authorizations', detail: '+debits_pending (TTL)', tone: 'amber' },
        { code: 'CAP', label: 'POST /v1/captures', detail: 'Atomic 3-Way Split', tone: 'emerald' },
        { code: 'VOID', label: 'POST /v1/voids', detail: 'Release Pending Hold', tone: 'cyan' },
        { code: 'TTL', label: 'Auto-Expiry @0.0s', detail: 'Restore Available ₹', tone: 'rose' },
      ],
    },
  },
  {
    page: 64,
    section: 'Distributed Core & DST',
    kicker: 'Slide 64 · Indivisible Multi-Leg Settlement',
    title: 'Atomic Linked-Transfer Capture Split (97.1% / 2.4% / 0.5%)',
    subtitle:
      'Capturing an authorization settles Merchant Net, Network Interchange, and Dispute Reserve Escrow inside one indivisible all-or-nothing ledger batch.',
    bullets: [
      '97.1% Merchant Net Credit: Flows directly into MERCHANT-APEX credits_posted upon POST /v1/captures.',
      '2.4% Card Network Interchange: Credited atomically to NETWORK-INTERCHANGE inside the exact same linked transfer ID (LTX-*).',
      '0.5% Dispute Reserve Escrow: Automatically funds DISPUTE-RESERVE to back future chargeback provisional credits.',
      'Zero Rounding Drift: Exact integer paise arithmetic guarantees SUM(Debits) == SUM(Credits) down to ₹0.01 on every single capture.',
    ],
    howToUse: 'Click "POST /v1/captures (97.1/2.4/0.5%)" on any active PENDING hold and inspect the three Rupee split chips and updated ledger table.',
    keyMetrics: [
      { label: 'Merchant Net', value: '97.1% Atomic' },
      { label: 'Interchange Fee', value: '2.4% Atomic' },
      { label: 'Dispute Escrow', value: '0.5% Atomic' },
    ],
    flowchart: {
      caption: 'Indivisible Linked-Transfer Settlement Batch (POST /v1/captures)',
      layout: 'branch',
      steps: [
        { code: '97.1%', label: 'Merchant Net', detail: 'MERCHANT-APEX Credit', tone: 'emerald' },
        { code: '2.4%', label: 'Network Fee', detail: 'NETWORK-INTERCHANGE', tone: 'cyan' },
        { code: '0.5%', label: 'Dispute Escrow', detail: 'DISPUTE-RESERVE Pool', tone: 'violet' },
        { code: 'ACID', label: 'Balanced Proof', detail: 'Debits == Credits ₹0', tone: 'amber' },
      ],
    },
  },
  {
    page: 65,
    section: 'Distributed Core & DST',
    kicker: 'Slide 65 · Durable Workflow Orchestration (Engine 03)',
    title: 'Durable Dispute & Chargeback Saga State Machine (FSM)',
    subtitle:
      'Long-running cardholder disputes span days of SLA deadlines and network representment reviews—modeled as a crash-proof finite state machine.',
    bullets: [
      '7 Explicit FSM States: AUTHORIZED → DISPUTE_OPENED → PROVISIONAL_CREDIT_ISSUED → EVIDENCE_SUBMITTED → REPRESENTMENT_REVIEW → MERCHANT_WIN | CHARGEBACK_FINAL.',
      'Compensating Ledger Posting (TXN-PROV): Initiating a chargeback debits the Merchant Dispute Reserve and credits Cardholder Provisional Credit immediately.',
      'Live Representment SLA Timer: Counts down the merchant evidence window live; if evidence is submitted in time, cryptographic proof triggers MERCHANT_WIN.',
      'Permanent Settlement Reversal: If the merchant loses or misses SLA, CHARGEBACK_FINAL locks the permanent Rupee refund to the cardholder.',
    ],
    howToUse: 'Click "1. Initiate Chargeback (Issue TXN-PROV)" in Engine 03, observe the glowing SVG state graph, then click "3. Submit Merchant Representment".',
    flowchart: {
      caption: 'Durable Chargeback Saga FSM Transitions',
      layout: 'pipeline',
      steps: [
        { code: 'OPEN', label: 'Dispute Opened', detail: 'Reason VISA-10.4', tone: 'cyan' },
        { code: 'PROV', label: 'TXN-PROV Credit', detail: 'Reserve → Cardholder', tone: 'violet' },
        { code: 'EVID', label: 'Representment', detail: '3DS2 + Device Proof', tone: 'amber' },
        { code: 'WIN', label: 'Final Decision', detail: 'Merchant Win / Loss', tone: 'emerald' },
      ],
    },
  },
  {
    page: 66,
    section: 'Distributed Core & DST',
    kicker: 'Slide 66 · Crash-Safe Idempotent Replay',
    title: 'Mid-Saga Worker Crash & Deterministic WAL Replay Proof',
    subtitle:
      'Proving financial workflows never double-refund a customer even when orchestration workers crash mid-flight and restart from disk.',
    bullets: [
      'Write-Ahead Log (WAL) Checkpoints: Every state transition persists a deterministic idempotency key (e.g., SAGA-400:PROVISIONAL_CREDIT_ISSUED).',
      'Simulate Worker Crash Mid-Saga: Kills the active saga worker mid-workflow and replays the durable WAL from step 0.',
      'Strictly 0 Duplicate Credits: Replay detects the committed TXN-PROV key, skips re-posting, and resumes cleanly at the exact interrupted state.',
      'Audit-Ready WAL Log: Every replay event is stamped (WAL REPLAY) in crimson/violet so auditors can verify exact crash recovery behavior.',
    ],
    howToUse: 'After initiating a chargeback, click "2. Simulate Worker Crash Mid-Saga" multiple times and confirm Provisional Credits stay strictly "1 · 0 Duplicates".',
    flowchart: {
      caption: 'Idempotent WAL Crash Recovery Proof',
      layout: 'cycle',
      steps: [
        { code: 'WAL', label: 'Commit Step Key', detail: 'SAGA:PROV_CREDIT', tone: 'violet' },
        { code: 'KILL', label: 'Worker Crash', detail: 'Process Interrupted', tone: 'rose' },
        { code: 'RPLY', label: 'Replay WAL Log', detail: 'Key Already Exists', tone: 'amber' },
        { code: 'SAFE', label: 'Skip & Resume', detail: '0 Duplicate Credits', tone: 'emerald' },
      ],
    },
  },
  {
    page: 67,
    section: 'Distributed Core & DST',
    kicker: 'Slide 67 · Traffic Shaping & Overload Protection (Engine 04)',
    title: 'O(1) GCRA Rate Limiter & CoDel Adaptive Load Shedding',
    subtitle:
      'Prevent flash-sale traffic spikes from starving critical payment captures by combining single-scalar GCRA math with Controlled Delay (CoDel) queue shedding.',
    bullets: [
      'O(1) GCRA Memory Footprint: Replaces heavy sliding-window arrays with a single Theoretical Arrival Time (tatMs) scalar per merchant key.',
      'Live TAT vs. Actual Arrival Canvas: Plots burst headroom against the delay tolerance ceiling (τ = 240ms) with cyan admitted and rose 429-limited arrivals.',
      'CoDel 10ms Queue Sojourn Threshold: Monitors real-time queue wait time rather than raw RPS, adapting instantly to backend database slowdowns.',
      'Priority-Aware Shedding: Under a 10x Flash-Sale Surge, immediately sheds TIER-3 (Analytics/History) with HTTP 503 Retry-After while keeping TIER-1 (Capture/Dispute) flat under 18ms p99.',
    ],
    howToUse: 'Click "⚡ Trigger 10x Flash-Sale Surge" and watch red Tier-3 shedding bands activate while the emerald Tier-1 p99 line stays smoothly below 18ms.',
    keyMetrics: [
      { label: 'GCRA State', value: 'O(1) Single Scalar' },
      { label: 'CoDel Limit', value: '10 ms Sojourn' },
      { label: 'Tier-1 Capture', value: '< 18 ms p99 Flat' },
    ],
    flowchart: {
      caption: 'GCRA Admission & CoDel Priority Load Shedding Pipeline',
      layout: 'branch',
      steps: [
        { code: 'T1', label: 'TIER-1 Capture', detail: 'Protected (<18ms p99)', tone: 'emerald' },
        { code: 'T2', label: 'TIER-2 Auth', detail: 'GCRA Burst Guarded', tone: 'cyan' },
        { code: 'T3', label: 'TIER-3 Analytics', detail: 'HTTP 503 Retry-After', tone: 'rose' },
        { code: '10ms', label: 'CoDel Monitor', detail: 'Queue Sojourn Guard', tone: 'amber' },
      ],
    },
  },
  {
    page: 68,
    section: 'Distributed Core & DST',
    kicker: 'Slide 68 · Formal Concurrency Verification (Engine 05)',
    title: 'Live Jepsen-Style Linearizability & Invariant Checker',
    subtitle:
      'Continuously prove that concurrent debits, credits, and reads across 4 parallel clients behave as if executed atomically in a strict total order.',
    bullets: [
      '60 FPS 4-Client Swimlane Timeline: Visualizes Client-1 through Client-4 invoke → response execution intervals in real time.',
      'Pessimistic Row Lock Protection: Under SELECT ... FOR UPDATE, concurrent debits serialize cleanly and never drive available_balance below ₹0.00.',
      'Inject Intentional Race Bug (Test Verifier): Disables row locking to prove the verifier is genuinely active—not a static green badge.',
      'Instant Crimson Halt: Immediately detects the exact overlapping Client-1 / Client-2 double-spend, flags NoNegativeAvailableBalance VIOLATION, and halts execution.',
    ],
    howToUse: 'Click "Inject Intentional Race Bug (Test Verifier)" to see the overlapping crimson conflict caught live, then click "Restore Safe Row Lock".',
    flowchart: {
      caption: 'Jepsen Concurrent History Safety Verification',
      layout: 'pipeline',
      steps: [
        { code: '4x', label: '4 Clients', detail: 'Parallel Debits/Reads', tone: 'cyan' },
        { code: 'LOCK', label: 'Row Lock Check', detail: 'SELECT FOR UPDATE', tone: 'violet' },
        { code: 'RACE', label: 'Inject Race Bug', detail: 'Overlap Detected!', tone: 'rose' },
        { code: 'HALT', label: 'Invariant Halt', detail: 'Balance >= ₹0 Guard', tone: 'emerald' },
      ],
    },
  },
  {
    page: 69,
    section: 'Distributed Core & DST',
    kicker: 'Slide 69 · Production Verification & REST v1 Architecture',
    title: 'End-to-End /v1/* APIs, Unit Tests & Zero-Defect Verification',
    subtitle:
      'Every distributed core engine is backed by deterministic Node unit tests and strict JSON Express v1 routes.',
    bullets: [
      'Real REST v1 Ledger Endpoints: POST /v1/authorizations, POST /v1/captures, POST /v1/voids, and POST /v1/sagas/* return verified JSON state.',
      'Guaranteed JSON Error Boundary: Dedicated /v1/* and /api/* middleware ensures API routes never return accidental HTML responses.',
      '49/49 Automated Unit Tests Passing: Deterministic node:test coverage across VOPR seeds, 2-phase splits, WAL crash replay, CoDel SLA, and Jepsen violations.',
      '60 FPS Smooth Performance: Throttled DOM syncing paired with requestAnimationFrame canvases keeps every telemetry graph responsive on desktop and mobile.',
    ],
    howToUse: 'Inspect live network responses in DevTools when clicking Reserve PENDING Hold, Capture, Void, or Initiate Chargeback in the DST Core Lab.',
    keyMetrics: [
      { label: 'REST Ledger API', value: '/v1/authorizations+' },
      { label: 'Unit Test Suite', value: '49 / 49 Passing' },
      { label: 'Canvas Frame Rate', value: '60 FPS Live' },
    ],
    flowchart: {
      caption: 'Full-Stack Distributed Core Architecture',
      layout: 'pipeline',
      steps: [
        { code: 'UI', label: '60 FPS Lab', detail: '4 Canvases + FSM SVG', tone: 'cyan' },
        { code: 'API', label: 'Express /v1/*', detail: 'JSON Auth/Cap/Saga', tone: 'violet' },
        { code: 'CORE', label: '5 Pure Engines', detail: 'Deterministic TS', tone: 'emerald' },
        { code: 'TEST', label: '49 Unit Tests', detail: 'Zero-Defect CI Proof', tone: 'amber' },
      ],
    },
  },
  {
    page: 70,
    section: 'Operations & Credits',
    kicker: 'Slide 70 · Project Attribution & Closing',
    title: 'Made by Ankur Upadhyay',
    subtitle:
      'Thank you for exploring AegisPay — a complete Rupee payment gateway, TigerBeetle-grade Distributed Core & DST Lab, 3D live hacker defense arena, and mathematical fraud intelligence platform.',
    bullets: [
      'Project Author & Architect: Ankur Upadhyay.',
      'Full Stack & Distributed Suite: TypeScript, Express v1 APIs, WebSockets, Three.js 3D, VOPR DST, Two-Phase Linked Ledger, WAL Dispute Sagas, GCRA + CoDel, Jepsen Verifier, and 5 Frontier Math Engines.',
      'Verified Reliability: 49/49 automated unit tests passing across distributed simulation invariants, atomic Rupee splits, 3D threat defense, and AI auto-selection.',
      'Resources Included: 70-Page PPTX/PDF User Manual (Dark & Light Themes) plus a full 10-Minute HD Demo Tour Video.',
    ],
    howToUse: 'Click "Sign In to Open Dashboards" (`001` / `001`) to test every dashboard live, or download the 70-page PPTX/PDF and 10-minute MP4.',
    keyMetrics: [
      { label: 'Created By', value: 'Ankur Upadhyay' },
      { label: 'Manual Deck', value: '70 Pages (PPTX/PDF)' },
      { label: 'Tour Video', value: '10:00 HD MP4' },
    ],
    imageUrl: archBlueprintImg,
    imageAlt: 'AegisPay closing architecture artwork — Made by Ankur Upadhyay',
    imageCaption: 'AegisPay Distributed Core, Rupee Payment & 3D Cyber Defense Suite — Made by Ankur Upadhyay',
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
        <text x="135" y="200" text-anchor="middle" fill="#E2E8F0" font-family="Inter, sans-serif" font-size="11.5">Adaptive Safety Engine</text>
        ${nodes}
      </svg>`;
  }

  const padX = 24;
  const gap = n >= 5 ? 12 : 16;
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
          <text x="${x + 8}" y="${topY + 62}" fill="${pal.title}" font-family="Inter, sans-serif" font-size="${n >= 5 ? 11.2 : 13.5}" font-weight="700">${escSvg(s.label)}</text>
          <line x1="${x + 8}" y1="${topY + 76}" x2="${x + bw - 8}" y2="${topY + 76}" stroke="${pal.stroke}" stroke-opacity="0.28" stroke-width="1" />
          <text x="${x + 8}" y="${topY + 103}" fill="${pal.text}" font-family="JetBrains Mono, monospace" font-size="${n >= 5 ? 8.3 : 10.6}">${escSvg(s.detail)}</text>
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
      <text x="${W / 2}" y="314" text-anchor="middle" fill="${subColor}" font-family="JetBrains Mono, monospace" font-size="10">AegisPay Architecture Flowchart · 60-Slide Executive Edition</text>
    </svg>`;
}
