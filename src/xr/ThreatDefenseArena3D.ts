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
  onBankSecured?: (state: ThreatSimState) => void;
  onBankRefundStarted?: (state: ThreatSimState) => void;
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

function createContactShadowTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  const grad = ctx.createRadialGradient(64, 64, 6, 64, 64, 62);
  grad.addColorStop(0, 'rgba(0, 0, 0, 0.72)');
  grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createHexShieldTexture(): THREE.CanvasTexture {
  const size = 512;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;

  const grad = ctx.createLinearGradient(0, 0, 0, size);
  grad.addColorStop(0, 'rgba(16, 185, 129, 0.45)');
  grad.addColorStop(0.5, 'rgba(0, 240, 255, 0.28)');
  grad.addColorStop(1, 'rgba(6, 182, 212, 0.48)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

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

function drawLabelCanvas(
  ctx: CanvasRenderingContext2D,
  title: string,
  subtitle: string,
  accentHex: string,
): void {
  ctx.clearRect(0, 0, 512, 144);
  ctx.fillStyle = 'rgba(7, 12, 22, 0.92)';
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
  ctx.font = 'bold 22px system-ui, -apple-system, sans-serif';
  ctx.fillText(subtitle, 256, 106);
}

function createLabelSprite(title: string, subtitle: string, accentHex: string): THREE.Sprite {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 144;
  const ctx = c.getContext('2d')!;
  drawLabelCanvas(ctx, title, subtitle, accentHex);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(2.45, 0.69, 1);
  return sprite;
}

function createBankFacadeSignTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 128;
  const ctx = c.getContext('2d')!;

  const grad = ctx.createLinearGradient(0, 0, 512, 0);
  grad.addColorStop(0, '#0f172a');
  grad.addColorStop(0.5, '#1e293b');
  grad.addColorStop(1, '#0f172a');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 128);

  ctx.strokeStyle = '#fbbf24';
  ctx.lineWidth = 6;
  ctx.strokeRect(6, 6, 500, 116);

  // Golden Rupee Seal
  ctx.fillStyle = '#fbbf24';
  ctx.beginPath();
  ctx.arc(64, 64, 34, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 42px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('₹', 64, 67);

  ctx.fillStyle = '#fef3c7';
  ctx.font = 'bold 44px system-ui, -apple-system, sans-serif';
  ctx.fillText('SAFE BANK', 284, 52);

  ctx.fillStyle = '#34d399';
  ctx.font = 'bold 21px system-ui, -apple-system, sans-serif';
  ctx.fillText('PROTECTS & REFUNDS MONEY', 284, 94);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createRupeeBanknoteTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 256;
  const ctx = c.getContext('2d')!;

  const grad = ctx.createLinearGradient(0, 0, 512, 256);
  grad.addColorStop(0, '#065f46');
  grad.addColorStop(0.5, '#10b981');
  grad.addColorStop(1, '#047857');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 256);

  ctx.strokeStyle = '#fef08a';
  ctx.lineWidth = 10;
  ctx.strokeRect(14, 14, 484, 228);

  ctx.strokeStyle = 'rgba(255,255,255,0.35)';
  ctx.lineWidth = 3;
  ctx.strokeRect(28, 28, 456, 200);

  // Golden circle with Rupee sign
  ctx.fillStyle = '#fef08a';
  ctx.beginPath();
  ctx.arc(256, 128, 68, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#064e3b';
  ctx.font = 'bold 92px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('₹', 256, 134);

  ctx.fillStyle = '#ecfdf5';
  ctx.font = 'bold 44px system-ui, sans-serif';
  ctx.fillText('₹500', 102, 74);
  ctx.fillText('₹500', 410, 186);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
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

  ctx.fillStyle = '#fbbf24';
  ctx.fillRect(24, 52, 42, 30);

  ctx.fillStyle = '#e0f2fe';
  ctx.font = 'bold 22px system-ui, sans-serif';
  ctx.fillText('BANK CARD ₹', 24, 34);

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

  ctx.font = 'bold 17px system-ui, sans-serif';
  ctx.fillStyle = blocked ? '#fca5a5' : '#fb7185';
  ctx.fillText(blocked ? '!! HACK STOPPED !!' : '> TRYING TO STEAL ₹...', 16, 32);

  ctx.font = '14px system-ui, sans-serif';
  ctx.fillStyle = blocked ? '#ef4444' : '#34d399';
  const lines = blocked
    ? ['TARGET: CUSTOMER ₹ MONEY', 'SHIELD WALL: 100% LOCKED', 'MONEY MOVED TO SAFE BANK', 'HACKER BLOCKED OUT']
    : ['WATCHING PAYMENT LINE', 'TRYING TO GRAB ₹...', 'HACKING IN PROGRESS...', 'ATTACKING CARD RAIL'];
  lines.forEach((line, idx) => {
    ctx.fillText(line, 16, 66 + idx * 24);
  });

  if (blocked) {
    ctx.fillStyle = 'rgba(239, 68, 68, 0.25)';
    ctx.fillRect(22, 152, 276, 32);
    ctx.fillStyle = '#fecaca';
    ctx.font = 'bold 17px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('BLOCKED • NO ACCESS', 160, 174);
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
  ctx.fillStyle = '#b45309';
  ctx.beginPath();
  ctx.arc(128, 128, 122, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#fde047';
  ctx.lineWidth = 14;
  ctx.stroke();

  ctx.fillStyle = '#fef9c3';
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
const COLOR_GOLD = new THREE.Color('#FBBF24');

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
  private userCardMat!: THREE.MeshStandardMaterial;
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

  // Safety Shield Wall & Alert Beacons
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

  // 3D Bank Building + Vault Core + Refund Overhead Arc
  private bankDoorLeft!: THREE.Mesh;
  private bankDoorRight!: THREE.Mesh;
  private bankSafeGlowMat!: THREE.MeshStandardMaterial;
  private bankVaultCore!: THREE.Mesh;
  private bankVaultRing!: THREE.Mesh;
  private bankStatusSprite!: THREE.Sprite;
  private bankStatusCanvas!: HTMLCanvasElement;
  private bankStatusCtx!: CanvasRenderingContext2D;
  private bankStatusTex!: THREE.CanvasTexture;
  private lastBankBannerKey = '';

  private refundArcCurve!: THREE.CatmullRomCurve3;
  private refundTubeMat!: THREE.MeshBasicMaterial;
  private refundArrows: THREE.Mesh[] = [];
  private refundArrowMat!: THREE.MeshStandardMaterial;
  private refundPacketBeacon!: THREE.Sprite;
  private refundBeaconCanvas!: HTMLCanvasElement;
  private refundBeaconCtx!: CanvasRenderingContext2D;
  private refundBeaconTex!: THREE.CanvasTexture;

  private merchantBeaconMat!: THREE.MeshStandardMaterial;

  // Routing Conduits, Arrows & 3D Rupee Money Bundle
  private routeArrows: THREE.Mesh[] = [];
  private routeArrowMat!: THREE.MeshStandardMaterial;
  private rupeePacketGroup!: THREE.Group;
  private rupeeHaloMat!: THREE.MeshBasicMaterial;
  private rupeeNoteMat!: THREE.MeshStandardMaterial;
  private rupeeShieldBubble!: THREE.Mesh;
  private rupeeShieldMat!: THREE.MeshBasicMaterial;
  private packetCurrentPos = new THREE.Vector3(-4.2, 1.05, 0.85);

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
    this.renderer.toneMappingExposure = 1.18;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    if (!this.isSoftwareGl) {
      this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    }

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#04070d');
    this.scene.fog = new THREE.FogExp2('#04070d', 0.02);

    this.pmremGenerator = new THREE.PMREMGenerator(this.renderer);
    this.envRenderTarget = this.pmremGenerator.fromScene(new RoomEnvironment(), 0.04);
    this.scene.environment = this.envRenderTarget.texture;
    this.scene.environmentIntensity = 0.58;

    // Wide front-three-quarter diorama framing so Customer, Hacker, Shield Wall, 3D Bank & Shop fit clearly
    this.camera = new THREE.PerspectiveCamera(44, 16 / 9, 0.1, 100);
    this.camera.position.set(0.15, 5.2, 10.2);

    this.controls = new OrbitControls(this.camera, this.canvas);
    this.controls.target.set(0.15, 1.25, -0.35);
    this.controls.enableDamping = !this.isSoftwareGl;
    this.controls.dampingFactor = 0.08;
    this.controls.maxPolarAngle = Math.PI / 2 - 0.05;
    this.controls.minPolarAngle = 0.2;
    this.controls.minDistance = 4.2;
    this.controls.maxDistance = 17.5;
    this.controls.update();

    this.buildLighting();
    this.buildEnvironmentFloor();
    this.buildHumanCardholderStation();
    this.buildPaymentRoutingRails();
    this.buildVoltWallStation();
    this.buildHackerWorkstation();
    this.buildBankVaultStation();
    this.buildRefundReturnArc();
    this.buildMerchantStation();
    this.buildRupeePacket();

    this.resize();
    if (typeof ResizeObserver !== 'undefined' && this.canvas.parentElement) {
      this.resizeObserver = new ResizeObserver(() => this.resize());
      this.resizeObserver.observe(this.canvas.parentElement);
    }
  }

  private buildLighting(): void {
    const hemi = new THREE.HemisphereLight(0x7dd3fc, 0x090d16, 0.65);
    this.scene.add(hemi);

    const key = new THREE.DirectionalLight(0xf0f9ff, 1.85);
    key.position.set(6, 12, 8);
    if (!this.isSoftwareGl) {
      key.castShadow = true;
      key.shadow.mapSize.set(1024, 1024);
      key.shadow.camera.near = 2;
      key.shadow.camera.far = 30;
      key.shadow.camera.left = -9;
      key.shadow.camera.right = 9;
      key.shadow.camera.top = 7;
      key.shadow.camera.bottom = -7;
    }
    this.scene.add(key);

    const rim = new THREE.DirectionalLight(0xa855f7, 1.15);
    rim.position.set(-7, 6, -8);
    this.scene.add(rim);

    // Hacker corner crimson accent
    const hackerGlow = new THREE.PointLight(0xf43f5e, 2.2, 7.5, 1.6);
    hackerGlow.position.set(-0.35, 2.2, -3.1);
    this.scene.add(hackerGlow);

    // Warm bank facade highlight
    const bankLight = new THREE.PointLight(0x34d399, 1.6, 7.0, 1.5);
    bankLight.position.set(2.35, 2.8, 2.2);
    this.scene.add(bankLight);

    // Dynamic alert siren point light above Shield Wall
    this.alertBeaconLight = new THREE.PointLight(0xef4444, 0, 10, 1.5);
    this.alertBeaconLight.position.set(-0.35, 3.3, 0.5);
    this.scene.add(this.alertBeaconLight);
  }

  private buildEnvironmentFloor(): void {
    const floorTex = createCyberFloorTexture(this.renderer.capabilities.getMaxAnisotropy());
    const shadowTex = createContactShadowTexture();
    this.disposableTextures.push(floorTex, shadowTex);

    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(72, 72),
      new THREE.MeshBasicMaterial({ map: floorTex }),
    );
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = !this.isSoftwareGl;
    this.scene.add(floor);

    const padMat = new THREE.MeshStandardMaterial({
      color: 0x0b1322,
      roughness: 0.55,
      metalness: 0.45,
    });
    const shadowMat = new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      opacity: 0.58,
      depthWrite: false,
    });

    const stationCoords: Array<[number, number, number]> = [
      [-4.65, 0.85, 1.25],
      [-0.35, 0.5, 1.35],
      [-0.35, -3.35, 1.65],
      [2.35, 0.85, 1.48],
      [4.95, 0.85, 1.15],
    ];
    for (const [x, z, r] of stationCoords) {
      const pad = new THREE.Mesh(new THREE.CylinderGeometry(r, r + 0.14, 0.08, 24), padMat);
      pad.position.set(x, 0.04, z);
      pad.receiveShadow = !this.isSoftwareGl;
      this.scene.add(pad);

      const shadowDisc = new THREE.Mesh(new THREE.CircleGeometry(r + 0.25, 24), shadowMat);
      shadowDisc.rotation.x = -Math.PI / 2;
      shadowDisc.position.set(x, 0.085, z);
      this.scene.add(shadowDisc);
    }
  }

  private buildHumanCardholderStation(): void {
    const group = new THREE.Group();
    group.position.set(-4.65, 0.08, 0.85);

    const suitMat = new THREE.MeshStandardMaterial({ color: 0x1e3a5f, roughness: 0.5, metalness: 0.25 });
    const skinMat = new THREE.MeshStandardMaterial({ color: 0xe2b49a, roughness: 0.55, metalness: 0.05 });
    const metalMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.28, metalness: 0.82 });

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

    const leftArm = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.05, 0.48, 8), suitMat);
    leftArm.position.set(-0.27, 0.96, 0);
    leftArm.rotation.z = 0.15;
    human.add(leftArm);

    this.userArmRight = new THREE.Group();
    this.userArmRight.position.set(0.25, 1.16, 0.04);
    const armSegment = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.048, 0.46, 8), suitMat);
    armSegment.rotation.z = -Math.PI / 2.6;
    armSegment.position.set(0.21, -0.08, 0.06);
    this.userArmRight.add(armSegment);

    const cardTex = createRupeeCardTexture();
    this.disposableTextures.push(cardTex);
    this.userCardMat = new THREE.MeshStandardMaterial({
      map: cardTex,
      emissive: 0x0284c7,
      emissiveIntensity: 0.45,
      roughness: 0.25,
    });
    this.userCardMesh = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.2, 0.025), this.userCardMat);
    this.userCardMesh.position.set(0.45, -0.14, 0.12);
    this.userCardMesh.rotation.y = -0.35;
    this.userArmRight.add(this.userCardMesh);
    human.add(this.userArmRight);
    group.add(human);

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

    const label = createLabelSprite('CUSTOMER', 'PAYING WITH ₹ CARD', '#38bdf8');
    label.position.set(0, 2.32, 0);
    group.add(label);

    this.scene.add(group);
  }

  private buildPaymentRoutingRails(): void {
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

    // Animated Directional Flow Arrows pointing Right (+X) along the payment line
    this.routeArrowMat = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x00f0ff,
      emissiveIntensity: 1.2,
      roughness: 0.2,
    });
    const arrowGeo = new THREE.ConeGeometry(0.11, 0.24, 4);
    arrowGeo.rotateZ(-Math.PI / 2);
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

    const plinth = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.18, 0.56), chassisMat);
    plinth.position.set(0, 0.09, -0.58);
    group.add(plinth);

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

    const label = createLabelSprite('SAFETY SHIELD WALL', 'STOPS HACKER ATTACKS', '#10b981');
    label.position.set(0, 3.72, 0.2);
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

    const tower = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.52, 0.48), hoodieMat);
    tower.position.set(0.72, 1.06, 0.3);
    group.add(tower);
    const towerLed = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.42, 0.04), crimsonAccent);
    towerLed.position.set(0.72, 1.06, 0.05);
    group.add(towerLed);

    const keyboard = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.03, 0.22), deskMat);
    keyboard.position.set(-0.08, 0.81, 0.12);
    group.add(keyboard);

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
      const screenHolo = new THREE.Mesh(new THREE.PlaneGeometry(0.78, 0.46), mat);
      screenHolo.position.z = 0.028;
      const stand = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.06, 0.38, 8), deskMat);
      stand.position.y = -0.26;
      mGroup.add(frame, screenFront, screenHolo, stand);
      group.add(mGroup);
    };
    makeMonitor(-0.42, 0.44, 0.32, this.monitorLeftMat);
    makeMonitor(0.28, 0.44, -0.32, this.monitorRightMat);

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

    const hacker = new THREE.Group();
    hacker.position.set(-0.08, 0.5, -0.38);

    const thighGeo = new THREE.BoxGeometry(0.16, 0.14, 0.44);
    const leftThigh = new THREE.Mesh(thighGeo, hoodieMat);
    leftThigh.position.set(-0.13, 0.05, 0.22);
    const rightThigh = new THREE.Mesh(thighGeo, hoodieMat);
    rightThigh.position.set(0.13, 0.05, 0.22);
    hacker.add(leftThigh, rightThigh);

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

    const label = createLabelSprite('HACKER AT PC', 'TRYING TO STEAL MONEY', '#ef4444');
    label.position.set(0, 2.04, 0.45);
    group.add(label);

    this.scene.add(group);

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
    // Classical 3D Bank Building (marble steps, granite columns, pediment roof, SAFE BANK sign, vault doors & lock)
    const group = new THREE.Group();
    group.position.set(2.35, 0.08, 0.85);

    const marbleMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.42, metalness: 0.12 });
    const slateHallMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.38, metalness: 0.55 });
    const goldMat = new THREE.MeshStandardMaterial({ color: 0xfbbf24, roughness: 0.25, metalness: 0.85 });

    // Stepped stone plinth & front stairs
    const stepBase = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.14, 1.75), marbleMat);
    stepBase.position.set(0, 0.07, 0);
    stepBase.castShadow = !this.isSoftwareGl;
    stepBase.receiveShadow = !this.isSoftwareGl;
    group.add(stepBase);

    const stepTop = new THREE.Mesh(new THREE.BoxGeometry(1.98, 0.12, 1.54), marbleMat);
    stepTop.position.set(0, 0.2, 0);
    group.add(stepTop);

    // Main Bank Building hall
    const mainHall = new THREE.Mesh(new THREE.BoxGeometry(1.76, 1.24, 1.12), slateHallMat);
    mainHall.position.set(0, 0.88, -0.06);
    mainHall.castShadow = !this.isSoftwareGl;
    group.add(mainHall);

    // 4 Classical front pillars
    const pillarGeo = new THREE.CylinderGeometry(0.075, 0.088, 1.18, 12);
    const capGeo = new THREE.BoxGeometry(0.22, 0.08, 0.22);
    for (const px of [-0.74, -0.32, 0.32, 0.74]) {
      const pillar = new THREE.Mesh(pillarGeo, marbleMat);
      pillar.position.set(px, 0.86, 0.6);
      pillar.castShadow = !this.isSoftwareGl;
      group.add(pillar);

      const cap = new THREE.Mesh(capGeo, goldMat);
      cap.position.set(px, 1.48, 0.6);
      group.add(cap);
    }

    // Recessed Glowing Safe Interior & Sliding Bank Vault Doors
    this.bankSafeGlowMat = new THREE.MeshStandardMaterial({
      color: 0x0ea5e9,
      emissive: 0x10b981,
      emissiveIntensity: 0.8,
      roughness: 0.2,
    });
    const innerVaultChamber = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.84, 0.18), this.bankSafeGlowMat);
    innerVaultChamber.position.set(0, 0.68, 0.44);
    group.add(innerVaultChamber);

    const doorMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.28, metalness: 0.86 });
    this.bankDoorLeft = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.82, 0.06), doorMat);
    this.bankDoorLeft.position.set(-0.14, 0.68, 0.54);
    this.bankDoorRight = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.82, 0.06), doorMat);
    this.bankDoorRight.position.set(0.14, 0.68, 0.54);
    group.add(this.bankDoorLeft, this.bankDoorRight);

    // Entablature Frieze + Crisp Front "SAFE BANK" Signboard
    const cornice = new THREE.Mesh(new THREE.BoxGeometry(2.04, 0.34, 1.48), marbleMat);
    cornice.position.set(0, 1.66, 0.06);
    group.add(cornice);

    const bankSignTex = createBankFacadeSignTexture();
    this.disposableTextures.push(bankSignTex);
    const bankSign = new THREE.Mesh(
      new THREE.PlaneGeometry(1.74, 0.42),
      new THREE.MeshBasicMaterial({ map: bankSignTex }),
    );
    bankSign.position.set(0, 1.68, 0.81);
    group.add(bankSign);

    // Classical Triangular Pediment Roof (Extruded triangle along Z)
    const roofShape = new THREE.Shape();
    roofShape.moveTo(-1.08, 0);
    roofShape.lineTo(1.08, 0);
    roofShape.lineTo(0, 0.52);
    roofShape.closePath();
    const roofGeo = new THREE.ExtrudeGeometry(roofShape, {
      depth: 1.52,
      bevelEnabled: true,
      bevelSize: 0.03,
      bevelThickness: 0.03,
      bevelSegments: 2,
    });
    roofGeo.translate(0, 0, -0.76);
    const roof = new THREE.Mesh(roofGeo, marbleMat);
    roof.position.set(0, 1.83, 0.06);
    roof.castShadow = !this.isSoftwareGl;
    group.add(roof);

    // Rooftop Rotating Vault Seal & Ring
    this.bankVaultCore = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.24, 0),
      new THREE.MeshStandardMaterial({
        color: 0x34d399,
        emissive: 0x10b981,
        emissiveIntensity: 1.2,
        roughness: 0.2,
        metalness: 0.4,
      }),
    );
    this.bankVaultCore.position.set(0, 2.68, 0.06);
    group.add(this.bankVaultCore);

    this.bankVaultRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.38, 0.025, 10, 32),
      goldMat,
    );
    this.bankVaultRing.position.set(0, 2.68, 0.06);
    group.add(this.bankVaultRing);

    // Dynamic Overhead Status Billboard above Bank (shows "BANK LOCKED ₹..." / "REFUNDING TO CUSTOMER!")
    this.bankStatusCanvas = document.createElement('canvas');
    this.bankStatusCanvas.width = 512;
    this.bankStatusCanvas.height = 144;
    this.bankStatusCtx = this.bankStatusCanvas.getContext('2d')!;
    drawLabelCanvas(this.bankStatusCtx, 'SAFE BANK', 'PROTECTS & REFUNDS ₹', '#34d399');
    this.bankStatusTex = new THREE.CanvasTexture(this.bankStatusCanvas);
    this.bankStatusTex.colorSpace = THREE.SRGBColorSpace;
    this.disposableTextures.push(this.bankStatusTex);

    this.bankStatusSprite = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: this.bankStatusTex, transparent: true, depthWrite: false }),
    );
    this.bankStatusSprite.scale.set(2.55, 0.72, 1);
    this.bankStatusSprite.position.set(0.3, 3.58, 0.1);
    group.add(this.bankStatusSprite);

    this.scene.add(group);
  }

  private buildRefundReturnArc(): void {
    // Smooth high emerald arc going from Safe Bank (x=2.35) back over the wall to Customer (x=-4.2)
    this.refundArcCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(2.35, 1.55, 0.85),
      new THREE.Vector3(1.15, 2.75, 1.25),
      new THREE.Vector3(-0.9, 3.15, 1.4),
      new THREE.Vector3(-2.75, 2.6, 1.2),
      new THREE.Vector3(-4.2, 1.35, 0.85),
    ]);

    const tubeGeo = new THREE.TubeGeometry(this.refundArcCurve, 48, 0.055, 10, false);
    this.refundTubeMat = new THREE.MeshBasicMaterial({
      color: 0x10b981,
      transparent: true,
      opacity: 0.14,
    });
    const tube = new THREE.Mesh(tubeGeo, this.refundTubeMat);
    this.scene.add(tube);

    // Directional Emerald Refund Arrows pointing BACK to Customer (-X) along the arc
    this.refundArrowMat = new THREE.MeshStandardMaterial({
      color: 0x34d399,
      emissive: 0x10b981,
      emissiveIntensity: 0.6,
      transparent: true,
      opacity: 0.3,
    });
    const arrowGeo = new THREE.ConeGeometry(0.11, 0.25, 6);
    arrowGeo.rotateX(Math.PI / 2); // align cone tip along +Z so lookAt aims tip directly along tangent!

    for (let i = 0; i < 6; i++) {
      const arrow = new THREE.Mesh(arrowGeo, this.refundArrowMat);
      const tPos = (i + 0.5) / 6;
      const pt = this.refundArcCurve.getPointAt(tPos);
      const tan = this.refundArcCurve.getTangentAt(tPos);
      arrow.position.copy(pt);
      arrow.lookAt(pt.x + tan.x, pt.y + tan.y, pt.z + tan.z);
      this.scene.add(arrow);
      this.refundArrows.push(arrow);
    }

    // Floating emerald badge riding above the refunded money bundle ("BANK REFUND ₹...")
    this.refundBeaconCanvas = document.createElement('canvas');
    this.refundBeaconCanvas.width = 512;
    this.refundBeaconCanvas.height = 128;
    this.refundBeaconCtx = this.refundBeaconCanvas.getContext('2d')!;
    this.refundBeaconTex = new THREE.CanvasTexture(this.refundBeaconCanvas);
    this.refundBeaconTex.colorSpace = THREE.SRGBColorSpace;
    this.disposableTextures.push(this.refundBeaconTex);

    this.refundPacketBeacon = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: this.refundBeaconTex, transparent: true, depthWrite: false }),
    );
    this.refundPacketBeacon.scale.set(2.3, 0.58, 1);
    this.refundPacketBeacon.visible = false;
    this.scene.add(this.refundPacketBeacon);
  }

  private buildMerchantStation(): void {
    const group = new THREE.Group();
    group.position.set(4.95, 0.08, 0.85);

    const bodyMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.38, metalness: 0.72 });
    const stand = new THREE.Mesh(new THREE.BoxGeometry(0.84, 1.15, 0.68), bodyMat);
    stand.position.y = 0.58;
    stand.castShadow = !this.isSoftwareGl;
    group.add(stand);

    // Friendly Shop Awning trim
    const awning = new THREE.Mesh(
      new THREE.BoxGeometry(0.98, 0.14, 0.82),
      new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.4, metalness: 0.2 }),
    );
    awning.position.set(0, 1.22, 0.04);
    group.add(awning);

    this.merchantBeaconMat = new THREE.MeshStandardMaterial({
      color: 0xf59e0b,
      emissive: 0xd97706,
      emissiveIntensity: 1.2,
    });
    const screen = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.36, 0.08), this.merchantBeaconMat);
    screen.position.set(0, 1.5, 0.04);
    group.add(screen);

    const label = createLabelSprite('SHOP / SELLER', 'RECEIVES SAFE PAYMENT', '#f59e0b');
    label.position.set(0, 2.32, 0);
    group.add(label);

    this.scene.add(group);
  }

  private buildRupeePacket(): void {
    // Rich 3D Rupee Money Stack (layered ₹ banknotes + gold band + stack of 3D Gold ₹ Coins + Safety Bubble)
    this.rupeePacketGroup = new THREE.Group();
    this.rupeePacketGroup.position.copy(this.packetCurrentPos);

    const noteTex = createRupeeBanknoteTexture();
    const coinTex = createRupeeTokenTexture();
    this.disposableTextures.push(noteTex, coinTex);

    this.rupeeNoteMat = new THREE.MeshStandardMaterial({
      map: noteTex,
      emissive: 0x10b981,
      emissiveIntensity: 0.42,
      roughness: 0.32,
      metalness: 0.15,
    });

    // Stack of 3 staggered ₹ Banknote Bundles
    const noteGeo = new THREE.BoxGeometry(0.68, 0.055, 0.36);
    for (let i = 0; i < 3; i++) {
      const note = new THREE.Mesh(noteGeo, this.rupeeNoteMat);
      note.position.set((i - 1) * 0.025, i * 0.058 - 0.06, 0);
      note.rotation.y = (i - 1) * 0.08;
      this.rupeePacketGroup.add(note);
    }

    // Golden strap binding the cash bundle
    const strap = new THREE.Mesh(
      new THREE.BoxGeometry(0.14, 0.19, 0.38),
      new THREE.MeshStandardMaterial({ color: 0xfbbf24, roughness: 0.25, metalness: 0.85 }),
    );
    strap.position.set(0, 0, 0);
    this.rupeePacketGroup.add(strap);

    // 3D Gold Rupee Coin perched upright on front of bundle so "₹" gleams clearly
    const coinMat = new THREE.MeshStandardMaterial({
      map: coinTex,
      emissive: 0xd97706,
      emissiveIntensity: 0.55,
      roughness: 0.22,
      metalness: 0.72,
    });
    const coinFront = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.045, 20), coinMat);
    coinFront.rotation.x = Math.PI / 2;
    coinFront.position.set(0.18, 0.16, 0.14);
    this.rupeePacketGroup.add(coinFront);

    // Orbiting Money Halo Ring
    this.rupeeHaloMat = new THREE.MeshBasicMaterial({
      color: 0x00f0ff,
      transparent: true,
      opacity: 0.78,
    });
    const halo = new THREE.Mesh(new THREE.TorusGeometry(0.46, 0.024, 10, 32), this.rupeeHaloMat);
    this.rupeePacketGroup.add(halo);

    // Protective Emerald Safety Sphere when shielded & refunded by Bank
    this.rupeeShieldMat = new THREE.MeshBasicMaterial({
      color: 0x10b981,
      transparent: true,
      opacity: 0,
      wireframe: true,
    });
    this.rupeeShieldBubble = new THREE.Mesh(new THREE.IcosahedronGeometry(0.56, 1), this.rupeeShieldMat);
    this.rupeePacketGroup.add(this.rupeeShieldBubble);

    this.scene.add(this.rupeePacketGroup);
  }

  private updateDynamicBankBanner(key: string, title: string, subtitle: string, accent: string): void {
    if (this.lastBankBannerKey === key) return;
    this.lastBankBannerKey = key;
    drawLabelCanvas(this.bankStatusCtx, title, subtitle, accent);
    this.bankStatusTex.needsUpdate = true;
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
    this.camera.position.set(0.15, 5.2, 10.2);
    this.controls.target.set(0.15, 1.25, -0.35);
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
      const maxStep = this.isSoftwareGl ? 0.38 : 0.08;
      const dt = Math.min(maxStep, Math.max(0.008, (now - this.lastTimeMs) / 1000));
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

    const step = stepThreatSimState(this.simState, dt);
    this.simState = step.state;
    if (step.justTriggeredAlert) this.callbacks.onAlertTriggered(this.simState);
    if (step.justBankSecured) this.callbacks.onBankSecured?.(this.simState);
    if (step.justBankRefundStarted) this.callbacks.onBankRefundStarted?.(this.simState);
    if (step.justBlockedSaved) this.callbacks.onAttackBlockedSaved(this.simState);
    if (step.justSettledLegit) this.callbacks.onLegitSettled(this.simState);
    if (step.justFinishedWave) {
      this.callbacks.onWaveFinished(this.simState);
      const nextMode: SimScenarioMode = this.simState.completedWaves % 3 === 2 ? 'legit' : 'attack';
      const nextName =
        nextMode === 'legit'
          ? 'Safe Shop Card Payment'
          : ['Card Hijack Attempt', 'Stolen Password Attack', 'Fake Bot Traffic'][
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

    // 1. Animate Customer tapping card & receiving Bank Refund glow
    const refundComplete = this.simState.phase === 'ATTACK_BLOCKED_SAVED';
    const tapBoost =
      this.simState.phase === 'ROUTING_START'
        ? Math.sin(t * 7.5) * 0.24
        : refundComplete
          ? Math.sin(t * 5) * 0.14
          : Math.sin(t * 1.8) * 0.05;
    this.userArmRight.rotation.x = -0.15 + tapBoost;
    this.userCardMesh.rotation.z = tapBoost * 0.5;
    this.userCardMat.emissive.copy(refundComplete ? COLOR_EMERALD : COLOR_CYAN);
    this.userCardMat.emissiveIntensity = refundComplete ? 1.6 : 0.45;
    this.posScreenMat.color.copy(refundComplete ? COLOR_EMERALD : COLOR_CYAN);
    this.posScreenMat.emissive.copy(refundComplete ? COLOR_EMERALD : COLOR_CYAN);
    this.posScreenMat.emissiveIntensity =
      this.simState.phase === 'ROUTING_START' || refundComplete ? 2.2 : 1.0;

    // 2. Animate Seated Hacker typing & recoiling when blocked
    const blockedNow =
      this.simState.phase === 'VOLT_WALL_DEPLOYING' ||
      this.simState.phase === 'BANK_SECURING_MONEY' ||
      this.simState.phase === 'BANK_REFUNDED_TO_CUSTOMER' ||
      this.simState.phase === 'ATTACK_BLOCKED_SAVED';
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

    // 3. Animate Safety Shield Wall elevation + Hex Grid Scroll + Deflection Shockwave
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

    // 4. Animate Alert Siren Strobe Beacon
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

    // 5. Animate Hacker Red Attack Laser Beam & Exploit Packets hitting the Safety Shield Wall
    const beamStartZ = -2.65;
    const wallStopZ = -0.18;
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
        const frac = (t * 1.9 + i / this.attackPackets.length) % 1;
        const z = THREE.MathUtils.lerp(beamStartZ, beamStartZ + beamSpan * this.simState.beamProgress, frac);
        pkt.position.set(-0.35 + Math.sin(t * 8 + i) * 0.14, 1.25 + Math.cos(t * 7 + i) * 0.12, z);
        pkt.rotation.set(t * 4, t * 3, 0);
      } else {
        pkt.visible = false;
      }
    }

    // 6. Animate Forward Routing Conduit Arrows
    const arrowColor =
      this.simState.phase === 'FRAUD_DETECTED_ALERT'
        ? COLOR_AMBER
        : this.simState.phase === 'ATTACK_BLOCKED_SAVED' ||
            this.simState.phase === 'BANK_REFUNDED_TO_CUSTOMER' ||
            this.simState.phase === 'LEGIT_SETTLED'
          ? COLOR_EMERALD
          : COLOR_CYAN;
    this.routeArrowMat.color.copy(arrowColor);
    this.routeArrowMat.emissive.copy(arrowColor);
    for (let i = 0; i < this.routeArrows.length; i++) {
      const arrow = this.routeArrows[i];
      const wave = 0.8 + 0.35 * Math.sin(t * 6 - i * 0.7);
      arrow.scale.setScalar(wave);
    }

    // 7. Animate 3D Bank Doors, Vault Chamber Glow & Overhead Bank Status Banner
    const bankOpen =
      this.simState.phase === 'VOLT_WALL_DEPLOYING' ||
      this.simState.phase === 'BANK_REFUNDED_TO_CUSTOMER' ||
      (this.simState.mode === 'legit' && this.simState.phase === 'BANK_SECURING_MONEY');
    const doorOffset = bankOpen ? 0.36 : 0.14;
    this.bankDoorLeft.position.x = THREE.MathUtils.damp(this.bankDoorLeft.position.x, -doorOffset, 8, dt);
    this.bankDoorRight.position.x = THREE.MathUtils.damp(this.bankDoorRight.position.x, doorOffset, 8, dt);
    this.bankSafeGlowMat.emissive.copy(
      this.simState.bankHoldProgress > 0.2 || this.simState.refundActive ? COLOR_EMERALD : COLOR_CYAN,
    );
    this.bankSafeGlowMat.emissiveIntensity =
      0.8 + this.simState.bankHoldProgress * 2.0 + (this.simState.refundActive ? 1.1 : 0);
    this.bankVaultCore.rotation.y += dt * (0.9 + this.simState.bankHoldProgress * 2.5);
    this.bankVaultRing.rotation.x += dt * 0.65;
    this.bankVaultRing.rotation.y -= dt * 0.5;

    const amtFormatted = `₹${this.simState.amountRs.toLocaleString('en-IN')}`;
    if (this.simState.phase === 'BANK_SECURING_MONEY' && this.simState.mode === 'attack') {
      this.updateDynamicBankBanner(
        `SECURE_${this.simState.amountRs}`,
        `BANK SECURED ${amtFormatted}`,
        'MONEY LOCKED SAFE INSIDE',
        '#34d399',
      );
    } else if (this.simState.phase === 'BANK_REFUNDED_TO_CUSTOMER') {
      this.updateDynamicBankBanner(
        `REFUNDING_${this.simState.amountRs}`,
        `BANK REFUNDING ${amtFormatted}`,
        'SENDING BACK TO CUSTOMER',
        '#10b981',
      );
    } else if (this.simState.phase === 'ATTACK_BLOCKED_SAVED') {
      this.updateDynamicBankBanner(
        `REFUNDED_${this.simState.amountRs}`,
        `REFUNDED ${amtFormatted}!`,
        '100% BACK IN USER CARD',
        '#34d399',
      );
    } else if (this.simState.mode === 'legit' && this.simState.phase === 'LEGIT_SETTLED') {
      this.updateDynamicBankBanner(
        `PAID_${this.simState.amountRs}`,
        `PAID ${amtFormatted} TO SHOP`,
        'SAFE PAYMENT COMPLETE',
        '#fbbf24',
      );
    } else {
      this.updateDynamicBankBanner(
        'DEFAULT',
        'SAFE BANK',
        'LOCKS & REFUNDS ₹ MONEY',
        '#a78bfa',
      );
    }

    // 8. Animate Overhead Emerald Refund Arc & Floating Bank Refund Money Packet
    const refundFlow = this.simState.refundActive;
    this.refundTubeMat.opacity = refundFlow ? 0.52 + 0.25 * Math.sin(t * 7) : 0.14;
    this.refundArrowMat.opacity = refundFlow ? 0.95 : 0.26;
    this.refundArrowMat.emissiveIntensity = refundFlow ? 1.8 : 0.4;
    for (let i = 0; i < this.refundArrows.length; i++) {
      const arrow = this.refundArrows[i];
      const frac = refundFlow ? ((t * 0.72 + i / this.refundArrows.length) % 1) : (i + 0.5) / this.refundArrows.length;
      this.refundArcCurve.getPointAt(frac, this.tmpVecA);
      this.refundArcCurve.getTangentAt(frac, this.tmpVecB);
      arrow.position.copy(this.tmpVecA);
      this.tmpVecB.add(this.tmpVecA);
      arrow.lookAt(this.tmpVecB);
      const pulse = refundFlow ? 1.1 + 0.3 * Math.sin(t * 9 - i) : 0.75;
      arrow.scale.setScalar(pulse);
    }

    // 9. Position 3D Rupee Money Stack either along Payment Line OR Overhead Bank Refund Arc
    if (this.simState.refundActive) {
      this.refundArcCurve.getPointAt(Math.max(0, Math.min(1, this.simState.refundArcProgress)), this.tmpVecA);
      this.packetCurrentPos.lerp(this.tmpVecA, Math.min(1, dt * 14));
      this.refundPacketBeacon.visible = this.simState.refundArcProgress > 0.14;
      this.refundPacketBeacon.scale.set(1.85, 0.48, 1);
      this.refundPacketBeacon.position.set(
        this.packetCurrentPos.x,
        this.packetCurrentPos.y + 0.68,
        this.packetCurrentPos.z + 0.35,
      );
      const badgeKey = `ARC_${this.simState.phase}_${this.simState.amountRs}`;
      if (this.refundPacketBeacon.userData.key !== badgeKey) {
        this.refundPacketBeacon.userData.key = badgeKey;
        drawLabelCanvas(
          this.refundBeaconCtx,
          this.simState.phase === 'ATTACK_BLOCKED_SAVED' ? 'REFUND COMPLETE!' : 'REFUND PACKET',
          `${amtFormatted} ➔ CUSTOMER`,
          '#34d399',
        );
        this.refundBeaconTex.needsUpdate = true;
      }
    } else {
      this.refundPacketBeacon.visible = false;
      const targetX = THREE.MathUtils.lerp(-4.2, 4.95, this.simState.packetT);
      const arcY = 1.08 + Math.sin(this.simState.packetT * Math.PI) * 0.36;
      this.tmpVecA.set(targetX, arcY, 0.85);
      this.packetCurrentPos.lerp(this.tmpVecA, Math.min(1, dt * 12));
    }

    this.rupeePacketGroup.position.copy(this.packetCurrentPos);
    this.rupeePacketGroup.rotation.y = Math.sin(t * 2.4) * 0.35;

    const pktColor = this.simState.packetSavedReturn
      ? COLOR_EMERALD
      : this.simState.phase === 'HACKER_INTERCEPT_ATTEMPT' || this.simState.phase === 'FRAUD_DETECTED_ALERT'
        ? COLOR_AMBER
        : COLOR_GOLD;
    this.rupeeHaloMat.color.copy(pktColor);
    this.rupeeNoteMat.emissive.copy(this.simState.packetSavedReturn ? COLOR_EMERALD : COLOR_CYAN);
    this.rupeeShieldMat.opacity = this.simState.packetSavedReturn ? 0.58 + Math.sin(t * 6) * 0.18 : 0;
    this.rupeeShieldBubble.rotation.y += dt * 1.4;

    // 10. Shop / Seller Station Status Glow
    this.merchantBeaconMat.emissive.copy(
      this.simState.phase === 'LEGIT_SETTLED' ? COLOR_EMERALD : COLOR_AMBER,
    );
    this.merchantBeaconMat.emissiveIntensity = this.simState.phase === 'LEGIT_SETTLED' ? 2.2 : 1.0;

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
