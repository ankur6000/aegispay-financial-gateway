import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import {
  createInitialThreatSimState,
  startThreatWave,
  stepThreatSimState,
  type SimPhase,
  type SimScenarioMode,
  type ThreatSimState,
} from '../engine/threatSimLogic.ts';

export interface ThreatSimCallbackEvents {
  onStateTick: (state: ThreatSimState) => void;
  onAlertTriggered: (state: ThreatSimState) => void;
  onAttackBlockedSaved: (state: ThreatSimState) => void;
  onLegitSettled: (state: ThreatSimState) => void;
  onWaveFinished: (state: ThreatSimState) => void;
}

function detectSoftwareWebGl(gl: WebGLRenderingContext | WebGL2RenderingContext): boolean {
  const dbg = gl.getExtension('WEBGL_debug_renderer_info');
  const renderer = dbg ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || '') : '';
  return /swiftshader|llvmpipe|softpipe|mesa offscreen|angle.*swiftshader/i.test(renderer);
}

function createCyberFloorTexture(anisotropy: number): THREE.CanvasTexture {
  const size = 512;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#04070d';
  ctx.fillRect(0, 0, size, size);

  const sub = size / 8;
  ctx.strokeStyle = 'rgba(56, 189, 248, 0.10)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let i = 1; i < 8; i++) {
    const p = i * sub + 0.5;
    ctx.moveTo(p, 0);
    ctx.lineTo(p, size);
    ctx.moveTo(0, p);
    ctx.lineTo(size, p);
  }
  ctx.stroke();

  ctx.strokeStyle = 'rgba(0, 240, 255, 0.22)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(1, 0);
  ctx.lineTo(1, size);
  ctx.moveTo(0, 1);
  ctx.lineTo(size, 1);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(28, 28);
  tex.anisotropy = Math.max(1, Math.min(8, anisotropy));
  return tex;
}

function createHexShieldTexture(): THREE.CanvasTexture {
  const size = 512;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;

  const grad = ctx.createLinearGradient(0, 0, 0, size);
  grad.addColorStop(0, 'rgba(16, 185, 129, 0.42)');
  grad.addColorStop(0.5, 'rgba(0, 240, 255, 0.26)');
  grad.addColorStop(1, 'rgba(6, 182, 212, 0.45)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  // Hexagonal energy lattice
  ctx.strokeStyle = 'rgba(165, 243, 252, 0.72)';
  ctx.lineWidth = 2.5;
  const r = 34;
  const dx = r * 1.5;
  const dy = r * Math.sqrt(3);
  for (let col = -1; col < size / dx + 2; col++) {
    for (let row = -1; row < size / dy + 2; row++) {
      const cx = col * dx;
      const cy = row * dy + (col % 2 === 0 ? 0 : dy / 2);
      ctx.beginPath();
      for (let k = 0; k < 6; k++) {
        const ang = (Math.PI / 3) * k;
        const px = cx + r * Math.cos(ang);
        const py = cy + r * Math.sin(ang);
        if (k === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.stroke();
    }
  }

  // Horizontal volt scanlines
  ctx.fillStyle = 'rgba(255, 255, 255, 0.18)';
  for (let y = 12; y < size; y += 48) {
    ctx.fillRect(0, y, size, 3);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

function createLabelSprite(title: string, subtitle: string, accentHex: string): THREE.Sprite {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 144;
  const ctx = c.getContext('2d')!;

  // Dark glass pill backing (canvas texture, no CSS backdrop-filter)
  ctx.fillStyle = 'rgba(7, 12, 22, 0.90)';
  ctx.strokeStyle = accentHex;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.roundRect(8, 8, 496, 128, 22);
  ctx.fill();
  ctx.stroke();

  ctx.textAlign = 'center';
  ctx.fillStyle = '#f8fafc';
  ctx.font = 'bold 34px system-ui, -apple-system, sans-serif';
  ctx.fillText(title, 256, 62);

  ctx.fillStyle = accentHex;
  ctx.font = 'bold 23px ui-monospace, SFMono-Regular, monospace';
  ctx.fillText(subtitle, 256, 106);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(2.35, 0.66, 1);
  return sprite;
}

function createRupeeCardTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 160;
  const ctx = c.getContext('2d')!;
  const grad = ctx.createLinearGradient(0, 0, 256, 160);
  grad.addColorStop(0, '#0284c7');
  grad.addColorStop(0.55, '#0f172a');
  grad.addColorStop(1, '#0d9488');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 160);

  ctx.strokeStyle = '#38bdf8';
  ctx.lineWidth = 4;
  ctx.strokeRect(4, 4, 248, 152);

  // Chip
  ctx.fillStyle = '#fbbf24';
  ctx.fillRect(24, 52, 42, 30);

  ctx.fillStyle = '#e0f2fe';
  ctx.font = 'bold 22px ui-monospace, monospace';
  ctx.fillText('AEGIS CARD ₹', 24, 34);

  ctx.fillStyle = '#5eead4';
  ctx.font = 'bold 20px ui-monospace, monospace';
  ctx.fillText('•••• 4821', 24, 124);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createMonitorScreenTexture(blocked: boolean): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 320;
  c.height = 200;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = blocked ? '#1f070c' : '#090d16';
  ctx.fillRect(0, 0, 320, 200);

  ctx.strokeStyle = blocked ? '#ef4444' : '#f43f5e';
  ctx.lineWidth = 4;
  ctx.strokeRect(4, 4, 312, 192);

  ctx.font = 'bold 16px ui-monospace, monospace';
  ctx.fillStyle = blocked ? '#fca5a5' : '#fb7185';
  ctx.fillText(blocked ? '!! CONNECTION SEVERED !!' : '> EXPLOIT_HIJACK.SH', 16, 30);

  ctx.font = '13px ui-monospace, monospace';
  ctx.fillStyle = blocked ? '#ef4444' : '#34d399';
  const lines = blocked
    ? ['TARGET: PAYMENT RAIL ₹', 'WALL: VOLT SHIELD 100%', 'PACKET STATUS: DROPPED', 'ERR: ACCESS_DENIED_403']
    : ['SCAN: RAIL_GATE_02', 'INJECT: MITM_PACKET_₹', 'BYPASS: ATTEMPTING...', 'STATUS: INTERCEPTING'];
  lines.forEach((line, idx) => {
    ctx.fillText(line, 16, 62 + idx * 24);
  });

  if (blocked) {
    ctx.fillStyle = 'rgba(239, 68, 68, 0.25)';
    ctx.fillRect(22, 152, 276, 32);
    ctx.fillStyle = '#fecaca';
    ctx.font = 'bold 17px ui-monospace, monospace';
    ctx.textAlign = 'center';
    ctx.fillText('BLOCKED BY VOLT WALL', 160, 174);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createRupeeTokenTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#082f49';
  ctx.beginPath();
  ctx.arc(128, 128, 122, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#38bdf8';
  ctx.lineWidth = 14;
  ctx.stroke();

  ctx.fillStyle = '#fef08a';
  ctx.font = 'bold 142px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('₹', 128, 136);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

const COLOR_CYAN = new THREE.Color('#00F0FF');
const COLOR_EMERALD = new THREE.Color('#10B981');
const COLOR_CRIMSON = new THREE.Color('#EF4444');
const COLOR_AMBER = new THREE.Color('#F59E0B');

export class ThreatDefenseArena3D {
  private canvas: HTMLCanvasElement;
  private callbacks: ThreatSimCallbackEvents;

  private renderer: THREE.WebGLRenderer;
  private isSoftwareGl: boolean;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private controls: OrbitControls;
  private pmremGenerator: THREE.PMREMGenerator;
  private envRenderTarget: THREE.WebGLRenderTarget;

  private simState: ThreatSimState = createInitialThreatSimState();

  // Animated Actors & Props
  private userArmRight!: THREE.Group;
  private userCardMesh!: THREE.Mesh;
  private posScreenMat!: THREE.MeshStandardMaterial;

  private hackerTorsoGroup!: THREE.Group;
  private hackerHeadGroup!: THREE.Group;
  private hackerArmLeft!: THREE.Group;
  private hackerArmRight!: THREE.Group;
  private hackerVisorMat!: THREE.MeshStandardMaterial;
  private monitorLeftMat!: THREE.MeshBasicMaterial;
  private monitorRightMat!: THREE.MeshBasicMaterial;
  private monitorTexActive!: THREE.CanvasTexture;
  private monitorTexBlocked!: THREE.CanvasTexture;
  private hackerShowingBlocked = false;

  // Volt Wall & Alert Beacons
  private voltWallBarrierGroup!: THREE.Group;
  private voltWallCurtainMat!: THREE.MeshBasicMaterial;
  private voltWallHexTex!: THREE.CanvasTexture;
  private voltWallTopRailMat!: THREE.MeshStandardMaterial;
  private voltImpactRing!: THREE.Mesh;
  private voltImpactMat!: THREE.MeshBasicMaterial;
  private voltCurrentScaleY = 0.14;
  private alertBeaconSpinner!: THREE.Group;
  private alertBeaconLight!: THREE.PointLight;
  private alertDomeMat!: THREE.MeshStandardMaterial;

  // Attack Beam & Exploit Packets
  private attackBeamMesh!: THREE.Mesh;
  private attackBeamMat!: THREE.MeshBasicMaterial;
  private attackPackets: THREE.Mesh[] = [];
  private bankVaultCore!: THREE.Mesh;
  private bankVaultRing!: THREE.Mesh;
  private merchantBeaconMat!: THREE.MeshStandardMaterial;

  // Routing Conduits, Arrows & Rupee Packet
  private routeArrows: THREE.Mesh[] = [];
  private routeArrowMat!: THREE.MeshStandardMaterial;
  private rupeePacketGroup!: THREE.Group;
  private rupeeHaloMat!: THREE.MeshBasicMaterial;
  private rupeeCoreMat!: THREE.MeshStandardMaterial;
  private rupeeShieldBubble!: THREE.Mesh;
  private rupeeShieldMat!: THREE.MeshBasicMaterial;
  private packetCurrentPos = new THREE.Vector3(-4.4, 1.05, 0.85);

  // Scratch vectors (zero GC in loop)
  private readonly tmpVecA = new THREE.Vector3();
  private readonly tmpVecB = new THREE.Vector3();

  private visible = false;
  private disposed = false;
  private loopScheduled = false;
  private rafId: number | null = null;
  private timerId: number | null = null;
  private lastTimeMs = performance.now();
  private elapsedSec = 0;
  private lastUiSyncMs = 0;
  private resizeObserver: ResizeObserver | null = null;
  private disposableTextures: THREE.Texture[] = [];

  constructor(canvas: HTMLCanvasElement, callbacks: ThreatSimCallbackEvents) {
    this.canvas = canvas;
    this.callbacks = callbacks;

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
    this.renderer.toneMappingExposure = 1.16;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    if (!this.isSoftwareGl) {
      this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    }

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#04070d');
    this.scene.fog = new THREE.FogExp2('#04070d', 0.022);

    this.pmremGenerator = new THREE.PMREMGenerator(this.renderer);
    this.envRenderTarget = this.pmremGenerator.fromScene(new RoomEnvironment(), 0.04);
    this.scene.environment = this.envRenderTarget.texture;
    this.scene.environmentIntensity = 0.55;

    // Broad front-three-quarter diorama framing showing all 5 stations clearly
    this.camera = new THREE.PerspectiveCamera(44, 16 / 9, 0.1, 100);
    this.camera.position.set(0.15, 5.1, 9.6);

    this.controls = new OrbitControls(this.camera, this.canvas);
    this.controls.target.set(0.15, 1.05, -0.35);
    this.controls.enableDamping = !this.isSoftwareGl;
    this.controls.dampingFactor = 0.08;
    this.controls.maxPolarAngle = Math.PI / 2 - 0.05;
    this.controls.minPolarAngle = 0.2;
    this.controls.minDistance = 4.2;
    this.controls.maxDistance = 16.5;
    this.controls.update();

    this.buildLighting();
    this.buildEnvironmentFloor();
    this.buildHumanCardholderStation();
    this.buildPaymentRoutingRails();
    this.buildVoltWallStation();
    this.buildHackerWorkstation();
    this.buildBankVaultStation();
    this.buildMerchantStation();
    this.buildRupeePacket();

    this.resize();
    if (typeof ResizeObserver !== 'undefined' && this.canvas.parentElement) {
      this.resizeObserver = new ResizeObserver(() => this.resize());
      this.resizeObserver.observe(this.canvas.parentElement);
    }
  }

  private buildLighting(): void {
    const hemi = new THREE.HemisphereLight(0x7dd3fc, 0x090d16, 0.6);
    this.scene.add(hemi);

    const key = new THREE.DirectionalLight(0xf0f9ff, 1.75);
    key.position.set(6, 11, 8);
    if (!this.isSoftwareGl) {
      key.castShadow = true;
      key.shadow.mapSize.set(1024, 1024);
      key.shadow.camera.near = 2;
      key.shadow.camera.far = 28;
      key.shadow.camera.left = -9;
      key.shadow.camera.right = 9;
      key.shadow.camera.top = 7;
      key.shadow.camera.bottom = -7;
    }
    this.scene.add(key);

    const rim = new THREE.DirectionalLight(0xa855f7, 1.15);
    rim.position.set(-7, 6, -8);
    this.scene.add(rim);

    // Hacker corner red accent light
    const hackerGlow = new THREE.PointLight(0xf43f5e, 2.2, 7.5, 1.6);
    hackerGlow.position.set(-0.35, 2.2, -3.1);
    this.scene.add(hackerGlow);

    // Dynamic alert siren point light above Volt Wall
    this.alertBeaconLight = new THREE.PointLight(0xef4444, 0, 10, 1.5);
    this.alertBeaconLight.position.set(-0.35, 3.3, 0.5);
    this.scene.add(this.alertBeaconLight);
  }

  private buildEnvironmentFloor(): void {
    const floorTex = createCyberFloorTexture(this.renderer.capabilities.getMaxAnisotropy());
    this.disposableTextures.push(floorTex);

    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(72, 72),
      new THREE.MeshBasicMaterial({ map: floorTex }),
    );
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = !this.isSoftwareGl;
    this.scene.add(floor);

    // Subtle dark platform pads under stations for grounded contact silhouette
    const padMat = new THREE.MeshStandardMaterial({
      color: 0x0b1322,
      roughness: 0.55,
      metalness: 0.45,
    });
    const stationCoords: Array<[number, number, number]> = [
      [-4.65, 0.85, 1.25],
      [-0.35, 0.5, 1.35],
      [-0.35, -3.35, 1.65],
      [2.35, 0.85, 1.15],
      [4.95, 0.85, 1.15],
    ];
    for (const [x, z, r] of stationCoords) {
      const pad = new THREE.Mesh(new THREE.CylinderGeometry(r, r + 0.14, 0.08, 24), padMat);
      pad.position.set(x, 0.04, z);
      pad.receiveShadow = !this.isSoftwareGl;
      this.scene.add(pad);
    }
  }

  private buildHumanCardholderStation(): void {
    const group = new THREE.Group();
    group.position.set(-4.65, 0.08, 0.85);

    const suitMat = new THREE.MeshStandardMaterial({ color: 0x1e3a5f, roughness: 0.5, metalness: 0.25 });
    const skinMat = new THREE.MeshStandardMaterial({ color: 0xe2b49a, roughness: 0.55, metalness: 0.05 });
    const metalMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.28, metalness: 0.82 });

    // Human character standing beside POS terminal
    const human = new THREE.Group();
    human.position.set(-0.35, 0, 0.05);

    const legGeo = new THREE.CylinderGeometry(0.08, 0.07, 0.72, 10);
    const leftLeg = new THREE.Mesh(legGeo, suitMat);
    leftLeg.position.set(-0.12, 0.36, 0);
    const rightLeg = new THREE.Mesh(legGeo, suitMat);
    rightLeg.position.set(0.12, 0.36, 0);
    human.add(leftLeg, rightLeg);

    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.58, 0.24), suitMat);
    torso.position.set(0, 0.98, 0);
    torso.castShadow = !this.isSoftwareGl;
    human.add(torso);

    const head = new THREE.Mesh(new THREE.SphereGeometry(0.16, 16, 14), skinMat);
    head.position.set(0, 1.44, 0);
    human.add(head);

    const visor = new THREE.Mesh(
      new THREE.BoxGeometry(0.24, 0.07, 0.12),
      new THREE.MeshStandardMaterial({
        color: 0x38bdf8,
        emissive: 0x0ea5e9,
        emissiveIntensity: 1.2,
      }),
    );
    visor.position.set(0.04, 1.45, 0.11);
    human.add(visor);

    // Left arm
    const leftArm = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.05, 0.48, 8), suitMat);
    leftArm.position.set(-0.27, 0.96, 0);
    leftArm.rotation.z = 0.15;
    human.add(leftArm);

    // Articulated right arm holding contactless Rupee Card
    this.userArmRight = new THREE.Group();
    this.userArmRight.position.set(0.25, 1.16, 0.04);
    const armSegment = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.048, 0.46, 8), suitMat);
    armSegment.rotation.z = -Math.PI / 2.6;
    armSegment.position.set(0.21, -0.08, 0.06);
    this.userArmRight.add(armSegment);

    const cardTex = createRupeeCardTexture();
    this.disposableTextures.push(cardTex);
    this.userCardMesh = new THREE.Mesh(
      new THREE.BoxGeometry(0.32, 0.20, 0.025),
      new THREE.MeshStandardMaterial({
        map: cardTex,
        emissive: 0x0284c7,
        emissiveIntensity: 0.45,
        roughness: 0.25,
      }),
    );
    this.userCardMesh.position.set(0.45, -0.14, 0.12);
    this.userCardMesh.rotation.y = -0.35;
    this.userArmRight.add(this.userCardMesh);
    human.add(this.userArmRight);
    group.add(human);

    // Sleek POS Card Reader Kiosk
    const kioskBase = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.3, 0.88, 12), metalMat);
    kioskBase.position.set(0.45, 0.44, 0);
    group.add(kioskBase);

    this.posScreenMat = new THREE.MeshStandardMaterial({
      color: 0x0ea5e9,
      emissive: 0x0ea5e9,
      emissiveIntensity: 1.3,
    });
    const posPad = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.28, 0.06), this.posScreenMat);
    posPad.position.set(0.45, 0.98, 0.02);
    posPad.rotation.x = -0.45;
    group.add(posPad);

    const label = createLabelSprite('HUMAN USER', '₹ CARD PAYMENT', '#38bdf8');
    label.position.set(0, 2.25, 0);
    group.add(label);

    this.scene.add(group);
  }

  private buildPaymentRoutingRails(): void {
    // Elevated dual routing rails from Human (-4.2) -> Gate (-0.35) -> Vault (2.35) -> Merchant (4.95)
    const railMat = new THREE.MeshStandardMaterial({
      color: 0x0f172a,
      roughness: 0.35,
      metalness: 0.8,
    });
    const glowRailMat = new THREE.MeshStandardMaterial({
      color: 0x00f0ff,
      emissive: 0x00f0ff,
      emissiveIntensity: 0.9,
      roughness: 0.2,
    });

    const totalLength = 9.2;
    const centerX = 0.35;
    const railZ = 0.85;

    const bridgeDeck = new THREE.Mesh(new THREE.BoxGeometry(totalLength, 0.06, 0.46), railMat);
    bridgeDeck.position.set(centerX, 0.72, railZ);
    this.scene.add(bridgeDeck);

    for (const offsetZ of [-0.18, 0.18]) {
      const strip = new THREE.Mesh(new THREE.BoxGeometry(totalLength, 0.035, 0.035), glowRailMat);
      strip.position.set(centerX, 0.76, railZ + offsetZ);
      this.scene.add(strip);
    }

    // Animated Directional Flow Arrows pointing Right (+X) along the payment conduit
    this.routeArrowMat = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x00f0ff,
      emissiveIntensity: 1.2,
      roughness: 0.2,
    });
    const arrowGeo = new THREE.ConeGeometry(0.11, 0.24, 4);
    arrowGeo.rotateZ(-Math.PI / 2); // Point along +X
    for (let i = 0; i < 9; i++) {
      const arrow = new THREE.Mesh(arrowGeo, this.routeArrowMat);
      arrow.position.set(-3.7 + i * 1.0, 0.82, railZ);
      this.scene.add(arrow);
      this.routeArrows.push(arrow);
    }
  }

  private buildVoltWallStation(): void {
    const group = new THREE.Group();
    group.position.set(-0.35, 0.08, 0.45);

    const chassisMat = new THREE.MeshStandardMaterial({
      color: 0x111c33,
      roughness: 0.32,
      metalness: 0.82,
    });

    // Recessed floor shield emitter plinth perpendicular to Hacker's attack vector (along X axis)
    const plinth = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.18, 0.56), chassisMat);
    plinth.position.set(0, 0.09, -0.58);
    group.add(plinth);

    // Side emitter towers flanking the Volt Wall
    for (const px of [-1.65, 1.65]) {
      const pylon = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.17, 2.75, 8), chassisMat);
      pylon.position.set(px, 1.38, -0.58);
      group.add(pylon);

      const cap = new THREE.Mesh(
        new THREE.SphereGeometry(0.14, 12, 10),
        new THREE.MeshStandardMaterial({ color: 0x10b981, emissive: 0x10b981, emissiveIntensity: 1.4 }),
      );
      cap.position.set(px, 2.78, -0.58);
      group.add(cap);
    }

    // Dynamic rising Volt Wall Energy Barrier between Hacker (z = -3.35) and Payment Conduit (z = 0.85)
    this.voltWallBarrierGroup = new THREE.Group();
    this.voltWallBarrierGroup.position.set(0, 0.16, -0.58);

    this.voltWallHexTex = createHexShieldTexture();
    this.disposableTextures.push(this.voltWallHexTex);

    this.voltWallCurtainMat = new THREE.MeshBasicMaterial({
      map: this.voltWallHexTex,
      color: 0x34d399,
      transparent: true,
      opacity: 0.85,
      side: THREE.DoubleSide,
      depthWrite: false,
    });

    const wallPlane = new THREE.Mesh(new THREE.PlaneGeometry(3.15, 2.5), this.voltWallCurtainMat);
    wallPlane.position.set(0, 1.25, 0);
    this.voltWallBarrierGroup.add(wallPlane);

    this.voltWallTopRailMat = new THREE.MeshStandardMaterial({
      color: 0x10b981,
      emissive: 0x10b981,
      emissiveIntensity: 2.0,
    });
    const topRail = new THREE.Mesh(new THREE.BoxGeometry(3.22, 0.08, 0.1), this.voltWallTopRailMat);
    topRail.position.set(0, 2.5, 0);
    this.voltWallBarrierGroup.add(topRail);

    // Shield deflection impact ring facing hacker (-Z)
    this.voltImpactMat = new THREE.MeshBasicMaterial({
      color: 0xfef08a,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.voltImpactRing = new THREE.Mesh(new THREE.RingGeometry(0.22, 0.55, 24), this.voltImpactMat);
    this.voltImpactRing.position.set(0, 1.2, -0.06);
    this.voltWallBarrierGroup.add(this.voltImpactRing);

    this.voltWallBarrierGroup.scale.set(1, this.voltCurrentScaleY, 1);
    group.add(this.voltWallBarrierGroup);

    // Rotating Security Alert Siren Beacon mounted cleanly on right pylon (x=1.65) so center Hacker view stays unobstructed
    this.alertDomeMat = new THREE.MeshStandardMaterial({
      color: 0x334155,
      emissive: 0xef4444,
      emissiveIntensity: 0.2,
      roughness: 0.15,
    });
    this.alertBeaconSpinner = new THREE.Group();
    this.alertBeaconSpinner.position.set(1.65, 3.05, -0.58);
    const dome = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.18, 0.24, 14), this.alertDomeMat);
    this.alertBeaconSpinner.add(dome);
    const arm = new THREE.Mesh(
      new THREE.BoxGeometry(0.56, 0.07, 0.07),
      new THREE.MeshStandardMaterial({ color: 0xfef08a, emissive: 0xef4444, emissiveIntensity: 2.0 }),
    );
    this.alertBeaconSpinner.add(arm);
    group.add(this.alertBeaconSpinner);

    const label = createLabelSprite('VOLT WALL SHIELD', 'AI FRAUD FIREWALL', '#10b981');
    label.position.set(0, 3.65, 0.2);
    group.add(label);

    this.scene.add(group);
  }

  private buildHackerWorkstation(): void {
    const group = new THREE.Group();
    group.position.set(-0.35, 0.08, -3.35);

    const deskMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.45, metalness: 0.6 });
    const hoodieMat = new THREE.MeshStandardMaterial({ color: 0x18181b, roughness: 0.68, metalness: 0.15 });
    const crimsonAccent = new THREE.MeshStandardMaterial({
      color: 0xef4444,
      emissive: 0xef4444,
      emissiveIntensity: 1.6,
    });

    // 1. Computer Desk (Top + 4 legs) facing +Z toward the payment conduit
    const deskTop = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.08, 0.88), deskMat);
    deskTop.position.set(0, 0.76, 0.25);
    deskTop.castShadow = !this.isSoftwareGl;
    group.add(deskTop);

    const legGeo = new THREE.CylinderGeometry(0.04, 0.04, 0.76, 8);
    for (const [lx, lz] of [
      [-0.86, -0.1],
      [0.86, -0.1],
      [-0.86, 0.6],
      [0.86, 0.6],
    ]) {
      const leg = new THREE.Mesh(legGeo, deskMat);
      leg.position.set(lx, 0.38, lz);
      group.add(leg);
    }

    // 2. Desktop Tower + Glowing Red Fan Strip + Keyboard
    const tower = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.52, 0.48), hoodieMat);
    tower.position.set(0.72, 1.06, 0.3);
    group.add(tower);
    const towerLed = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.42, 0.04), crimsonAccent);
    towerLed.position.set(0.72, 1.06, 0.05);
    group.add(towerLed);

    const keyboard = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.03, 0.22), deskMat);
    keyboard.position.set(-0.08, 0.81, 0.12);
    group.add(keyboard);

    // 3. Dual Angled Monitors facing the seated hacker (-Z) AND visible from front camera (+Z backing glow + angled screens)
    // Angle monitors slightly inward so both the camera and the hacker character frame the glowing screens cleanly
    this.monitorTexActive = createMonitorScreenTexture(false);
    this.monitorTexBlocked = createMonitorScreenTexture(true);
    this.disposableTextures.push(this.monitorTexActive, this.monitorTexBlocked);

    this.monitorLeftMat = new THREE.MeshBasicMaterial({ map: this.monitorTexActive });
    this.monitorRightMat = new THREE.MeshBasicMaterial({ map: this.monitorTexActive });

    const makeMonitor = (x: number, z: number, rotY: number, mat: THREE.MeshBasicMaterial) => {
      const mGroup = new THREE.Group();
      mGroup.position.set(x, 1.18, z);
      mGroup.rotation.y = rotY;
      const frame = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.52, 0.05), deskMat);
      const screenFront = new THREE.Mesh(new THREE.PlaneGeometry(0.78, 0.46), mat);
      screenFront.position.z = -0.028;
      screenFront.rotation.y = Math.PI;
      // Mirror screen on outer side as holographic projection so front camera sees live code/blocked banner too!
      const screenHolo = new THREE.Mesh(new THREE.PlaneGeometry(0.78, 0.46), mat);
      screenHolo.position.z = 0.028;
      const stand = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.06, 0.38, 8), deskMat);
      stand.position.y = -0.26;
      mGroup.add(frame, screenFront, screenHolo, stand);
      group.add(mGroup);
    };
    makeMonitor(-0.42, 0.44, 0.32, this.monitorLeftMat);
    makeMonitor(0.28, 0.44, -0.32, this.monitorRightMat);

    // 4. Ergonomic Chair behind desk (z = -0.45)
    const chair = new THREE.Group();
    chair.position.set(-0.08, 0, -0.45);
    const chairPed = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.28, 0.45, 10), deskMat);
    chairPed.position.y = 0.22;
    const chairSeat = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.09, 0.52), hoodieMat);
    chairSeat.position.y = 0.46;
    const chairBack = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.72, 0.09), hoodieMat);
    chairBack.position.set(0, 0.85, -0.22);
    chair.add(chairPed, chairSeat, chairBack);
    group.add(chair);

    // 5. Articulated Seated Hacker Figure sitting in chair facing desk (+Z)
    const hacker = new THREE.Group();
    hacker.position.set(-0.08, 0.5, -0.38);

    // Seated thighs/legs
    const thighGeo = new THREE.BoxGeometry(0.16, 0.14, 0.44);
    const leftThigh = new THREE.Mesh(thighGeo, hoodieMat);
    leftThigh.position.set(-0.13, 0.05, 0.22);
    const rightThigh = new THREE.Mesh(thighGeo, hoodieMat);
    rightThigh.position.set(0.13, 0.05, 0.22);
    hacker.add(leftThigh, rightThigh);

    // Articulated Torso + Hoodie Head + Articulated Typing Arms
    this.hackerTorsoGroup = new THREE.Group();
    this.hackerTorsoGroup.position.set(0, 0.1, 0);

    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.52, 0.26), hoodieMat);
    torso.position.set(0, 0.28, 0);
    this.hackerTorsoGroup.add(torso);

    this.hackerHeadGroup = new THREE.Group();
    this.hackerHeadGroup.position.set(0, 0.64, 0.02);
    const hood = new THREE.Mesh(new THREE.SphereGeometry(0.18, 16, 14), hoodieMat);
    this.hackerHeadGroup.add(hood);

    this.hackerVisorMat = new THREE.MeshStandardMaterial({
      color: 0xef4444,
      emissive: 0xef4444,
      emissiveIntensity: 2.2,
    });
    const hackerVisor = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.06, 0.12), this.hackerVisorMat);
    hackerVisor.position.set(0, 0, 0.13);
    this.hackerHeadGroup.add(hackerVisor);
    this.hackerTorsoGroup.add(this.hackerHeadGroup);

    const makeHackerArm = (sideX: number) => {
      const armPivot = new THREE.Group();
      armPivot.position.set(sideX * 0.26, 0.46, 0.05);
      const sleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.048, 0.44, 8), hoodieMat);
      sleeve.rotation.x = Math.PI / 2.4;
      sleeve.position.set(0, -0.12, 0.2);
      const hand = new THREE.Mesh(new THREE.SphereGeometry(0.055, 10, 8), crimsonAccent);
      hand.position.set(0, -0.2, 0.42);
      armPivot.add(sleeve, hand);
      this.hackerTorsoGroup.add(armPivot);
      return armPivot;
    };
    this.hackerArmLeft = makeHackerArm(-1);
    this.hackerArmRight = makeHackerArm(1);

    hacker.add(this.hackerTorsoGroup);
    group.add(hacker);

    const label = createLabelSprite('CYBER HACKER', 'LIVE HIJACK ATTEMPT', '#ef4444');
    label.position.set(0, 2.02, 0.45);
    group.add(label);

    this.scene.add(group);

    // 6. Hacker Crimson Attack Laser Beam + Exploit Packets firing from (-0.35, 1.25, -2.7) toward Payment Conduit (z = 0.85)
    this.attackBeamMat = new THREE.MeshBasicMaterial({
      color: 0xef4444,
      transparent: true,
      opacity: 0,
    });
    const beamGeo = new THREE.CylinderGeometry(0.05, 0.09, 1.0, 12);
    beamGeo.rotateX(Math.PI / 2);
    this.attackBeamMesh = new THREE.Mesh(beamGeo, this.attackBeamMat);
    this.attackBeamMesh.position.set(-0.35, 1.25, -2.7);
    this.scene.add(this.attackBeamMesh);

    const pktGeo = new THREE.OctahedronGeometry(0.11, 0);
    const pktMat = new THREE.MeshStandardMaterial({
      color: 0xef4444,
      emissive: 0xef4444,
      emissiveIntensity: 2.0,
    });
    for (let i = 0; i < 6; i++) {
      const pkt = new THREE.Mesh(pktGeo, pktMat);
      pkt.visible = false;
      this.scene.add(pkt);
      this.attackPackets.push(pkt);
    }
  }

  private buildBankVaultStation(): void {
    const group = new THREE.Group();
    group.position.set(2.35, 0.08, 0.85);

    const titaniumMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.28, metalness: 0.86 });
    const plinth = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 0.85, 0.24, 8), titaniumMat);
    plinth.position.y = 0.12;
    group.add(plinth);

    this.bankVaultCore = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.42, 0),
      new THREE.MeshStandardMaterial({
        color: 0x06b6d4,
        emissive: 0x00f0ff,
        emissiveIntensity: 1.1,
        roughness: 0.2,
        metalness: 0.35,
      }),
    );
    this.bankVaultCore.position.y = 1.18;
    group.add(this.bankVaultCore);

    this.bankVaultRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.68, 0.035, 12, 36),
      new THREE.MeshStandardMaterial({
        color: 0x8b5cf6,
        emissive: 0x7c3aed,
        emissiveIntensity: 1.2,
      }),
    );
    this.bankVaultRing.position.y = 1.18;
    group.add(this.bankVaultRing);

    const label = createLabelSprite('BANK VAULT', 'ACID SHARD ESCROW', '#a78bfa');
    label.position.set(0, 2.25, 0);
    group.add(label);

    this.scene.add(group);
  }

  private buildMerchantStation(): void {
    const group = new THREE.Group();
    group.position.set(4.95, 0.08, 0.85);

    const bodyMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.38, metalness: 0.72 });
    const stand = new THREE.Mesh(new THREE.BoxGeometry(0.74, 1.15, 0.62), bodyMat);
    stand.position.y = 0.58;
    group.add(stand);

    this.merchantBeaconMat = new THREE.MeshStandardMaterial({
      color: 0xf59e0b,
      emissive: 0xd97706,
      emissiveIntensity: 1.2,
    });
    const screen = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.38, 0.08), this.merchantBeaconMat);
    screen.position.set(0, 1.32, 0.04);
    group.add(screen);

    const dish = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.08, 0.14, 16), bodyMat);
    dish.position.set(0, 1.66, 0);
    group.add(dish);

    const label = createLabelSprite('MERCHANT', 'SETTLEMENT NODE', '#f59e0b');
    label.position.set(0, 2.25, 0);
    group.add(label);

    this.scene.add(group);
  }

  private buildRupeePacket(): void {
    this.rupeePacketGroup = new THREE.Group();
    this.rupeePacketGroup.position.copy(this.packetCurrentPos);

    const tex = createRupeeTokenTexture();
    this.disposableTextures.push(tex);

    this.rupeeCoreMat = new THREE.MeshStandardMaterial({
      map: tex,
      emissive: 0x0ea5e9,
      emissiveIntensity: 0.6,
      roughness: 0.25,
      metalness: 0.4,
    });
    const coin = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.09, 24), this.rupeeCoreMat);
    coin.rotation.x = Math.PI / 2;
    this.rupeePacketGroup.add(coin);

    this.rupeeHaloMat = new THREE.MeshBasicMaterial({
      color: 0x00f0ff,
      transparent: true,
      opacity: 0.75,
    });
    const halo = new THREE.Mesh(new THREE.TorusGeometry(0.36, 0.025, 10, 32), this.rupeeHaloMat);
    this.rupeePacketGroup.add(halo);

    // Protective Volt Escrow Bubble around user's Rupee packet when rescued
    this.rupeeShieldMat = new THREE.MeshBasicMaterial({
      color: 0x10b981,
      transparent: true,
      opacity: 0,
      wireframe: true,
    });
    this.rupeeShieldBubble = new THREE.Mesh(new THREE.IcosahedronGeometry(0.48, 1), this.rupeeShieldMat);
    this.rupeePacketGroup.add(this.rupeeShieldBubble);

    this.scene.add(this.rupeePacketGroup);
  }

  public triggerWave(
    mode: SimScenarioMode,
    attackName: string,
    amountRs: number,
    immediateAlert = false,
  ): ThreatSimState {
    this.simState = startThreatWave(this.simState, mode, attackName, amountRs, immediateAlert);
    this.callbacks.onStateTick(this.simState);
    return this.simState;
  }

  public togglePlayPause(): boolean {
    this.simState = { ...this.simState, playing: !this.simState.playing };
    this.callbacks.onStateTick(this.simState);
    return this.simState.playing;
  }

  public getState(): ThreatSimState {
    return this.simState;
  }

  public getPhase(): SimPhase {
    return this.simState.phase;
  }

  public resetCamera(): void {
    this.camera.position.set(0.15, 5.1, 9.6);
    this.controls.target.set(0.15, 1.05, -0.35);
    this.controls.update();
  }

  public setVisible(visible: boolean): void {
    this.visible = visible;
    if (visible) {
      this.resize();
      this.lastTimeMs = performance.now();
      this.renderOneFrame(0.016);
      this.scheduleNextTick();
    } else {
      this.stopLoop();
    }
  }

  public resize(): void {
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
      const dt = Math.min(0.08, Math.max(0.008, (now - this.lastTimeMs) / 1000));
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
      this.timerId = window.setTimeout(tick, 40);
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
        this.timerId = window.setTimeout(fn, 75);
      };
      this.timerId = window.setTimeout(poll, 16);
    } else {
      this.timerId = window.setTimeout(fn, 85);
    }
  }

  private renderOneFrame(dt: number): void {
    this.elapsedSec += dt;
    const t = this.elapsedSec;

    // Step deterministic timeline
    const step = stepThreatSimState(this.simState, dt);
    this.simState = step.state;
    if (step.justTriggeredAlert) this.callbacks.onAlertTriggered(this.simState);
    if (step.justBlockedSaved) this.callbacks.onAttackBlockedSaved(this.simState);
    if (step.justSettledLegit) this.callbacks.onLegitSettled(this.simState);
    if (step.justFinishedWave) {
      this.callbacks.onWaveFinished(this.simState);
      // Seamless cinematic auto-loop: alternate attack & legit waves cleanly when playing
      const nextMode: SimScenarioMode = this.simState.completedWaves % 3 === 2 ? 'legit' : 'attack';
      const nextName =
        nextMode === 'legit'
          ? 'Verified Cardholder Settlement'
          : ['MITM Payment Rail Hijack', 'Credential Stuffing Burst', 'Botnet BIN Enumeration'][
              this.simState.completedWaves % 3
            ];
      const nextAmt = nextMode === 'legit' ? 18500 : 42000 + (this.simState.completedWaves % 5) * 19500;
      this.simState = startThreatWave(this.simState, nextMode, nextName, nextAmt);
    }

    const nowMs = performance.now();
    if (nowMs - this.lastUiSyncMs > 120) {
      this.lastUiSyncMs = nowMs;
      this.callbacks.onStateTick(this.simState);
    }

    // 1. Animate Human Cardholder tapping card at POS
    const tapBoost = this.simState.phase === 'ROUTING_START' ? Math.sin(t * 7.5) * 0.24 : Math.sin(t * 1.8) * 0.05;
    this.userArmRight.rotation.x = -0.15 + tapBoost;
    this.userCardMesh.rotation.z = tapBoost * 0.5;
    this.posScreenMat.emissiveIntensity = this.simState.phase === 'ROUTING_START' ? 2.2 : 1.0;

    // 2. Animate Seated Hacker typing rapidly & leaning toward monitors, recoiling when blocked
    const blockedNow =
      this.simState.phase === 'VOLT_WALL_DEPLOYING' || this.simState.phase === 'ATTACK_BLOCKED_SAVED';
    if (blockedNow !== this.hackerShowingBlocked) {
      this.hackerShowingBlocked = blockedNow;
      const tex = blockedNow ? this.monitorTexBlocked : this.monitorTexActive;
      this.monitorLeftMat.map = tex;
      this.monitorRightMat.map = tex;
      this.monitorLeftMat.needsUpdate = true;
      this.monitorRightMat.needsUpdate = true;
    }

    const typingFreq = 10 + this.simState.hackerActive * 20;
    const typingAmp = 0.08 + this.simState.hackerActive * 0.24;
    this.hackerArmLeft.rotation.x = Math.sin(t * typingFreq) * typingAmp;
    this.hackerArmRight.rotation.x = Math.cos(t * typingFreq * 1.12) * typingAmp;
    this.hackerTorsoGroup.rotation.x = blockedNow ? -0.18 : 0.14 + this.simState.hackerActive * 0.16;
    this.hackerHeadGroup.rotation.y = Math.sin(t * 3.1) * 0.14;
    this.hackerVisorMat.emissiveIntensity = 1.2 + this.simState.hackerActive * 1.8;

    // 3. Animate Volt Wall elevation + Shield texture scroll + Impact Shockwave
    this.voltCurrentScaleY = THREE.MathUtils.damp(this.voltCurrentScaleY, this.simState.voltWallTarget, 8.5, dt);
    this.voltWallBarrierGroup.scale.set(1, Math.max(0.08, this.voltCurrentScaleY), 1);
    this.voltWallHexTex.offset.y = -(t * 0.35) % 1;

    const wallEngaged = this.simState.voltWallTarget > 0.5;
    this.voltWallCurtainMat.color.lerp(wallEngaged ? COLOR_EMERALD : COLOR_CYAN, Math.min(1, dt * 6));
    this.voltWallCurtainMat.opacity = 0.35 + this.voltCurrentScaleY * 0.55;
    this.voltWallTopRailMat.emissiveIntensity = wallEngaged ? 2.4 + Math.sin(t * 10) * 0.6 : 1.0;

    if (this.simState.deflectedPulse > 0.04) {
      this.voltImpactMat.opacity = this.simState.deflectedPulse * 0.9;
      const impactScale = 0.7 + (1 - this.simState.deflectedPulse) * 1.85;
      this.voltImpactRing.scale.set(impactScale, impactScale, 1);
    } else {
      this.voltImpactMat.opacity = 0;
    }

    // 4. Animate Alert Siren Strobe Beacon during 5-second cyber-fraud alert
    if (this.simState.alertRemainingSec > 0) {
      this.alertBeaconSpinner.rotation.y += dt * 11.5;
      const strobe = 0.5 + 0.5 * Math.sin(t * 16);
      this.alertDomeMat.color.copy(COLOR_CRIMSON);
      this.alertDomeMat.emissive.copy(COLOR_CRIMSON);
      this.alertDomeMat.emissiveIntensity = 1.6 + strobe * 2.2;
      this.alertBeaconLight.intensity = 1.8 + strobe * 3.2;
      this.alertBeaconLight.color.copy(strobe > 0.5 ? COLOR_CRIMSON : COLOR_AMBER);
    } else {
      this.alertBeaconSpinner.rotation.y += dt * 0.8;
      this.alertDomeMat.emissive.copy(COLOR_EMERALD);
      this.alertDomeMat.emissiveIntensity = 0.5;
      this.alertBeaconLight.intensity = 0;
    }

    // 5. Animate Hacker Attack Laser Beam & Exploit Packets hitting the Volt Wall
    const beamStartZ = -2.65;
    const wallStopZ = -0.18; // Stops cleanly at the Volt Wall face when deployed!
    const unblockedTargetZ = 0.85;
    const effectiveEndZ =
      this.voltCurrentScaleY > 0.45
        ? wallStopZ
        : THREE.MathUtils.lerp(beamStartZ, unblockedTargetZ, this.simState.beamProgress);
    const beamSpan = Math.max(0.05, effectiveEndZ - beamStartZ);

    if (this.simState.beamProgress > 0.04) {
      this.attackBeamMesh.visible = true;
      this.attackBeamMesh.scale.set(1, 1, beamSpan * this.simState.beamProgress);
      this.attackBeamMesh.position.set(-0.35, 1.25, beamStartZ + (beamSpan * this.simState.beamProgress) / 2);
      this.attackBeamMat.opacity = 0.45 + 0.4 * Math.abs(Math.sin(t * 14));
    } else {
      this.attackBeamMesh.visible = false;
    }

    for (let i = 0; i < this.attackPackets.length; i++) {
      const pkt = this.attackPackets[i];
      if (this.simState.beamProgress > 0.08) {
        pkt.visible = true;
        const frac = ((t * 1.9 + i / this.attackPackets.length) % 1);
        const z = THREE.MathUtils.lerp(beamStartZ, beamStartZ + beamSpan * this.simState.beamProgress, frac);
        pkt.position.set(-0.35 + Math.sin(t * 8 + i) * 0.14, 1.25 + Math.cos(t * 7 + i) * 0.12, z);
        pkt.rotation.set(t * 4, t * 3, 0);
      } else {
        pkt.visible = false;
      }
    }

    // 6. Animate Routing Conduit Directional Arrows
    const arrowColor =
      this.simState.phase === 'FRAUD_DETECTED_ALERT'
        ? COLOR_AMBER
        : this.simState.phase === 'ATTACK_BLOCKED_SAVED' || this.simState.phase === 'LEGIT_SETTLED'
          ? COLOR_EMERALD
          : COLOR_CYAN;
    this.routeArrowMat.color.copy(arrowColor);
    this.routeArrowMat.emissive.copy(arrowColor);
    for (let i = 0; i < this.routeArrows.length; i++) {
      const arrow = this.routeArrows[i];
      const wave = 0.8 + 0.35 * Math.sin(t * 6 - i * 0.7);
      arrow.scale.setScalar(wave);
    }

    // 7. Animate Rupee Transaction Orb & Protective Escrow Bubble
    const targetX = THREE.MathUtils.lerp(-4.2, 4.95, this.simState.packetT);
    const arcY = 1.05 + Math.sin(this.simState.packetT * Math.PI) * 0.38;
    this.tmpVecA.set(targetX, arcY, 0.85);
    this.packetCurrentPos.lerp(this.tmpVecA, Math.min(1, dt * 12));
    this.rupeePacketGroup.position.copy(this.packetCurrentPos);
    this.rupeePacketGroup.rotation.y = Math.sin(t * 2.2) * 0.35;

    const pktColor = this.simState.packetSavedReturn
      ? COLOR_EMERALD
      : this.simState.phase === 'HACKER_INTERCEPT_ATTEMPT' || this.simState.phase === 'FRAUD_DETECTED_ALERT'
        ? COLOR_AMBER
        : COLOR_CYAN;
    this.rupeeHaloMat.color.copy(pktColor);
    this.rupeeCoreMat.emissive.copy(pktColor);
    this.rupeeShieldMat.opacity = this.simState.packetSavedReturn ? 0.55 + Math.sin(t * 6) * 0.18 : 0;
    this.rupeeShieldBubble.rotation.y += dt * 1.4;

    // 8. Animate Bank Vault Core & Merchant Beacon
    this.bankVaultCore.rotation.y += dt * 0.9;
    this.bankVaultRing.rotation.x += dt * 0.65;
    this.bankVaultRing.rotation.y -= dt * 0.5;
    this.merchantBeaconMat.emissive.copy(
      this.simState.phase === 'LEGIT_SETTLED' ? COLOR_EMERALD : COLOR_AMBER,
    );
    this.merchantBeaconMat.emissiveIntensity = this.simState.phase === 'LEGIT_SETTLED' ? 2.2 : 1.0;

    // Keep tmpVecB touched cleanly
    this.tmpVecB.set(0, 0, 0);
    this.controls.update();
    this.renderer.render(this.scene, this.camera);
  }

  public dispose(): void {
    this.disposed = true;
    this.stopLoop();
    this.resizeObserver?.disconnect();
    this.controls.dispose();
    for (const tex of this.disposableTextures) {
      tex.dispose();
    }
    this.envRenderTarget.dispose();
    this.pmremGenerator.dispose();
    this.renderer.dispose();
  }
}
