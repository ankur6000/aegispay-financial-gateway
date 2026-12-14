import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import * as xb from 'xrblocks';
import type { HashRingNode } from '../engine/consistentHash.ts';

export const isSoftwareWebGl = (() => {
  if (typeof document === 'undefined') return false;
  const gl = document.createElement('canvas').getContext('webgl2');
  if (!gl) return true;
  const ext = gl.getExtension('WEBGL_debug_renderer_info');
  const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
  const gpu = String(gl.getParameter(param));
  gl.getExtension('WEBGL_lose_context')?.loseContext();
  return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
})();

const PACKET_COUNT = 48;
const _dummy = new THREE.Object3D();
const _vecA = new THREE.Vector3();
const _vecB = new THREE.Vector3();

function createFloorGridTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#070B12';
  ctx.fillRect(0, 0, 512, 512);

  ctx.strokeStyle = 'rgba(0, 240, 255, 0.14)';
  ctx.lineWidth = 2;
  ctx.strokeRect(0, 0, 512, 512);

  ctx.strokeStyle = 'rgba(124, 58, 237, 0.10)';
  ctx.lineWidth = 1;
  for (let i = 64; i < 512; i += 64) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, 512);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, i);
    ctx.lineTo(512, i);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(14, 14);
  tex.anisotropy = maxAnisotropy;
  return tex;
}

function createContactShadowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(64, 64, 4, 64, 64, 62);
  grad.addColorStop(0, 'rgba(0, 0, 0, 0.65)');
  grad.addColorStop(1, 'rgba(0, 0, 0, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

interface ShardTowerHandle {
  nodeId: string;
  group: THREE.Group;
  visorMaterial: THREE.MeshStandardMaterial;
  angleRad: number;
}

export class AegisXRScene extends xb.Script {
  private arenaGroup = new THREE.Group();
  private vaultCoreGroup = new THREE.Group();
  private haloOuter?: THREE.Mesh;
  private haloInner?: THREE.Mesh;
  private fraudRingMesh?: THREE.Mesh;
  private shardTowers: ShardTowerHandle[] = [];
  private packetMesh?: THREE.InstancedMesh;
  private floorTexture?: THREE.CanvasTexture;
  private shadowTexture?: THREE.CanvasTexture;
  private envTarget?: THREE.WebGLRenderTarget;
  private spatialCard?: xb.UICard;
  private cardMetricText?: xb.UIText;
  private cardStatusText?: xb.UIText;

  private autoSpin = true;
  private sccAlertActive = false;
  private elapsed = 0;
  private activeInViewport = false;
  private onToggleFraudRing?: () => void;

  constructor(onToggleFraudRing?: () => void) {
    super();
    this.onToggleFraudRing = onToggleFraudRing;
  }

  init(): void {
    const renderer = xb.core.renderer as THREE.WebGLRenderer;
    const scene = xb.core.scene;
    const camera = xb.core.camera;

    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.1;
    renderer.setPixelRatio(isSoftwareWebGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = !isSoftwareWebGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const pmrem = new THREE.PMREMGenerator(renderer);
    this.envTarget = pmrem.fromScene(new RoomEnvironment(), 0.04);
    scene.environment = this.envTarget.texture;
    pmrem.dispose();

    scene.background = new THREE.Color(0x05070b);
    scene.fog = new THREE.FogExp2(0x05070b, 0.055);
    camera.position.set(0, 1.85, 2.25);
    camera.lookAt(0, 0.85, -1.6);

    // Warm/cool studio lighting rig
    const hemi = new THREE.HemisphereLight(0x38bdf8, 0x0b1220, 1.35);
    this.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xffe8c8, 2.6);
    keyLight.position.set(3.5, 5.5, 2.5);
    keyLight.castShadow = !isSoftwareWebGl;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.left = -4;
    keyLight.shadow.camera.right = 4;
    keyLight.shadow.camera.top = 4;
    keyLight.shadow.camera.bottom = -4;
    keyLight.shadow.bias = -0.0005;
    this.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x7c3aed, 1.4);
    rimLight.position.set(-3.5, 3.0, -4.5);
    this.add(rimLight);

    this.arenaGroup.position.set(0, 0.05, -1.8);
    this.add(this.arenaGroup);

    const maxAniso = renderer.capabilities?.getMaxAnisotropy?.() ?? 4;
    this.floorTexture = createFloorGridTexture(maxAniso);
    this.shadowTexture = createContactShadowTexture();

    this.buildFloor();
    this.buildCentralVaultCore();
    this.buildConsistentHashRingTowers();
    this.buildTransactionPackets();
    this.buildSpatialCard();
  }

  private buildFloor(): void {
    const floorGeo = new THREE.PlaneGeometry(18, 18, 1, 1);
    const floorMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: this.floorTexture,
      roughness: 0.78,
      metalness: 0.18,
    });
    const floor = new THREE.Mesh(floorGeo, floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = 0;
    floor.receiveShadow = !isSoftwareWebGl;
    this.arenaGroup.add(floor);

    // Consistent hash ring track inlaid flush above floor (offset >= 0.02m)
    const ringGeo = new THREE.RingGeometry(1.42, 1.49, 64);
    const ringMat = new THREE.MeshStandardMaterial({
      color: 0x00f0ff,
      emissive: 0x00f0ff,
      emissiveIntensity: 0.45,
      roughness: 0.25,
      metalness: 0.6,
      side: THREE.DoubleSide,
    });
    const ringTrack = new THREE.Mesh(ringGeo, ringMat);
    ringTrack.rotation.x = -Math.PI / 2;
    ringTrack.position.y = 0.025;
    this.arenaGroup.add(ringTrack);

    // Pulsing SCC collusion ring alert halo (toggled when SCC fraud detected)
    const fraudGeo = new THREE.TorusGeometry(1.46, 0.022, 12, 64);
    const fraudMat = new THREE.MeshStandardMaterial({
      color: 0xef4444,
      emissive: 0xef4444,
      emissiveIntensity: 1.1,
      roughness: 0.2,
      metalness: 0.7,
    });
    this.fraudRingMesh = new THREE.Mesh(fraudGeo, fraudMat);
    this.fraudRingMesh.rotation.x = Math.PI / 2;
    this.fraudRingMesh.position.y = 0.08;
    this.fraudRingMesh.visible = false;
    this.arenaGroup.add(this.fraudRingMesh);
  }

  private addContactShadow(parent: THREE.Object3D, radius: number): void {
    const shadowGeo = new THREE.CircleGeometry(radius, 24);
    const shadowMat = new THREE.MeshBasicMaterial({
      map: this.shadowTexture,
      transparent: true,
      opacity: 0.45,
      depthWrite: false,
    });
    const disc = new THREE.Mesh(shadowGeo, shadowMat);
    disc.rotation.x = -Math.PI / 2;
    disc.position.y = 0.015;
    parent.add(disc);
  }

  private buildCentralVaultCore(): void {
    this.vaultCoreGroup.position.set(0, 0, 0);
    this.addContactShadow(this.vaultCoreGroup, 0.65);

    const obsidianMat = new THREE.MeshStandardMaterial({
      color: 0x111827,
      roughness: 0.76,
      metalness: 0.35,
    });
    const titaniumMat = new THREE.MeshStandardMaterial({
      color: 0x94a3b8,
      roughness: 0.22,
      metalness: 0.9,
    });
    const cyanCrystalMat = new THREE.MeshStandardMaterial({
      color: 0x00f0ff,
      emissive: 0x00f0ff,
      emissiveIntensity: 0.65,
      roughness: 0.14,
      metalness: 0.2,
    });
    const violetTrimMat = new THREE.MeshStandardMaterial({
      color: 0x7c3aed,
      emissive: 0x7c3aed,
      emissiveIntensity: 0.45,
      roughness: 0.3,
      metalness: 0.85,
    });

    // 1. Base octagonal plinth
    const plinth = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.5, 0.16, 8), obsidianMat);
    plinth.position.y = 0.08;
    plinth.castShadow = !isSoftwareWebGl;

    // 2. Lathe housing collar
    const lathePts = [
      new THREE.Vector2(0.32, 0.0),
      new THREE.Vector2(0.36, 0.08),
      new THREE.Vector2(0.26, 0.24),
      new THREE.Vector2(0.28, 0.34),
      new THREE.Vector2(0.2, 0.4),
    ];
    const collar = new THREE.Mesh(new THREE.LatheGeometry(lathePts, 16), titaniumMat);
    collar.position.y = 0.16;
    collar.castShadow = !isSoftwareWebGl;

    // 3. Central energy core prism
    const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.21, 0), cyanCrystalMat);
    core.position.y = 0.76;

    // 4. Outer orbital telemetry ring
    this.haloOuter = new THREE.Mesh(new THREE.TorusGeometry(0.44, 0.018, 12, 48), titaniumMat);
    this.haloOuter.position.y = 0.76;
    this.haloOuter.rotation.x = Math.PI / 3;

    // 5. Inner violet gyro ring
    this.haloInner = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.014, 12, 40), violetTrimMat);
    this.haloInner.position.y = 0.76;
    this.haloInner.rotation.y = Math.PI / 4;

    // 6. Upper spire crown
    const spire = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.12, 0.28, 12), obsidianMat);
    spire.position.y = 1.18;

    this.vaultCoreGroup.add(plinth, collar, core, this.haloOuter, this.haloInner, spire);
    this.vaultCoreGroup.xb = { manipulation: true };
    this.arenaGroup.add(this.vaultCoreGroup);
  }

  private buildConsistentHashRingTowers(): void {
    const baseMat = new THREE.MeshStandardMaterial({
      color: 0x0f172a,
      roughness: 0.8,
      metalness: 0.28,
    });
    const bladeMat = new THREE.MeshStandardMaterial({
      color: 0x334155,
      roughness: 0.32,
      metalness: 0.85,
    });
    const accentMat = new THREE.MeshStandardMaterial({
      color: 0x64748b,
      roughness: 0.2,
      metalness: 0.92,
    });

    const shardIds = [
      'shard-pg-01',
      'shard-pg-02',
      'shard-pg-03',
      'shard-pg-04',
      'shard-pg-05',
      'shard-pg-06',
    ];

    shardIds.forEach((nodeId, idx) => {
      const angleRad = (idx / shardIds.length) * Math.PI * 2;
      const radius = 1.46;
      const tower = new THREE.Group();
      tower.position.set(Math.cos(angleRad) * radius, 0, Math.sin(angleRad) * radius);
      tower.lookAt(0, 0, 0);
      this.addContactShadow(tower, 0.24);

      // Part 1: Pedestal
      const ped = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.17, 0.08, 12), baseMat);
      ped.position.y = 0.04;
      ped.castShadow = !isSoftwareWebGl;

      // Part 2: Main rack spine
      const spine = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.42, 0.14), baseMat);
      spine.position.y = 0.29;
      spine.castShadow = !isSoftwareWebGl;

      // Part 3-5: Stacked metallic blade trays
      for (let b = 0; b < 3; b++) {
        const blade = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.06, 0.16), bladeMat);
        blade.position.y = 0.16 + b * 0.12;
        tower.add(blade);
      }

      // Part 6: Status visor strip
      const visorMat = new THREE.MeshStandardMaterial({
        color: 0x10b981,
        emissive: 0x10b981,
        emissiveIntensity: 0.85,
        roughness: 0.18,
        metalness: 0.4,
      });
      const visor = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.04, 0.17), visorMat);
      visor.position.y = 0.46;

      // Part 7: Telemetry mast
      const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.018, 0.16, 8), accentMat);
      mast.position.set(0.05, 0.58, 0);

      tower.add(ped, spine, visor, mast);
      this.arenaGroup.add(tower);

      this.shardTowers.push({
        nodeId,
        group: tower,
        visorMaterial: visorMat,
        angleRad,
      });
    });
  }

  private buildTransactionPackets(): void {
    const geo = new THREE.OctahedronGeometry(0.032, 0);
    const mat = new THREE.MeshStandardMaterial({
      color: 0x00f0ff,
      emissive: 0x00f0ff,
      emissiveIntensity: 0.75,
      roughness: 0.2,
      metalness: 0.6,
    });
    this.packetMesh = new THREE.InstancedMesh(geo, mat, PACKET_COUNT);
    this.packetMesh.frustumCulled = false;
    this.arenaGroup.add(this.packetMesh);
  }

  private buildSpatialCard(): void {
    this.cardStatusText = new xb.UIText({
      text: 'BOOKS BALANCED • ALL 6 SERVERS ONLINE',
      style: { fontSize: 16, color: '#10B981', textAlign: 'center' },
    });
    this.cardMetricText = new xb.UIText({
      text: 'Speed: 512 /sec | Check: 31.8ms | Scam Rings: 1',
      style: { fontSize: 18, fontWeight: 'bold', color: '#E6EDF7', textAlign: 'center' },
    });

    this.spatialCard = new xb.UICard({
      size: { width: 0.72, height: 'auto' },
      manipulation: true,
      edge: true,
      style: {
        flexDirection: 'column',
        gap: 10,
        padding: 16,
        backgroundColor: 'rgba(13, 18, 28, 0.92)',
        borderRadius: 16,
      },
      children: [
        new xb.UIText({
          text: 'AEGISPAY 3D BANK VIEW',
          style: { fontSize: 22, fontWeight: 'bold', color: '#00F0FF', textAlign: 'center' },
        }),
        this.cardMetricText,
        this.cardStatusText,
        new xb.UIPanel({
          style: { width: '100%', flexDirection: 'row', gap: 10 },
          children: [
            new xb.UIButton({
              label: 'Pause / Spin',
              icon: 'autorenew',
              style: {
                flexGrow: 1,
                backgroundColor: '#0F172A',
                color: '#00F0FF',
                borderColor: '#00F0FF',
                borderWidth: 1,
              },
              onClick: () => {
                this.autoSpin = !this.autoSpin;
              },
            }),
            new xb.UIButton({
              label: 'Test Scam Ring',
              icon: 'warning',
              style: {
                flexGrow: 1,
                backgroundColor: '#1E1B4B',
                color: '#FCA5A5',
                borderColor: '#EF4444',
                borderWidth: 1,
              },
              onClick: () => {
                this.onToggleFraudRing?.();
              },
            }),
          ],
        }),
        new xb.UIExitButton(),
      ],
    });
    this.spatialCard.position.set(0, 1.72, -1.35);
    this.add(this.spatialCard);
  }

  onSelectStart(): void {
    this.autoSpin = !this.autoSpin;
  }

  updateFromTelemetry(params: {
    tps: number;
    p99Ms: number;
    sccRings: number;
    balanced: boolean;
    shards: HashRingNode[];
  }): void {
    this.sccAlertActive = params.sccRings > 0;
    if (this.fraudRingMesh) {
      this.fraudRingMesh.visible = this.sccAlertActive;
    }
    if (this.cardMetricText) {
      this.cardMetricText.text = `Speed: ${params.tps} /sec | Check: ${params.p99Ms.toFixed(1)}ms | Scam Rings: ${params.sccRings}`;
    }
    if (this.cardStatusText) {
      this.cardStatusText.text = params.balanced
        ? `BOOKS BALANCED • ${params.shards.filter((s) => s.healthy).length}/${params.shards.length} SERVERS ONLINE`
        : 'BOOK BALANCE WARNING';
    }
    for (const tower of this.shardTowers) {
      const shard = params.shards.find((s) => s.id === tower.nodeId);
      const healthy = shard ? shard.healthy : true;
      const colorHex = healthy ? 0x10b981 : 0xef4444;
      tower.visorMaterial.color.setHex(colorHex);
      tower.visorMaterial.emissive.setHex(colorHex);
    }
  }

  setActiveInViewport(active: boolean): void {
    this.activeInViewport = active;
  }

  update(): void {
    if (!this.activeInViewport) return;
    const dt = Math.min(0.05, xb.getDeltaTime() || 0.016);
    this.elapsed += dt;

    if (this.autoSpin) {
      this.arenaGroup.rotation.y += dt * 0.16;
    }
    if (this.haloOuter) {
      this.haloOuter.rotation.z += dt * 0.85;
      this.haloOuter.rotation.y += dt * 0.42;
    }
    if (this.haloInner) {
      this.haloInner.rotation.x -= dt * 1.1;
      this.haloInner.rotation.z += dt * 0.55;
    }
    if (this.fraudRingMesh && this.sccAlertActive) {
      const scale = 1 + Math.sin(this.elapsed * 4.5) * 0.035;
      this.fraudRingMesh.scale.set(scale, scale, 1);
    }

    if (this.packetMesh) {
      for (let i = 0; i < PACKET_COUNT; i++) {
        const tower = this.shardTowers[i % this.shardTowers.length];
        const phase = ((this.elapsed * 0.55 + i * 0.137) % 1);
        const radius = 1.46 * (1 - phase);
        const angle = tower.angleRad + phase * 0.45;
        _vecA.set(
          Math.cos(angle) * radius,
          0.35 + Math.sin(phase * Math.PI) * 0.55,
          Math.sin(angle) * radius,
        );
        _vecB.setScalar(0.7 + 0.5 * Math.sin(phase * Math.PI));
        _dummy.position.copy(_vecA);
        _dummy.rotation.set(this.elapsed + i, this.elapsed * 0.8, 0);
        _dummy.scale.copy(_vecB);
        _dummy.updateMatrix();
        this.packetMesh.setMatrixAt(i, _dummy.matrix);
      }
      this.packetMesh.instanceMatrix.needsUpdate = true;
    }
  }

  dispose(): void {
    this.floorTexture?.dispose();
    this.shadowTexture?.dispose();
    this.envTarget?.dispose();
    xb.disposeObjectChildren(this.arenaGroup);
  }
}
