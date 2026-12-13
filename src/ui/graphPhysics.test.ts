import assert from 'node:assert/strict';
import test from 'node:test';
import type { GraphNodeData } from '../engine/types.ts';
import {
  computeLinkDistance,
  computeMicroNodeRadius,
  computeNeighborhoodHops,
  computeQuadraticControlPoint,
  createInitialSimNodes,
  DEFAULT_FORCE_CONFIG,
  evalQuadraticBezier,
  runForceSimulation,
  shouldRenderNodeLabel,
} from './graphPhysics.ts';

test('computeMicroNodeRadius scales logarithmically within 4.5px to 9px', () => {
  assert.equal(computeMicroNodeRadius(10), 4.5);
  assert.equal(computeMicroNodeRadius(1), 4.5);
  const mid = computeMicroNodeRadius(1000);
  assert.ok(mid > 4.5 && mid < 9.0, `Expected mid radius between 4.5 and 9, got ${mid}`);
  assert.equal(computeMicroNodeRadius(10_000_000), 9.0);
});

test('computeLinkDistance stays within 95px-130px range', () => {
  const dDev = computeLinkDistance({ edgeType: 'DEVICE_LINK', txCount: 2, inFraudRing: false });
  const dPay = computeLinkDistance({ edgeType: 'PAYMENT', txCount: 1, inFraudRing: false });
  const dRing = computeLinkDistance({ edgeType: 'PAYMENT', txCount: 5, inFraudRing: true });
  assert.ok(dDev >= 95 && dDev <= 130);
  assert.ok(dPay >= 95 && dPay <= 130);
  assert.ok(dRing >= 95 && dRing <= 130);
});

test('runForceSimulation enforces 68px top safe-zone and collision separation', () => {
  const sampleNodes: GraphNodeData[] = Array.from({ length: 24 }, (_, idx) => ({
    id: `N-${idx}`,
    label: `Node ${idx}`,
    kind: idx % 4 === 0 ? 'MERCHANT' : 'CARDHOLDER',
    volumeUsd: 500 + idx * 1200,
    txCount: 4 + idx,
    baseRisk: 0.2,
    propagatedRisk: 0.25,
    communityId: 0,
    inFraudRing: idx < 3,
    sccId: idx < 3 ? 1 : null,
    country: 'SG',
    lat: 1.3,
    lng: 103.8,
  }));

  const bounds = {
    width: 900,
    height: 760,
    topSafeZone: DEFAULT_FORCE_CONFIG.topSafeZone,
    sidePadding: DEFAULT_FORCE_CONFIG.sidePadding,
    bottomPadding: DEFAULT_FORCE_CONFIG.bottomPadding,
  };

  const simNodes = createInitialSimNodes(sampleNodes, bounds);
  const links = sampleNodes.slice(1).map((n, idx) => ({
    source: sampleNodes[idx].id,
    target: n.id,
    distance: 110,
    strength: 0.08,
    inFraudRing: idx < 2,
  }));

  runForceSimulation(simNodes, links, bounds, 160, 0.9);

  for (const n of simNodes) {
    assert.ok(
      n.y >= DEFAULT_FORCE_CONFIG.topSafeZone + n.radius - 0.01,
      `Node ${n.id} drifted into top safe-zone: y=${n.y}, r=${n.radius}`,
    );
    assert.ok(n.x >= bounds.sidePadding + n.radius - 0.01);
    assert.ok(n.x <= bounds.width - bounds.sidePadding - n.radius + 0.01);
    assert.ok(n.y <= bounds.height - bounds.bottomPadding - n.radius + 0.01);
  }

  // Verify collision separation between all node pairs
  for (let i = 0; i < simNodes.length; i++) {
    for (let j = i + 1; j < simNodes.length; j++) {
      const a = simNodes[i];
      const b = simNodes[j];
      const dist = Math.hypot(b.x - a.x, b.y - a.y);
      const minExpected = a.radius + b.radius + DEFAULT_FORCE_CONFIG.collisionPadding - 2;
      assert.ok(
        dist >= minExpected,
        `Nodes ${a.id} and ${b.id} collided: dist=${dist.toFixed(2)} < ${minExpected.toFixed(2)}`,
      );
    }
  }
});

test('shouldRenderNodeLabel follows zoom > 1.8x, SCC ring, and hover/1-hop LoD rules', () => {
  assert.equal(
    shouldRenderNodeLabel({
      inFraudRing: false,
      isHovered: false,
      isSelected: false,
      isHop1Neighbor: false,
      isPathHighlighted: false,
      zoom: 1.0,
    }),
    false,
  );
  assert.equal(
    shouldRenderNodeLabel({
      inFraudRing: true,
      isHovered: false,
      isSelected: false,
      isHop1Neighbor: false,
      isPathHighlighted: false,
      zoom: 1.0,
    }),
    true,
  );
  assert.equal(
    shouldRenderNodeLabel({
      inFraudRing: false,
      isHovered: false,
      isSelected: false,
      isHop1Neighbor: true,
      isPathHighlighted: false,
      zoom: 1.0,
    }),
    true,
  );
  assert.equal(
    shouldRenderNodeLabel({
      inFraudRing: false,
      isHovered: false,
      isSelected: false,
      isHop1Neighbor: false,
      isPathHighlighted: false,
      zoom: 1.85,
    }),
    true,
  );
});

test('computeNeighborhoodHops returns exact 1-hop and 2-hop sets for hover spotlight', () => {
  const adj = new Map<string, Set<string>>([
    ['A', new Set(['B'])],
    ['B', new Set(['A', 'C'])],
    ['C', new Set(['B', 'D'])],
    ['D', new Set(['C'])],
  ]);

  const { hop1, hop2 } = computeNeighborhoodHops(adj, 'A');
  assert.deepEqual([...hop1], ['B']);
  assert.deepEqual([...hop2], ['C']);
  assert.equal(hop1.has('D'), false);
  assert.equal(hop2.has('D'), false);
});

test('quadratic Bezier control point curves away from straight midpoint and evaluates endpoints cleanly', () => {
  const cp = computeQuadraticControlPoint(100, 100, 220, 100, 0, 1);
  assert.equal(cp.cx, 160);
  assert.ok(Math.abs(cp.cy - 100) >= 12);

  const start = evalQuadraticBezier(100, 100, cp.cx, cp.cy, 220, 100, 0);
  const end = evalQuadraticBezier(100, 100, cp.cx, cp.cy, 220, 100, 1);
  assert.equal(start.x, 100);
  assert.equal(start.y, 100);
  assert.equal(end.x, 220);
  assert.equal(end.y, 100);
});
