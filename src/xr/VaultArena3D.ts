import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import type { HashRingNode } from '../engine/consistentHash.ts';
import type { ChaosScenario } from '../engine/types.ts';

export interface Arena3DTelemetryInput {
  tps: number;
  p99Ms: number;
  sccRings: number;
  balanced: boolean;
  scenario: ChaosScenario;
  merkleRootHash: string;
  totalDebitsCents: number;
  totalCreditsCents: number;
  kafkaLag: number;
  activePublishedRules: number;
  shards: HashRingNode[];
}

export type Arena3DSelection =
  | {
      kind: 'VAULT';
      merkleRootHash: string;
      balanced: boolean;
      totalDebitsCents: number;
      totalCreditsCents: number;
      tps: number;
      p99Ms: number;
      sccRings: number;
      activePublishedRules: number;
    }
  | {
      kind: 'SHARD';
      shard: HashRingNode;
      hashRangeHex: string;
      activeConnections: number;
      kafkaLag: number;
      p99Ms: number;
      loadPct: number;
      compromised: boolean;
    };

interface ShardTowerRig {
  index: number;
  group: THREE.Group;
  position: THREE.Vector3;
  statusVisorMat: THREE.MeshStandardMaterial;
  beaconMat: THREE.MeshStandardMaterial;
  bladeStripMat: THREE.MeshStandardMaterial;
  conduitMat: THREE.MeshStandardMaterial;
  haloMesh: THREE.Mesh;
  haloMat: THREE.MeshBasicMaterial;
  hitbox: THREE.Mesh;
}

interface PacketMotion {
  phase: number;
  speed: number;
  shardIdx: number;
  mode: 'ring' | 'conduit';
  laneOffset: number;
}

function detectSoftwareWebGl(gl: WebGLRenderingContext | WebGL2RenderingContext): boolean {
  const dbg = gl.getExtension('WEBGL_debug_renderer_info');
  const renderer = dbg ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || '') : '';
  return /swiftshader|llvmpipe|softpipe|mesa offscreen|angle.*swiftshader/i.test(renderer);
}

function createCyberGridTexture(anisotropy: number): THREE.CanvasTexture {
  const size = 512;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;

  // Deep obsidian base
  ctx.fillStyle = '#05070B';
  ctx.fillRect(0, 0, size, size);

  // Secondary ultraviolet sub-grid (#7C3AED at 11% opacity)
  const subStep = size / 8;
  ctx.strokeStyle = 'rgba(124, 58, 237, 0.13)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let i = 1; i < 8; i++) {
    const p = i * subStep + 0.5;
    ctx.moveTo(p, 0);
    ctx.lineTo(p, size);
    ctx.moveTo(0, p);
    ctx.lineTo(size, p);
  }
  ctx.stroke();

  // Primary electric cyan grid (#00F0FF at 24% opacity)
  ctx.strokeStyle = 'rgba(0, 240, 255, 0.25)';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(1.5, 0);
  ctx.lineTo(1.5, size);
  ctx.moveTo(0, 1.5);
  ctx.lineTo(size, 1.5);
  ctx.stroke();

  // Subtle intersection node glint
  ctx.fillStyle = 'rgba(0, 240, 255, 0.48)';
  ctx.fillRect(0, 0, 5, 5);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(34, 34);
  tex.anisotropy = Math.max(1, Math.min(16, anisotropy));
  return tex;
}

function createRadialGlowTexture(
  innerColor: string,
  midColor: string,
  outerColor: string,
): THREE.CanvasTexture {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(size / 2, size / 2, 4, size / 2, size / 2, size / 2);
  g.addColorStop(0, innerColor);
  g.addColorStop(0.45, midColor);
  g.addColorStop(1, outerColor);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

const COLOR_CYAN = new THREE.Color('#00F0FF');
const COLOR_VIOLET = new THREE.Color('#7C3AED');
const COLOR_EMERALD = new THREE.Color('#10B981');
const COLOR_CRIMSON = new THREE.Color('#EF4444');
const COLOR_AMBER = new THREE.Color('#F59E0B');

export class VaultArena3D {
  private canvas: HTMLCanvasElement;
  private onInspect: (selection: Arena3DSelection | null) => void;

  private renderer: THREE.WebGLRenderer;
  private isSoftwareGl: boolean;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private controls: OrbitControls;
  private pmremGenerator: THREE.PMREMGenerator;
  private envRenderTarget: THREE.WebGLRenderTarget;

  private vaultGroup = new THREE.Group();
  private vaultCoreMesh!: THREE.Mesh;
  private vaultOuterRing!: THREE.Mesh;
  private vaultInnerRing!: THREE.Mesh;
  private vaultHaloMesh!: THREE.Mesh;
  private vaultHaloMat!: THREE.MeshBasicMaterial;
  private commitBeams: Array<{ mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial; baseOpacity: number }> = [];
  private vaultSpotLight!: THREE.PointLight;
  private vaultHitbox!: THREE.Mesh;

  private ringConduitMat!: THREE.MeshStandardMaterial;
  private ringGlowDiscMat!: THREE.MeshBasicMaterial;
  private shardRigs: ShardTowerRig[] = [];
  private interactiveHitboxes: THREE.Object3D[] = [];

  private settledInstanced!: THREE.InstancedMesh;
  private fraudInstanced!: THREE.InstancedMesh;
  private settledMotions: PacketMotion[] = [];
  private fraudMotions: PacketMotion[] = [];

  // Pre-allocated scratch math objects (zero GC per frame)
  private readonly dummyObj = new THREE.Object3D();
  private readonly tmpVec = new THREE.Vector3();
  private readonly raycaster = new THREE.Raycaster();
  private readonly pointerNdc = new THREE.Vector2();

  private readonly ringRadius = 3.55;
  private latestTelemetry: Arena3DTelemetryInput | null = null;
  private hoveredKey: string | null = null;
  private selectedKey: string | null = null;

  private commitPulse = 0.65;
  private sccAlertActive = false;
  private lastTxDebits = 0;

  private visible = false;
  private disposed = false;
  private loopScheduled = false;
  private rafId: number | null = null;
  private timerId: number | null = null;
  private lastTimeMs = performance.now();
  private elapsedSec = 0;

  private pointerDownPos = { x: 0, y: 0 };
  private lastHoverRayMs = 0;
  private resizeObserver: ResizeObserver | null = null;

  constructor(
    canvas: HTMLCanvasElement,
    onInspect: (selection: Arena3DSelection | null) => void,
  ) {
    this.canvas = canvas;
    this.onInspect = onInspect;

    // Detect software WebGL on a quick probe or primary context
    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: true,
      powerPreference: 'high-performance',
      alpha: false,
    });
    const gl = this.renderer.getContext();
    this.isSoftwareGl = detectSoftwareWebGl(gl);

    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.14;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    if (!this.isSoftwareGl) {
      this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    }

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#05070B');
    this.scene.fog = new THREE.FogExp2('#05070B', 0.016);

    // Studio IBL environment so metallic titanium, silver, and obsidian catch realistic reflections
    this.pmremGenerator = new THREE.PMREMGenerator(this.renderer);
    this.envRenderTarget = this.pmremGenerator.fromScene(new RoomEnvironment(), 0.04);
    this.scene.environment = this.envRenderTarget.texture;
    this.scene.environmentIntensity = 0.5;

    this.camera = new THREE.PerspectiveCamera(44, 16 / 9, 0.1, 120);
    this.camera.position.set(0, 5.85, 10.4);

    this.controls = new OrbitControls(this.camera, this.canvas);
    this.controls.target.set(0, 0.72, 0);
    this.controls.enableDamping = !this.isSoftwareGl;
    this.controls.dampingFactor = 0.07;
    this.controls.maxPolarAngle = Math.PI / 2 - 0.06;
    this.controls.minPolarAngle = 0.18;
    this.controls.minDistance = 4.2;
    this.controls.maxDistance = 18.5;
    this.controls.update();

    this.buildLights();
    this.buildCyberGridFloor();
    this.buildCentralVaultCore();
    this.buildHashRingAndShardTowers();
    this.buildPacketStreams();
    this.bindInteractions();
    this.resize();

    if (typeof ResizeObserver !== 'undefined' && this.canvas.parentElement) {
      this.resizeObserver = new ResizeObserver(() => this.resize());
      this.resizeObserver.observe(this.canvas.parentElement);
    }
  }

  private buildLights(): void {
    const hemi = new THREE.HemisphereLight(0x38bdf8, 0x05070b, 0.45);
    this.scene.add(hemi);

    const key = new THREE.DirectionalLight(0xe0f2fe, 1.65);
    key.position.set(7.5, 12, 8.5);
    if (!this.isSoftwareGl) {
      key.castShadow = true;
      key.shadow.mapSize.set(1024, 1024);
      key.shadow.camera.near = 2;
      key.shadow.camera.far = 32;
      key.shadow.camera.left = -8;
      key.shadow.camera.right = 8;
      key.shadow.camera.top = 8;
      key.shadow.camera.bottom = -8;
      key.shadow.bias = -0.0008;
    }
    this.scene.add(key);

    const rim = new THREE.DirectionalLight(0x8b5cf6, 1.25);
    rim.position.set(-8, 6.5, -7);
    this.scene.add(rim);

    // Soft radial cyan/ultraviolet spotlight glow beneath central vault
    this.vaultSpotLight = new THREE.PointLight(0x00f0ff, 2.8, 12, 1.7);
    this.vaultSpotLight.position.set(0, 1.4, 0);
    this.scene.add(this.vaultSpotLight);
  }

  private buildCyberGridFloor(): void {
    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    const gridTex = createCyberGridTexture(maxAniso);

    const floorGeo = new THREE.PlaneGeometry(88, 88);
    const floorMat = new THREE.MeshBasicMaterial({
      map: gridTex,
      polygonOffset: true,
      polygonOffsetFactor: 1,
      polygonOffsetUnits: 1,
    });
    const floor = new THREE.Mesh(floorGeo, floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = 0;
    floor.receiveShadow = !this.isSoftwareGl;
    this.scene.add(floor);

    // Soft radial cyan/ultraviolet spotlight glow disc under central vault
    const glowTex = createRadialGlowTexture(
      'rgba(0, 240, 255, 0.34)',
      'rgba(124, 58, 237, 0.14)',
      'rgba(5, 7, 11, 0)',
    );
    const glowDisc = new THREE.Mesh(
      new THREE.PlaneGeometry(9.6, 9.6),
      new THREE.MeshBasicMaterial({
        map: glowTex,
        transparent: true,
        opacity: 0.9,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    glowDisc.rotation.x = -Math.PI / 2;
    glowDisc.position.y = 0.012;
    this.scene.add(glowDisc);
  }

  private buildCentralVaultCore(): void {
    this.vaultGroup.position.set(0, 0, 0);

    const obsidianMat = new THREE.MeshStandardMaterial({
      color: 0x0b1220,
      roughness: 0.42,
      metalness: 0.72,
    });
    const titaniumMat = new THREE.MeshStandardMaterial({
      color: 0x334155,
      roughness: 0.28,
      metalness: 0.88,
    });
    const silverMat = new THREE.MeshStandardMaterial({
      color: 0xcbd5e1,
      roughness: 0.22,
      metalness: 0.92,
    });

    // 1. Octagonal obsidian foundation plinth
    const basePlinth = new THREE.Mesh(
      new THREE.CylinderGeometry(1.18, 1.38, 0.26, 8),
      obsidianMat,
    );
    basePlinth.position.y = 0.13;
    basePlinth.castShadow = !this.isSoftwareGl;
    basePlinth.receiveShadow = !this.isSoftwareGl;
    this.vaultGroup.add(basePlinth);

    // 2. Lathe brushed-titanium stepped housing collar
    const collarPoints = [
      new THREE.Vector2(0.76, 0.26),
      new THREE.Vector2(1.04, 0.26),
      new THREE.Vector2(0.95, 0.44),
      new THREE.Vector2(0.82, 0.50),
      new THREE.Vector2(0.68, 0.50),
    ];
    const collar = new THREE.Mesh(new THREE.LatheGeometry(collarPoints, 16), titaniumMat);
    collar.castShadow = !this.isSoftwareGl;
    this.vaultGroup.add(collar);

    // 3. Recessed glowing cyan core ring on plinth
    const plinthRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.86, 0.025, 10, 32),
      new THREE.MeshStandardMaterial({
        color: 0x00f0ff,
        emissive: 0x00f0ff,
        emissiveIntensity: 1.6,
        roughness: 0.2,
      }),
    );
    plinthRing.rotation.x = Math.PI / 2;
    plinthRing.position.y = 0.49;
    this.vaultGroup.add(plinthRing);

    // 4. Rotating translucent cyan octahedron ACID Core
    const coreMat = new THREE.MeshPhysicalMaterial({
      color: 0x00f0ff,
      emissive: 0x00c8e8,
      emissiveIntensity: 0.95,
      roughness: 0.12,
      metalness: 0.15,
      transparent: true,
      opacity: this.isSoftwareGl ? 0.72 : 0.88,
      transmission: this.isSoftwareGl ? 0 : 0.62,
      ior: 1.42,
      thickness: 0.6,
    });
    this.vaultCoreMesh = new THREE.Mesh(new THREE.OctahedronGeometry(0.62, 0), coreMat);
    this.vaultCoreMesh.position.y = 1.48;
    this.vaultCoreMesh.castShadow = !this.isSoftwareGl;
    this.vaultGroup.add(this.vaultCoreMesh);

    // Inner bright octahedron wireframe cage
    const innerWire = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.66, 0),
      new THREE.MeshBasicMaterial({
        color: 0xa5f3fc,
        wireframe: true,
        transparent: true,
        opacity: 0.42,
      }),
    );
    this.vaultCoreMesh.add(innerWire);

    // 5. Orbiting brushed-silver outer gyroscopic ring
    this.vaultOuterRing = new THREE.Mesh(
      new THREE.TorusGeometry(1.02, 0.032, 14, 64),
      silverMat,
    );
    this.vaultOuterRing.position.y = 1.48;
    this.vaultOuterRing.rotation.x = Math.PI / 3;
    this.vaultGroup.add(this.vaultOuterRing);

    // 6. Orbiting ultraviolet inner gyroscopic ring
    this.vaultInnerRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.84, 0.026, 12, 56),
      new THREE.MeshStandardMaterial({
        color: 0x8b5cf6,
        emissive: 0x7c3aed,
        emissiveIntensity: 1.35,
        roughness: 0.25,
        metalness: 0.7,
      }),
    );
    this.vaultInnerRing.position.y = 1.48;
    this.vaultInnerRing.rotation.y = Math.PI / 4;
    this.vaultGroup.add(this.vaultInnerRing);

    // 7. Vertical commit light beams pulsing upward when double-entry ledger blocks commit
    const beamConfigs = [
      { radius: 0.16, height: 5.4, opacity: 0.16, color: 0x00f0ff },
      { radius: 0.34, height: 4.4, opacity: 0.09, color: 0x38bdf8 },
      { radius: 0.56, height: 3.1, opacity: 0.06, color: 0x7c3aed },
    ];
    for (const cfg of beamConfigs) {
      const mat = new THREE.MeshBasicMaterial({
        color: cfg.color,
        transparent: true,
        opacity: cfg.opacity,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      const beam = new THREE.Mesh(
        new THREE.CylinderGeometry(cfg.radius * 0.65, cfg.radius, cfg.height, 20, 1, true),
        mat,
      );
      beam.position.y = 0.5 + cfg.height / 2;
      this.vaultGroup.add(beam);
      this.commitBeams.push({ mesh: beam, mat, baseOpacity: cfg.opacity });
    }

    // 8. Ground selection/hover halo ring for Central Vault
    this.vaultHaloMat = new THREE.MeshBasicMaterial({
      color: 0x00f0ff,
      transparent: true,
      opacity: 0.24,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.vaultHaloMesh = new THREE.Mesh(
      new THREE.RingGeometry(1.42, 1.58, 32),
      this.vaultHaloMat,
    );
    this.vaultHaloMesh.rotation.x = -Math.PI / 2;
    this.vaultHaloMesh.position.y = 0.025;
    this.vaultGroup.add(this.vaultHaloMesh);

    // Simplified invisible proxy hitbox for fast raycasting
    this.vaultHitbox = new THREE.Mesh(
      new THREE.CylinderGeometry(1.32, 1.38, 2.6, 12),
      new THREE.MeshBasicMaterial({ visible: false }),
    );
    this.vaultHitbox.position.y = 1.3;
    this.vaultHitbox.userData.arenaTarget = { kind: 'VAULT' as const };
    this.vaultGroup.add(this.vaultHitbox);
    this.interactiveHitboxes.push(this.vaultHitbox);

    this.scene.add(this.vaultGroup);
  }

  private buildHashRingAndShardTowers(): void {
    // Primary circular ring conduit connecting all 6 Consistent Hashing Shard Towers
    this.ringConduitMat = new THREE.MeshStandardMaterial({
      color: 0x00f0ff,
      emissive: 0x00f0ff,
      emissiveIntensity: 1.25,
      roughness: 0.25,
      metalness: 0.65,
    });
    const ringTrack = new THREE.Mesh(
      new THREE.TorusGeometry(this.ringRadius, 0.045, 14, 96),
      this.ringConduitMat,
    );
    ringTrack.rotation.x = Math.PI / 2;
    ringTrack.position.y = 0.055;
    this.scene.add(ringTrack);

    // Subtle secondary recessed track bed beneath ring conduit
    const trackBed = new THREE.Mesh(
      new THREE.RingGeometry(this.ringRadius - 0.18, this.ringRadius + 0.18, 72),
      new THREE.MeshStandardMaterial({
        color: 0x0b1220,
        roughness: 0.6,
        metalness: 0.5,
        side: THREE.DoubleSide,
      }),
    );
    trackBed.rotation.x = -Math.PI / 2;
    trackBed.position.y = 0.018;
    this.scene.add(trackBed);

    // Additive circular glow ribbon for SCC Ring Crimson Illumination
    this.ringGlowDiscMat = new THREE.MeshBasicMaterial({
      color: 0x00f0ff,
      transparent: true,
      opacity: 0.16,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const ringGlowRibbon = new THREE.Mesh(
      new THREE.RingGeometry(this.ringRadius - 0.34, this.ringRadius + 0.34, 72),
      this.ringGlowDiscMat,
    );
    ringGlowRibbon.rotation.x = -Math.PI / 2;
    ringGlowRibbon.position.y = 0.024;
    this.scene.add(ringGlowRibbon);

    // Shared materials for Shard Tower architectural hardware
    const chassisMat = new THREE.MeshStandardMaterial({
      color: 0x0d1526,
      roughness: 0.44,
      metalness: 0.68,
    });
    const bladeMat = new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      roughness: 0.28,
      metalness: 0.85,
    });
    const mastMat = new THREE.MeshStandardMaterial({
      color: 0x94a3b8,
      roughness: 0.25,
      metalness: 0.9,
    });

    for (let i = 0; i < 6; i++) {
      const angle = (i / 6) * Math.PI * 2 - Math.PI / 2;
      const x = Math.cos(angle) * this.ringRadius;
      const z = Math.sin(angle) * this.ringRadius;
      const towerPos = new THREE.Vector3(x, 0, z);

      const towerGroup = new THREE.Group();
      towerGroup.position.copy(towerPos);
      // Face inward toward the Central Vault
      towerGroup.lookAt(0, 0, 0);

      // 1. Octagonal foundation base
      const pedestal = new THREE.Mesh(
        new THREE.CylinderGeometry(0.46, 0.56, 0.18, 8),
        chassisMat,
      );
      pedestal.position.y = 0.09;
      pedestal.castShadow = !this.isSoftwareGl;
      pedestal.receiveShadow = !this.isSoftwareGl;
      towerGroup.add(pedestal);

      // 2. Main vertical obsidian server chassis
      const body = new THREE.Mesh(new THREE.BoxGeometry(0.56, 1.56, 0.56), chassisMat);
      body.position.y = 0.96;
      body.castShadow = !this.isSoftwareGl;
      body.receiveShadow = !this.isSoftwareGl;
      towerGroup.add(body);

      // 3. Three metallic server blade tiers + glowing status strips
      const bladeStripMat = new THREE.MeshStandardMaterial({
        color: 0x00f0ff,
        emissive: 0x00f0ff,
        emissiveIntensity: 1.2,
        roughness: 0.2,
      });
      for (let b = 0; b < 3; b++) {
        const y = 0.52 + b * 0.42;
        const tray = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.14, 0.62), bladeMat);
        tray.position.y = y;
        towerGroup.add(tray);

        const strip = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.035, 0.64), bladeStripMat);
        strip.position.y = y;
        towerGroup.add(strip);
      }

      // 4. Glowing top health visor crown
      const statusVisorMat = new THREE.MeshStandardMaterial({
        color: 0x10b981,
        emissive: 0x10b981,
        emissiveIntensity: 1.5,
        roughness: 0.18,
        metalness: 0.3,
      });
      const visor = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.12, 0.52), statusVisorMat);
      visor.position.y = 1.80;
      towerGroup.add(visor);

      // 5. Roof cap + telemetry antenna mast + beacon tip
      const cap = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.08, 0.44), bladeMat);
      cap.position.y = 1.90;
      towerGroup.add(cap);

      const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.032, 0.42, 8), mastMat);
      mast.position.y = 2.14;
      towerGroup.add(mast);

      const beaconMat = new THREE.MeshStandardMaterial({
        color: 0x00f0ff,
        emissive: 0x00f0ff,
        emissiveIntensity: 1.9,
        roughness: 0.15,
      });
      const beacon = new THREE.Mesh(new THREE.OctahedronGeometry(0.08, 0), beaconMat);
      beacon.position.y = 2.38;
      towerGroup.add(beacon);

      // 6. Ground selection / hover halo ring
      const haloMat = new THREE.MeshBasicMaterial({
        color: 0x00f0ff,
        transparent: true,
        opacity: 0.18,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const haloMesh = new THREE.Mesh(new THREE.RingGeometry(0.62, 0.74, 24), haloMat);
      haloMesh.rotation.x = -Math.PI / 2;
      haloMesh.position.y = 0.026;
      towerGroup.add(haloMesh);

      // 7. Simplified invisible raycast hitbox
      const hitbox = new THREE.Mesh(
        new THREE.CylinderGeometry(0.65, 0.68, 2.55, 10),
        new THREE.MeshBasicMaterial({ visible: false }),
      );
      hitbox.position.y = 1.28;
      hitbox.userData.arenaTarget = { kind: 'SHARD' as const, index: i };
      towerGroup.add(hitbox);
      this.interactiveHitboxes.push(hitbox);

      this.scene.add(towerGroup);

      // 8. Glowing fiber-optic ground conduit connecting this Shard Tower to the Central Vault
      const conduitLen = this.ringRadius - 1.32 - 0.44;
      const conduitMidDist = 1.32 + conduitLen / 2;
      const conduitMat = new THREE.MeshStandardMaterial({
        color: 0x00f0ff,
        emissive: 0x00f0ff,
        emissiveIntensity: 1.35,
        roughness: 0.2,
        metalness: 0.5,
      });
      const conduitRail = new THREE.Mesh(
        new THREE.BoxGeometry(0.065, 0.032, conduitLen),
        conduitMat,
      );
      conduitRail.position.set(
        Math.cos(angle) * conduitMidDist,
        0.032,
        Math.sin(angle) * conduitMidDist,
      );
      conduitRail.lookAt(0, 0.032, 0);
      this.scene.add(conduitRail);

      // Armored conduit shroud flanking the optical rail
      const shroud = new THREE.Mesh(
        new THREE.BoxGeometry(0.18, 0.018, conduitLen * 0.96),
        chassisMat,
      );
      shroud.position.set(
        Math.cos(angle) * conduitMidDist,
        0.014,
        Math.sin(angle) * conduitMidDist,
      );
      shroud.lookAt(0, 0.014, 0);
      this.scene.add(shroud);

      this.shardRigs.push({
        index: i,
        group: towerGroup,
        position: towerPos,
        statusVisorMat,
        beaconMat,
        bladeStripMat,
        conduitMat,
        haloMesh,
        haloMat,
        hitbox,
      });
    }
  }

  private buildPacketStreams(): void {
    // 48 glowing cyan settled transaction cubes streaming on the ring and fiber-optic conduits
    const settledCount = 48;
    const cubeGeo = new THREE.BoxGeometry(0.11, 0.11, 0.11);
    const settledMat = new THREE.MeshStandardMaterial({
      color: 0x00f0ff,
      emissive: 0x00f0ff,
      emissiveIntensity: 1.7,
      roughness: 0.18,
      metalness: 0.2,
    });
    this.settledInstanced = new THREE.InstancedMesh(cubeGeo, settledMat, settledCount);
    this.settledInstanced.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.scene.add(this.settledInstanced);

    for (let i = 0; i < settledCount; i++) {
      this.settledMotions.push({
        phase: i / settledCount,
        speed: 0.18 + (i % 7) * 0.028,
        shardIdx: i % 6,
        mode: i % 2 === 0 ? 'ring' : 'conduit',
        laneOffset: ((i % 3) - 1) * 0.12,
      });
    }

    // 24 high-velocity crimson SCC fraud packets circulating between compromised shard towers
    const fraudCount = 24;
    const fraudMat = new THREE.MeshStandardMaterial({
      color: 0xef4444,
      emissive: 0xef4444,
      emissiveIntensity: 2.1,
      roughness: 0.15,
      metalness: 0.2,
    });
    this.fraudInstanced = new THREE.InstancedMesh(cubeGeo, fraudMat, fraudCount);
    this.fraudInstanced.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.fraudInstanced.visible = false;
    this.scene.add(this.fraudInstanced);

    for (let i = 0; i < fraudCount; i++) {
      this.fraudMotions.push({
        phase: i / fraudCount,
        speed: 0.42 + (i % 5) * 0.055,
        shardIdx: i % 6,
        mode: i % 4 === 0 ? 'conduit' : 'ring',
        laneOffset: ((i % 2) * 2 - 1) * 0.15,
      });
    }
  }

  private bindInteractions(): void {
    this.canvas.addEventListener('pointerdown', (ev) => {
      this.pointerDownPos = { x: ev.clientX, y: ev.clientY };
    });

    this.canvas.addEventListener('pointermove', (ev) => {
      const now = performance.now();
      if (now - this.lastHoverRayMs < 40) return;
      this.lastHoverRayMs = now;
      const target = this.pickTarget(ev.clientX, ev.clientY);
      const nextKey = target
        ? target.kind === 'VAULT'
          ? 'VAULT'
          : `SHARD-${target.index}`
        : null;
      if (nextKey !== this.hoveredKey) {
        this.hoveredKey = nextKey;
        this.canvas.style.cursor = nextKey ? 'pointer' : 'grab';
      }
    });

    this.canvas.addEventListener('pointerup', (ev) => {
      const dist = Math.hypot(
        ev.clientX - this.pointerDownPos.x,
        ev.clientY - this.pointerDownPos.y,
      );
      if (dist > 6) return; // User orbited/panned camera

      const target = this.pickTarget(ev.clientX, ev.clientY);
      if (!target) {
        this.selectedKey = null;
        this.onInspect(null);
        return;
      }

      if (target.kind === 'VAULT') {
        this.selectVault();
      } else {
        this.selectShardByIndex(target.index);
      }
    });
  }

  private pickTarget(
    clientX: number,
    clientY: number,
  ): { kind: 'VAULT' } | { kind: 'SHARD'; index: number } | null {
    const rect = this.canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    this.pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this.pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.pointerNdc, this.camera);
    const hits = this.raycaster.intersectObjects(this.interactiveHitboxes, false);
    if (hits.length === 0) return null;
    const t = hits[0].object.userData.arenaTarget as
      | { kind: 'VAULT' }
      | { kind: 'SHARD'; index: number }
      | undefined;
    return t ?? null;
  }

  selectVault(): void {
    this.selectedKey = 'VAULT';
    this.emitSelection();
  }

  selectShardByIndex(index: number): void {
    if (index < 0 || index >= this.shardRigs.length) return;
    this.selectedKey = `SHARD-${index}`;
    this.emitSelection();
  }

  resetCamera(): void {
    this.camera.position.set(0, 5.85, 10.4);
    this.controls.target.set(0, 0.72, 0);
    this.controls.update();
  }

  private buildSelectionPayload(): Arena3DSelection | null {
    if (!this.selectedKey || !this.latestTelemetry) return null;
    const t = this.latestTelemetry;

    if (this.selectedKey === 'VAULT') {
      return {
        kind: 'VAULT',
        merkleRootHash: t.merkleRootHash,
        balanced: t.balanced,
        totalDebitsCents: t.totalDebitsCents,
        totalCreditsCents: t.totalCreditsCents,
        tps: t.tps,
        p99Ms: t.p99Ms,
        sccRings: t.sccRings,
        activePublishedRules: t.activePublishedRules,
      };
    }

    if (this.selectedKey.startsWith('SHARD-')) {
      const idx = Number(this.selectedKey.slice(6));
      const shard = t.shards[idx];
      if (!shard) return null;
      const totalRouted = Math.max(
        1,
        t.shards.reduce((acc, s) => acc + s.routedCount, 0),
      );
      const share = shard.routedCount / totalRouted;
      const rangeSize = Math.floor(0xffffffff / 6);
      const startHex = (idx * rangeSize).toString(16).toUpperCase().padStart(8, '0');
      const endHex = (idx === 5 ? 0xffffffff : (idx + 1) * rangeSize - 1)
        .toString(16)
        .toUpperCase()
        .padStart(8, '0');
      const compromised = this.sccAlertActive && (idx === 0 || idx === 2 || idx === 4);
      const activeConnections = shard.healthy
        ? Math.round(140 + share * t.tps * 0.72 + (compromised ? 88 : 0))
        : 0;
      const shardKafkaLag = shard.healthy
        ? Math.max(0, Math.round(t.kafkaLag * (0.6 + share * 2.2) + (compromised ? 18 : 0)))
        : Math.round(t.kafkaLag + 96);
      const shardP99 = Number(
        (shard.healthy ? t.p99Ms * (0.85 + share * 1.4) + (compromised ? 14.2 : 0) : 245.0).toFixed(1),
      );

      return {
        kind: 'SHARD',
        shard,
        hashRangeHex: `0x${startHex} – 0x${endHex}`,
        activeConnections,
        kafkaLag: shardKafkaLag,
        p99Ms: shardP99,
        loadPct: Number(Math.min(99, share * 100 * 3.1).toFixed(1)),
        compromised,
      };
    }
    return null;
  }

  private emitSelection(): void {
    this.onInspect(this.buildSelectionPayload());
  }

  updateFromTelemetry(data: Arena3DTelemetryInput): void {
    this.latestTelemetry = data;
    this.sccAlertActive = data.sccRings > 0 || data.scenario === 'COLLUSION_FRAUD_RING';

    // Pulse vertical commit light beams whenever double-entry ledger debits advance
    if (data.totalDebitsCents !== this.lastTxDebits) {
      this.lastTxDebits = data.totalDebitsCents;
      this.commitPulse = 1.0;
    }

    // Update each of the 6 Shard Tower visuals immediately
    for (let i = 0; i < this.shardRigs.length; i++) {
      const rig = this.shardRigs[i];
      const shard = data.shards[i];
      const healthy = shard ? shard.healthy : true;
      const compromised = this.sccAlertActive && (i === 0 || i === 2 || i === 4);

      if (!healthy) {
        rig.statusVisorMat.color.copy(COLOR_CRIMSON);
        rig.statusVisorMat.emissive.copy(COLOR_CRIMSON);
        rig.statusVisorMat.emissiveIntensity = 1.8;
        rig.beaconMat.color.copy(COLOR_CRIMSON);
        rig.beaconMat.emissive.copy(COLOR_CRIMSON);
        rig.bladeStripMat.color.copy(COLOR_AMBER);
        rig.bladeStripMat.emissive.copy(COLOR_AMBER);
        rig.conduitMat.color.copy(COLOR_CRIMSON);
        rig.conduitMat.emissive.copy(COLOR_CRIMSON);
        rig.conduitMat.emissiveIntensity = 0.6;
      } else if (compromised) {
        rig.statusVisorMat.color.copy(COLOR_CRIMSON);
        rig.statusVisorMat.emissive.copy(COLOR_CRIMSON);
        rig.statusVisorMat.emissiveIntensity = 2.0;
        rig.beaconMat.color.copy(COLOR_CRIMSON);
        rig.beaconMat.emissive.copy(COLOR_CRIMSON);
        rig.bladeStripMat.color.copy(COLOR_CRIMSON);
        rig.bladeStripMat.emissive.copy(COLOR_CRIMSON);
        rig.conduitMat.color.copy(COLOR_CRIMSON);
        rig.conduitMat.emissive.copy(COLOR_CRIMSON);
        rig.conduitMat.emissiveIntensity = 1.9;
      } else {
        rig.statusVisorMat.color.copy(COLOR_EMERALD);
        rig.statusVisorMat.emissive.copy(COLOR_EMERALD);
        rig.statusVisorMat.emissiveIntensity = 1.45;
        rig.beaconMat.color.copy(COLOR_CYAN);
        rig.beaconMat.emissive.copy(COLOR_CYAN);
        rig.bladeStripMat.color.copy(COLOR_CYAN);
        rig.bladeStripMat.emissive.copy(COLOR_CYAN);
        rig.conduitMat.color.copy(COLOR_CYAN);
        rig.conduitMat.emissive.copy(COLOR_CYAN);
        rig.conduitMat.emissiveIntensity = 1.3;
      }
    }

    this.fraudInstanced.visible = this.sccAlertActive;

    // Refresh inspector live metrics if a 3D entity is currently selected
    if (this.selectedKey) {
      this.emitSelection();
    }
  }

  setVisible(visible: boolean): void {
    this.visible = visible;
    if (visible) {
      this.resize();
      this.lastTimeMs = performance.now();
      // Render an immediate crisp frame on toggle so the canvas is never blank
      this.renderOneFrame(0.016);
      this.scheduleNextTick();
    } else {
      this.stopLoop();
    }
  }

  resize(): void {
    const parent = this.canvas.parentElement;
    if (!parent) return;
    const rect = parent.getBoundingClientRect();
    const w = Math.floor(rect.width);
    const h = Math.floor(rect.height);
    if (w <= 0 || h <= 0) return;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h, false);
  }

  private stopLoop(): void {
    this.loopScheduled = false;
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    if (this.timerId !== null) {
      window.clearTimeout(this.timerId);
      this.timerId = null;
    }
  }

  private scheduleNextTick(): void {
    if (this.disposed || !this.visible || this.loopScheduled) return;
    this.loopScheduled = true;

    const tick = () => {
      this.loopScheduled = false;
      if (this.disposed || !this.visible) return;
      const now = performance.now();
      const dt = Math.min(0.05, Math.max(0.004, (now - this.lastTimeMs) / 1000));
      this.lastTimeMs = now;

      this.renderOneFrame(dt);

      if (this.isSoftwareGl) {
        this.afterSoftwareDraw(() => this.scheduleNextTick());
      } else {
        this.rafId = requestAnimationFrame(tick);
        this.loopScheduled = true;
      }
    };

    if (this.isSoftwareGl) {
      this.timerId = window.setTimeout(tick, 45);
    } else {
      this.rafId = requestAnimationFrame(tick);
    }
  }

  private afterSoftwareDraw(fn: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (typeof gl.fenceSync === 'function') {
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (this.disposed || !this.visible) {
          if (sync) gl.deleteSync(sync);
          return;
        }
        if (sync && gl.clientWaitSync(sync, 0, 0) === gl.TIMEOUT_EXPIRED) {
          this.timerId = window.setTimeout(poll, 16);
          return;
        }
        if (sync) gl.deleteSync(sync);
        this.timerId = window.setTimeout(fn, 85);
      };
      this.timerId = window.setTimeout(poll, 16);
    } else {
      this.timerId = window.setTimeout(fn, 90);
    }
  }

  private renderOneFrame(dt: number): void {
    this.elapsedSec += dt;
    const t = this.elapsedSec;

    // 1. Animate Central ACID Vault Core & Gyroscopic Rings
    this.vaultCoreMesh.rotation.y += dt * 0.85;
    this.vaultCoreMesh.rotation.x = Math.sin(t * 0.9) * 0.22;
    this.vaultCoreMesh.position.y = 1.48 + Math.sin(t * 2.1) * 0.06;

    this.vaultOuterRing.rotation.z += dt * 0.62;
    this.vaultOuterRing.rotation.x = Math.PI / 3 + Math.sin(t * 0.5) * 0.18;
    this.vaultInnerRing.rotation.y -= dt * 1.15;
    this.vaultInnerRing.rotation.x += dt * 0.48;

    // Decay and animate vertical ledger commit light beams
    this.commitPulse = Math.max(0.22, this.commitPulse - dt * 0.65);
    const pulseWave = 0.82 + Math.sin(t * 3.4) * 0.18;
    for (const beam of this.commitBeams) {
      beam.mat.opacity = beam.baseOpacity * (0.65 + this.commitPulse * 1.85) * pulseWave;
    }
    this.vaultSpotLight.intensity = 2.4 + this.commitPulse * 2.2;
    this.vaultSpotLight.color.lerp(
      this.sccAlertActive ? COLOR_CRIMSON : COLOR_CYAN,
      Math.min(1, dt * 4),
    );

    // 2. Circular Ring Conduit illumination (Cyan normal, pulsing Crimson during SCC alert)
    if (this.sccAlertActive) {
      const crimsonPulse = 1.4 + Math.sin(t * 7.5) * 0.7;
      this.ringConduitMat.color.copy(COLOR_CRIMSON);
      this.ringConduitMat.emissive.copy(COLOR_CRIMSON);
      this.ringConduitMat.emissiveIntensity = crimsonPulse;
      this.ringGlowDiscMat.color.copy(COLOR_CRIMSON);
      this.ringGlowDiscMat.opacity = 0.24 + Math.sin(t * 7.5) * 0.11;
    } else {
      this.ringConduitMat.color.copy(COLOR_CYAN);
      this.ringConduitMat.emissive.copy(COLOR_CYAN);
      this.ringConduitMat.emissiveIntensity = 1.15 + Math.sin(t * 2.2) * 0.2;
      this.ringGlowDiscMat.color.copy(COLOR_CYAN);
      this.ringGlowDiscMat.opacity = 0.14;
    }

    // 3. Hover & Selection Halos on Vault and 6 Shard Towers
    const vaultFocused = this.selectedKey === 'VAULT' || this.hoveredKey === 'VAULT';
    this.vaultHaloMat.opacity =
      this.selectedKey === 'VAULT' ? 0.85 : this.hoveredKey === 'VAULT' ? 0.55 : 0.2;
    const vaultHaloScale = vaultFocused ? 1.05 + Math.sin(t * 5) * 0.03 : 1.0;
    this.vaultHaloMesh.scale.set(vaultHaloScale, vaultHaloScale, 1);

    for (const rig of this.shardRigs) {
      const key = `SHARD-${rig.index}`;
      const isSel = this.selectedKey === key;
      const isHov = this.hoveredKey === key;
      rig.haloMat.color.copy(isSel ? COLOR_CYAN : isHov ? COLOR_VIOLET : COLOR_CYAN);
      rig.haloMat.opacity = isSel ? 0.92 : isHov ? 0.58 : 0.16;
      const s = isSel ? 1.12 + Math.sin(t * 6) * 0.05 : isHov ? 1.06 : 1.0;
      rig.haloMesh.scale.set(s, s, 1);
    }

    // 4. Update streaming Cyan SETTLED transaction cubes (InstancedMesh)
    const tpsScale = this.latestTelemetry
      ? Math.max(0.75, Math.min(2.4, this.latestTelemetry.tps / 550))
      : 1.0;

    for (let i = 0; i < this.settledMotions.length; i++) {
      const m = this.settledMotions[i];
      m.phase = (m.phase + dt * m.speed * tpsScale) % 1;
      if (m.mode === 'ring') {
        const theta = m.phase * Math.PI * 2;
        const r = this.ringRadius + m.laneOffset;
        this.tmpVec.set(
          Math.cos(theta) * r,
          0.18 + Math.sin(m.phase * Math.PI * 12) * 0.04,
          Math.sin(theta) * r,
        );
      } else {
        // Stream from shard tower along glowing fiber-optic conduit into the Central Vault
        const towerAngle = (m.shardIdx / 6) * Math.PI * 2 - Math.PI / 2;
        const radial = THREE.MathUtils.lerp(this.ringRadius - 0.45, 0.95, m.phase);
        const arcY = 0.16 + Math.sin(m.phase * Math.PI) * 0.58;
        this.tmpVec.set(
          Math.cos(towerAngle) * radial,
          arcY,
          Math.sin(towerAngle) * radial,
        );
      }
      this.dummyObj.position.copy(this.tmpVec);
      this.dummyObj.rotation.set(t * 2.2 + i, t * 1.8 + i, 0);
      this.dummyObj.scale.setScalar(1);
      this.dummyObj.updateMatrix();
      this.settledInstanced.setMatrixAt(i, this.dummyObj.matrix);
    }
    this.settledInstanced.instanceMatrix.needsUpdate = true;

    // 5. Update high-velocity Crimson SCC Ring fraud packets when active
    if (this.sccAlertActive) {
      for (let i = 0; i < this.fraudMotions.length; i++) {
        const m = this.fraudMotions[i];
        m.phase = (m.phase + dt * m.speed * 1.45) % 1;
        if (m.mode === 'ring') {
          const theta = -m.phase * Math.PI * 2;
          const r = this.ringRadius + m.laneOffset;
          this.tmpVec.set(
            Math.cos(theta) * r,
            0.26 + Math.sin(t * 9 + i) * 0.06,
            Math.sin(theta) * r,
          );
        } else {
          const compromisedShard = (m.shardIdx % 3) * 2; // 0, 2, 4
          const towerAngle = (compromisedShard / 6) * Math.PI * 2 - Math.PI / 2;
          const radial = THREE.MathUtils.lerp(this.ringRadius - 0.35, 0.9, m.phase);
          this.tmpVec.set(
            Math.cos(towerAngle) * radial,
            0.22 + Math.sin(m.phase * Math.PI) * 0.72,
            Math.sin(towerAngle) * radial,
          );
        }
        this.dummyObj.position.copy(this.tmpVec);
        this.dummyObj.rotation.set(t * 4.5 + i, t * 3.2, i);
        this.dummyObj.scale.setScalar(1.25);
        this.dummyObj.updateMatrix();
        this.fraudInstanced.setMatrixAt(i, this.dummyObj.matrix);
      }
      this.fraudInstanced.instanceMatrix.needsUpdate = true;
    }

    this.controls.update();
    this.renderer.render(this.scene, this.camera);
  }

  dispose(): void {
    this.disposed = true;
    this.stopLoop();
    this.resizeObserver?.disconnect();
    this.controls.dispose();
    this.envRenderTarget.dispose();
    this.pmremGenerator.dispose();
    this.renderer.dispose();
  }
}
