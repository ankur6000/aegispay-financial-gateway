import { sharedMlDsaEngine, type PqcSignatureReceipt } from '../engine/frontierMath.ts';

interface LatticePoint {
  x: number;
  y: number;
  z: number;
  isBasis: boolean;
  isShortestVec: boolean;
}

/**
 * 60 FPS devicePixelRatio-scaled 3D Rotating Hyper-Lattice Vector Cube
 * visualizing Post-Quantum ML-DSA-65 (Dilithium) lattice basis geometry
 * and firing expanding ultraviolet cryptographic shockwaves on settlement.
 */
export class LatticeCubeCanvas {
  readonly canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private container: HTMLElement;
  private width = 180;
  private height = 180;
  private dpr = 1;
  private rafId: number | null = null;
  private lastMs = performance.now();
  private angleY = 0.4;
  private angleX = 0.35;
  private active = true;
  private disposed = false;

  private shockwaves: Array<{ progress: number; color: string; label: string }> = [];
  private unsubShockwave: (() => void) | null = null;

  private readonly cubeVerts: Array<[number, number, number]> = [
    [-1, -1, -1],
    [1, -1, -1],
    [1, 1, -1],
    [-1, 1, -1],
    [-1, -1, 1],
    [1, -1, 1],
    [1, 1, 1],
    [-1, 1, 1],
  ];

  private readonly cubeEdges: Array<[number, number]> = [
    [0, 1],
    [1, 2],
    [2, 3],
    [3, 0],
    [4, 5],
    [5, 6],
    [6, 7],
    [7, 4],
    [0, 4],
    [1, 5],
    [2, 6],
    [3, 7],
  ];

  private readonly innerVerts: Array<[number, number, number]> = [
    [-0.5, -0.5, -0.5],
    [0.5, -0.5, -0.5],
    [0.5, 0.5, -0.5],
    [-0.5, 0.5, -0.5],
    [-0.5, -0.5, 0.5],
    [0.5, -0.5, 0.5],
    [0.5, 0.5, 0.5],
    [-0.5, 0.5, 0.5],
  ];

  private readonly latticePoints: LatticePoint[] = [];

  constructor(container: HTMLElement, compact = false) {
    this.container = container;
    this.canvas = document.createElement('canvas');
    this.canvas.className = 'block w-full h-full';
    this.canvas.setAttribute('data-testid', compact ? 'lattice-cube-compact' : 'lattice-cube-canvas');
    this.container.appendChild(this.canvas);

    const ctx = this.canvas.getContext('2d');
    if (!ctx) throw new Error('Could not initialize 2D context for LatticeCubeCanvas');
    this.ctx = ctx;

    // Generate 3x3x3 integer lattice basis points inside the cube
    for (let ix = -1; ix <= 1; ix++) {
      for (let iy = -1; iy <= 1; iy++) {
        for (let iz = -1; iz <= 1; iz++) {
          const isShortestVec = ix === 1 && iy === 1 && iz === 0;
          const isBasis = Math.abs(ix) + Math.abs(iy) + Math.abs(iz) === 1;
          this.latticePoints.push({
            x: ix * 0.64,
            y: iy * 0.64,
            z: iz * 0.64,
            isBasis,
            isShortestVec,
          });
        }
      }
    }

    this.unsubShockwave = sharedMlDsaEngine.onShockwave((receipt) => {
      this.triggerShockwave(receipt);
    });

    this.resize();
    this.startLoop();
  }

  triggerShockwave(receipt?: PqcSignatureReceipt): void {
    this.shockwaves.push({
      progress: 0,
      color: sharedMlDsaEngine.hybridModeEnabled ? '#A855F7' : '#00F0FF',
      label: receipt ? `${receipt.id} · ${receipt.verifyTimeMs}ms` : 'ML-DSA-65',
    });
    if (this.shockwaves.length > 6) {
      this.shockwaves.shift();
    }
  }

  setActive(active: boolean): void {
    this.active = active;
    if (active) {
      this.lastMs = performance.now();
      this.resize();
    }
  }

  resize(): void {
    const rect = this.container.getBoundingClientRect();
    const w = Math.max(64, Math.floor(rect.width));
    const h = Math.max(64, Math.floor(rect.height));
    this.width = w;
    this.height = h;
    this.dpr = Math.min(2, window.devicePixelRatio || 1);
    this.canvas.width = Math.floor(w * this.dpr);
    this.canvas.height = Math.floor(h * this.dpr);
    this.canvas.style.width = `${w}px`;
    this.canvas.style.height = `${h}px`;
  }

  private project(x: number, y: number, z: number, scale: number): { sx: number; sy: number; depth: number } {
    const cy = Math.cos(this.angleY);
    const sy = Math.sin(this.angleY);
    const cx = Math.cos(this.angleX);
    const sxRot = Math.sin(this.angleX);

    // Rotate around Y then X
    const x1 = x * cy - z * sy;
    const z1 = x * sy + z * cy;
    const y2 = y * cx - z1 * sxRot;
    const z2 = y * sxRot + z1 * cx;

    const fov = 3.4;
    const persp = fov / (fov - z2 * 0.85);
    return {
      sx: this.width * 0.5 + x1 * scale * persp,
      sy: this.height * 0.5 + y2 * scale * persp,
      depth: z2,
    };
  }

  private startLoop(): void {
    const tick = (nowMs: number) => {
      if (this.disposed) return;
      const dt = Math.min(0.05, Math.max(0.001, (nowMs - this.lastMs) / 1000));
      this.lastMs = nowMs;

      if (this.active && this.container.offsetParent !== null) {
        this.render(nowMs / 1000, dt);
      }
      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  private render(timeSec: number, dt: number): void {
    const speedMult = this.shockwaves.length > 0 ? 1.85 : 1.0;
    this.angleY += dt * 0.72 * speedMult;
    this.angleX = 0.34 + Math.sin(timeSec * 0.65) * 0.22;

    const ctx = this.ctx;
    ctx.save();
    ctx.scale(this.dpr, this.dpr);
    ctx.clearRect(0, 0, this.width, this.height);

    const minDim = Math.min(this.width, this.height);
    const scale = minDim * 0.27;
    const hybrid = sharedMlDsaEngine.hybridModeEnabled;
    const accent = hybrid ? '#A855F7' : '#00F0FF';

    // Subtle radial lattice halo
    const bgGrad = ctx.createRadialGradient(
      this.width * 0.5,
      this.height * 0.5,
      2,
      this.width * 0.5,
      this.height * 0.5,
      minDim * 0.48,
    );
    bgGrad.addColorStop(0, hybrid ? 'rgba(124, 58, 237, 0.22)' : 'rgba(0, 240, 255, 0.14)');
    bgGrad.addColorStop(1, 'rgba(5, 7, 11, 0)');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, this.width, this.height);

    // Expanding ultraviolet cryptographic shockwaves
    for (let i = this.shockwaves.length - 1; i >= 0; i--) {
      const sw = this.shockwaves[i];
      sw.progress += dt * 1.15;
      if (sw.progress >= 1) {
        this.shockwaves.splice(i, 1);
        continue;
      }
      const r = 6 + sw.progress * (minDim * 0.48);
      const alpha = (1 - sw.progress) * 0.85;
      ctx.beginPath();
      ctx.arc(this.width * 0.5, this.height * 0.5, r, 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(168, 85, 247, ${alpha.toFixed(3)})`;
      ctx.lineWidth = 2.6 * (1 - sw.progress * 0.6);
      ctx.shadowColor = '#A855F7';
      ctx.shadowBlur = 14;
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(this.width * 0.5, this.height * 0.5, r * 0.72, 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(0, 240, 255, ${(alpha * 0.7).toFixed(3)})`;
      ctx.lineWidth = 1.2;
      ctx.stroke();
    }
    ctx.shadowBlur = 0;

    // Project outer & inner tesseract wireframe
    const outerProj = this.cubeVerts.map(([x, y, z]) => this.project(x, y, z, scale));
    const innerProj = this.innerVerts.map(([x, y, z]) => this.project(x, y, z, scale));

    // Inner-to-outer hypercube struts
    ctx.strokeStyle = hybrid ? 'rgba(168, 85, 247, 0.28)' : 'rgba(0, 240, 255, 0.22)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      ctx.moveTo(innerProj[i].sx, innerProj[i].sy);
      ctx.lineTo(outerProj[i].sx, outerProj[i].sy);
    }
    ctx.stroke();

    // Inner wireframe
    ctx.strokeStyle = 'rgba(0, 240, 255, 0.48)';
    ctx.lineWidth = 1.15;
    ctx.beginPath();
    for (const [a, b] of this.cubeEdges) {
      ctx.moveTo(innerProj[a].sx, innerProj[a].sy);
      ctx.lineTo(innerProj[b].sx, innerProj[b].sy);
    }
    ctx.stroke();

    // Outer wireframe
    ctx.strokeStyle = hybrid ? 'rgba(192, 132, 252, 0.82)' : 'rgba(0, 240, 255, 0.76)';
    ctx.lineWidth = 1.65;
    ctx.shadowColor = accent;
    ctx.shadowBlur = 8;
    ctx.beginPath();
    for (const [a, b] of this.cubeEdges) {
      ctx.moveTo(outerProj[a].sx, outerProj[a].sy);
      ctx.lineTo(outerProj[b].sx, outerProj[b].sy);
    }
    ctx.stroke();
    ctx.shadowBlur = 0;

    // Shortest-vector SVP glowing beam from origin to (1,1,0) basis vector
    const originP = this.project(0, 0, 0, scale);
    const svpP = this.project(0.64, 0.64, 0, scale);
    const pulse = 0.65 + 0.35 * Math.sin(timeSec * 4.5);
    ctx.strokeStyle = `rgba(16, 185, 129, ${(0.75 + pulse * 0.25).toFixed(2)})`;
    ctx.lineWidth = 2.4;
    ctx.shadowColor = '#10B981';
    ctx.shadowBlur = 10;
    ctx.beginPath();
    ctx.moveTo(originP.sx, originP.sy);
    ctx.lineTo(svpP.sx, svpP.sy);
    ctx.stroke();
    ctx.shadowBlur = 0;

    // Integer lattice basis nodes sorted back-to-front
    const projectedPoints = this.latticePoints
      .map((lp) => ({
        lp,
        ...this.project(lp.x, lp.y, lp.z, scale),
      }))
      .sort((a, b) => a.depth - b.depth);

    for (const pt of projectedPoints) {
      const r = pt.lp.isShortestVec ? 3.8 : pt.lp.isBasis ? 2.7 : 1.7;
      ctx.beginPath();
      ctx.arc(pt.sx, pt.sy, r, 0, Math.PI * 2);
      ctx.fillStyle = pt.lp.isShortestVec
        ? '#10B981'
        : pt.lp.isBasis
          ? hybrid
            ? '#E879F9'
            : '#38BDF8'
          : 'rgba(148, 163, 184, 0.45)';
      ctx.fill();
    }

    ctx.restore();
  }

  dispose(): void {
    this.disposed = true;
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.unsubShockwave?.();
    this.unsubShockwave = null;
    this.canvas.remove();
  }
}
