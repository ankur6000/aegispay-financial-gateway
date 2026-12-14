import PptxGenJS from 'pptxgenjs';
import { jsPDF } from 'jspdf';
import {
  getChapterNumber,
  getSlideLayoutKind,
  MANUAL_SLIDES,
  type FlowchartStep,
  type ManualSlide,
  type SlideTemplateTheme,
} from './manualSlides.ts';

const imageDataUrlCache = new Map<string, string>();

async function urlToBase64DataUrl(url: string): Promise<string | null> {
  if (imageDataUrlCache.has(url)) {
    return imageDataUrlCache.get(url) ?? null;
  }
  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    const blob = await res.blob();
    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(new Error('Image read failed'));
      reader.readAsDataURL(blob);
    });
    if (dataUrl) {
      imageDataUrlCache.set(url, dataUrl);
      return dataUrl;
    }
    return null;
  } catch {
    return null;
  }
}

interface PptThemePalette {
  bg: string;
  surface: string;
  surfaceAlt: string;
  border: string;
  rule: string;
  accent: string;
  accentSoft: string;
  gold: string;
  emerald: string;
  title: string;
  body: string;
  muted: string;
  calloutBg: string;
  calloutBorder: string;
  calloutText: string;
  tones: Record<FlowchartStep['tone'], { fill: string; line: string; badge: string; label: string }>;
}

const PPT_THEMES: Record<SlideTemplateTheme, PptThemePalette> = {
  obsidian: {
    bg: '070B12',
    surface: '0D1422',
    surfaceAlt: '111A2C',
    border: '1E2D45',
    rule: '1E293B',
    accent: '22D3EE',
    accentSoft: '0C2838',
    gold: 'D4AF37',
    emerald: '10B981',
    title: 'F8FAFC',
    body: 'CBD5E1',
    muted: '8B9BB4',
    calloutBg: '0A1E2C',
    calloutBorder: '0891B2',
    calloutText: 'BAE6FD',
    tones: {
      cyan: { fill: '091B28', line: '22D3EE', badge: '22D3EE', label: 'F8FAFC' },
      emerald: { fill: '081F1A', line: '10B981', badge: '34D399', label: 'F8FAFC' },
      violet: { fill: '16102B', line: '8B5CF6', badge: 'A78BFA', label: 'F8FAFC' },
      amber: { fill: '22190A', line: 'D99B26', badge: 'FBBF24', label: 'F8FAFC' },
      rose: { fill: '250D14', line: 'F43F5E', badge: 'FB7185', label: 'F8FAFC' },
    },
  },
  ivory: {
    bg: 'F8FAFC',
    surface: 'FFFFFF',
    surfaceAlt: 'F1F5F9',
    border: 'CBD5E1',
    rule: 'CBD5E1',
    accent: '0369A1',
    accentSoft: 'E0F2FE',
    gold: 'B45309',
    emerald: '047857',
    title: '0F172A',
    body: '334155',
    muted: '64748B',
    calloutBg: 'F0F9FF',
    calloutBorder: '0284C7',
    calloutText: '0C4A6E',
    tones: {
      cyan: { fill: 'F0F9FF', line: '0284C7', badge: '0369A1', label: '0F172A' },
      emerald: { fill: 'ECFDF5', line: '059669', badge: '047857', label: '0F172A' },
      violet: { fill: 'EEF2FF', line: '4F46E5', badge: '4338CA', label: '0F172A' },
      amber: { fill: 'FFFBEB', line: 'B45309', badge: '92400E', label: '0F172A' },
      rose: { fill: 'FFF1F2', line: 'BE123C', badge: '9F1239', label: '0F172A' },
    },
  },
};

type Rgb = [number, number, number];

interface PdfThemePalette {
  bg: Rgb;
  surface: Rgb;
  surfaceAlt: Rgb;
  border: Rgb;
  rule: Rgb;
  accent: Rgb;
  accentSoft: Rgb;
  gold: Rgb;
  emerald: Rgb;
  title: Rgb;
  body: Rgb;
  muted: Rgb;
  calloutBg: Rgb;
  calloutBorder: Rgb;
  calloutText: Rgb;
  tones: Record<FlowchartStep['tone'], { fill: Rgb; stroke: Rgb; text: Rgb; title: Rgb }>;
}

const PDF_THEMES: Record<SlideTemplateTheme, PdfThemePalette> = {
  obsidian: {
    bg: [7, 11, 18],
    surface: [13, 20, 34],
    surfaceAlt: [17, 26, 44],
    border: [30, 45, 69],
    rule: [30, 41, 59],
    accent: [34, 211, 238],
    accentSoft: [12, 40, 56],
    gold: [212, 175, 55],
    emerald: [16, 185, 129],
    title: [248, 250, 252],
    body: [203, 213, 225],
    muted: [139, 155, 180],
    calloutBg: [10, 30, 44],
    calloutBorder: [8, 145, 178],
    calloutText: [186, 230, 253],
    tones: {
      cyan: { fill: [9, 27, 40], stroke: [34, 211, 238], text: [186, 230, 253], title: [248, 250, 252] },
      emerald: { fill: [8, 31, 26], stroke: [16, 185, 129], text: [167, 243, 208], title: [248, 250, 252] },
      violet: { fill: [22, 16, 43], stroke: [139, 92, 246], text: [221, 214, 254], title: [248, 250, 252] },
      amber: { fill: [34, 25, 10], stroke: [217, 155, 38], text: [253, 230, 138], title: [248, 250, 252] },
      rose: { fill: [37, 13, 20], stroke: [244, 63, 94], text: [254, 205, 211], title: [248, 250, 252] },
    },
  },
  ivory: {
    bg: [248, 250, 252],
    surface: [255, 255, 255],
    surfaceAlt: [241, 245, 249],
    border: [203, 213, 225],
    rule: [203, 213, 225],
    accent: [3, 105, 161],
    accentSoft: [224, 242, 254],
    gold: [180, 83, 9],
    emerald: [4, 120, 87],
    title: [15, 23, 42],
    body: [51, 65, 85],
    muted: [100, 116, 139],
    calloutBg: [240, 249, 255],
    calloutBorder: [2, 132, 199],
    calloutText: [12, 74, 110],
    tones: {
      cyan: { fill: [240, 249, 255], stroke: [2, 132, 199], text: [3, 105, 161], title: [15, 23, 42] },
      emerald: { fill: [236, 253, 245], stroke: [5, 150, 105], text: [4, 120, 87], title: [15, 23, 42] },
      violet: { fill: [238, 242, 255], stroke: [79, 70, 229], text: [67, 56, 202], title: [15, 23, 42] },
      amber: { fill: [255, 251, 235], stroke: [180, 83, 9], text: [146, 64, 14], title: [15, 23, 42] },
      rose: { fill: [255, 241, 242], stroke: [190, 18, 60], text: [159, 18, 57], title: [15, 23, 42] },
    },
  },
};

function addPptChrome(
  pptx: PptxGenJS,
  slide: PptxGenJS.Slide,
  slideData: ManualSlide,
  p: PptThemePalette,
): void {
  // Subtle top executive rule
  slide.addShape(pptx.ShapeType.rect, {
    x: 0,
    y: 0,
    w: 13.333,
    h: 0.05,
    fill: { color: p.accent },
    line: { color: p.accent, width: 0 },
  });

  // Left monogram box + running header
  slide.addShape(pptx.ShapeType.roundRect, {
    x: 0.6,
    y: 0.24,
    w: 0.34,
    h: 0.3,
    rectRadius: 0.04,
    fill: { color: p.accentSoft },
    line: { color: p.accent, width: 0.75 },
  });
  slide.addText('AP', {
    x: 0.6,
    y: 0.24,
    w: 0.34,
    h: 0.3,
    align: 'center',
    valign: 'middle',
    fontFace: 'Consolas',
    fontSize: 8.5,
    bold: true,
    color: p.accent,
  });

  slide.addText('AEGISPAY  |  EXECUTIVE SYSTEM ARCHITECTURE & USER MANUAL', {
    x: 1.04,
    y: 0.24,
    w: 7.4,
    h: 0.3,
    valign: 'middle',
    fontFace: 'Calibri',
    fontSize: 9,
    bold: true,
    color: p.muted,
  });

  const totalSlides = MANUAL_SLIDES.length;
  slide.addText(`${slideData.section.toUpperCase()}  ·  ${String(slideData.page).padStart(2, '0')} / ${totalSlides}`, {
    x: 9.0,
    y: 0.24,
    w: 3.73,
    h: 0.3,
    align: 'right',
    valign: 'middle',
    fontFace: 'Consolas',
    fontSize: 9,
    bold: true,
    color: p.accent,
  });

  slide.addShape(pptx.ShapeType.line, {
    x: 0.6,
    y: 0.64,
    w: 12.133,
    h: 0,
    line: { color: p.rule, width: 0.75 },
  });

  // Bottom institutional footer + progress track
  slide.addShape(pptx.ShapeType.line, {
    x: 0.6,
    y: 6.96,
    w: 12.133,
    h: 0,
    line: { color: p.rule, width: 0.75 },
  });

  slide.addText('AegisPay Financial Infrastructure Suite', {
    x: 0.6,
    y: 7.03,
    w: 4.5,
    h: 0.28,
    fontFace: 'Calibri',
    fontSize: 8.5,
    color: p.muted,
  });

  slide.addText('Made by Ankur Upadhyay', {
    x: 4.9,
    y: 7.03,
    w: 3.5,
    h: 0.28,
    align: 'center',
    fontFace: 'Calibri',
    fontSize: 8.5,
    bold: true,
    color: p.gold,
  });

  slide.addText(`Page ${String(slideData.page).padStart(2, '0')} of ${totalSlides}`, {
    x: 9.8,
    y: 7.03,
    w: 2.933,
    h: 0.28,
    align: 'right',
    fontFace: 'Consolas',
    fontSize: 8.5,
    color: p.muted,
  });

  // Thin progress indicator at very bottom edge
  const progW = (13.333 * slideData.page) / totalSlides;
  slide.addShape(pptx.ShapeType.rect, {
    x: 0,
    y: 7.44,
    w: progW,
    h: 0.06,
    fill: { color: p.accent },
    line: { color: p.accent, width: 0 },
  });
}

function renderPptxNumberedInsights(
  pptx: PptxGenJS,
  slide: PptxGenJS.Slide,
  bullets: string[],
  howToUse: string,
  p: PptThemePalette,
  x: number,
  y: number,
  w: number,
  h: number,
): void {
  const rowGap = 0.1;
  const calloutH = 0.78;
  const listH = h - calloutH - 0.14;
  const rowH = (listH - rowGap * (bullets.length - 1)) / bullets.length;

  bullets.forEach((b, idx) => {
    const ry = y + idx * (rowH + rowGap);
    slide.addShape(pptx.ShapeType.roundRect, {
      x,
      y: ry,
      w,
      h: rowH,
      rectRadius: 0.06,
      fill: { color: p.surface },
      line: { color: p.border, width: 0.75 },
    });

    slide.addShape(pptx.ShapeType.roundRect, {
      x: x + 0.14,
      y: ry + rowH / 2 - 0.17,
      w: 0.38,
      h: 0.34,
      rectRadius: 0.05,
      fill: { color: p.accentSoft },
      line: { color: p.accent, width: 0.6 },
    });

    slide.addText(`0${idx + 1}`, {
      x: x + 0.14,
      y: ry + rowH / 2 - 0.17,
      w: 0.38,
      h: 0.34,
      align: 'center',
      valign: 'middle',
      fontFace: 'Consolas',
      fontSize: 9.5,
      bold: true,
      color: p.accent,
    });

    slide.addText(b, {
      x: x + 0.64,
      y: ry + 0.06,
      w: w - 0.78,
      h: rowH - 0.12,
      valign: 'middle',
      fontFace: 'Calibri',
      fontSize: 11,
      color: p.body,
    });
  });

  const cy = y + listH + 0.14;
  slide.addShape(pptx.ShapeType.roundRect, {
    x,
    y: cy,
    w,
    h: calloutH,
    rectRadius: 0.06,
    fill: { color: p.calloutBg },
    line: { color: p.calloutBorder, width: 0.9 },
  });
  slide.addText(`OPERATOR GUIDE  ·  ${howToUse}`, {
    x: x + 0.16,
    y: cy + 0.08,
    w: w - 0.32,
    h: calloutH - 0.16,
    valign: 'middle',
    fontFace: 'Calibri',
    fontSize: 10,
    color: p.calloutText,
  });
}

function renderPptxFlowchart(
  pptx: PptxGenJS,
  slide: PptxGenJS.Slide,
  slideData: ManualSlide,
  p: PptThemePalette,
  rx: number,
  ry: number,
  rw: number,
  rh: number,
): void {
  const fc = slideData.flowchart!;
  slide.addShape(pptx.ShapeType.roundRect, {
    x: rx,
    y: ry,
    w: rw,
    h: rh,
    rectRadius: 0.08,
    fill: { color: p.surface },
    line: { color: p.border, width: 0.9 },
  });

  slide.addText(fc.caption.toUpperCase(), {
    x: rx + 0.22,
    y: ry + 0.16,
    w: rw - 0.44,
    h: 0.28,
    fontFace: 'Consolas',
    fontSize: 9.5,
    bold: true,
    color: p.accent,
  });

  slide.addShape(pptx.ShapeType.line, {
    x: rx + 0.22,
    y: ry + 0.48,
    w: rw - 0.44,
    h: 0,
    line: { color: p.rule, width: 0.6 },
  });

  const steps = fc.steps;
  const n = steps.length;
  const startY = ry + 0.62;
  const availH = rh - 0.82;
  const gap = 0.2;
  const boxH = (availH - (n - 1) * gap) / n;

  steps.forEach((st, idx) => {
    const pal = p.tones[st.tone];
    const y = startY + idx * (boxH + gap);

    slide.addShape(pptx.ShapeType.roundRect, {
      x: rx + 0.24,
      y,
      w: rw - 0.48,
      h: boxH,
      rectRadius: 0.07,
      fill: { color: pal.fill },
      line: { color: pal.line, width: 1.1 },
    });

    slide.addShape(pptx.ShapeType.roundRect, {
      x: rx + 0.38,
      y: y + boxH / 2 - 0.16,
      w: 0.46,
      h: 0.32,
      rectRadius: 0.04,
      fill: { color: p.surfaceAlt },
      line: { color: pal.line, width: 0.75 },
    });

    slide.addText(st.code, {
      x: rx + 0.38,
      y: y + boxH / 2 - 0.16,
      w: 0.46,
      h: 0.32,
      align: 'center',
      valign: 'middle',
      fontFace: 'Consolas',
      fontSize: 9,
      bold: true,
      color: pal.badge,
    });

    slide.addText(st.label, {
      x: rx + 0.96,
      y: y + 0.04,
      w: 2.35,
      h: boxH - 0.08,
      valign: 'middle',
      fontFace: 'Calibri',
      fontSize: 11.5,
      bold: true,
      color: pal.label,
    });

    slide.addText(st.detail, {
      x: rx + 3.35,
      y: y + 0.04,
      w: rw - 3.72,
      h: boxH - 0.08,
      align: 'right',
      valign: 'middle',
      fontFace: 'Consolas',
      fontSize: 9.5,
      color: pal.badge,
    });

    if (idx < n - 1) {
      const cx = rx + rw / 2;
      slide.addShape(pptx.ShapeType.downArrow, {
        x: cx - 0.09,
        y: y + boxH + 0.03,
        w: 0.18,
        h: gap - 0.06,
        fill: { color: p.accent },
        line: { color: p.accent, width: 0 },
      });
    }
  });
}

function renderPptxVisualExhibit(
  pptx: PptxGenJS,
  slide: PptxGenJS.Slide,
  slideData: ManualSlide,
  p: PptThemePalette,
  rx: number,
  ry: number,
  rw: number,
  rh: number,
): void {
  slide.addShape(pptx.ShapeType.roundRect, {
    x: rx,
    y: ry,
    w: rw,
    h: rh,
    rectRadius: 0.08,
    fill: { color: p.surface },
    line: { color: p.border, width: 0.9 },
  });

  const dataUrl = slideData.imageUrl ? imageDataUrlCache.get(slideData.imageUrl) : null;
  const imgH = slideData.keyMetrics?.length ? 3.22 : 3.82;
  if (dataUrl) {
    slide.addImage({
      data: dataUrl,
      x: rx + 0.16,
      y: ry + 0.16,
      w: rw - 0.32,
      h: imgH,
    });
  }

  if (slideData.imageCaption) {
    slide.addText(slideData.imageCaption, {
      x: rx + 0.2,
      y: ry + 0.2 + imgH,
      w: rw - 0.4,
      h: 0.36,
      align: 'center',
      valign: 'middle',
      fontFace: 'Consolas',
      fontSize: 8.8,
      color: p.muted,
    });
  }

  if (slideData.keyMetrics && slideData.keyMetrics.length > 0) {
    const count = slideData.keyMetrics.length;
    const mw = (rw - 0.32 - (count - 1) * 0.12) / count;
    slideData.keyMetrics.forEach((m, idx) => {
      const mx = rx + 0.16 + idx * (mw + 0.12);
      const my = ry + rh - 0.68;
      slide.addShape(pptx.ShapeType.roundRect, {
        x: mx,
        y: my,
        w: mw,
        h: 0.54,
        rectRadius: 0.05,
        fill: { color: p.surfaceAlt },
        line: { color: p.border, width: 0.7 },
      });
      slide.addText(m.label.toUpperCase(), {
        x: mx + 0.06,
        y: my + 0.05,
        w: mw - 0.12,
        h: 0.2,
        align: 'center',
        fontFace: 'Consolas',
        fontSize: 7.2,
        color: p.muted,
      });
      slide.addText(m.value, {
        x: mx + 0.06,
        y: my + 0.24,
        w: mw - 0.12,
        h: 0.24,
        align: 'center',
        fontFace: 'Consolas',
        fontSize: 9,
        bold: true,
        color: p.accent,
      });
    });
  }
}

/**
 * Generates and downloads an executive 30-slide PowerPoint (.pptx) User Manual
 * with 5 distinct boardroom layouts and selectable Obsidian Executive / Boardroom Ivory themes.
 */
export async function exportUserManualPptx(
  theme: SlideTemplateTheme = 'obsidian',
  onProgress?: (label: string) => void,
): Promise<{ filename: string; slideCount: number }> {
  const p = PPT_THEMES[theme];
  const totalSlides = MANUAL_SLIDES.length;
  onProgress?.(`Building ${totalSlides}-slide ${theme === 'ivory' ? 'Light Theme' : 'Dark Theme'} PowerPoint...`);

  const pptx = new PptxGenJS();
  pptx.layout = 'LAYOUT_WIDE'; // 13.333 x 7.5 in
  pptx.author = 'Ankur Upadhyay';
  pptx.company = 'AegisPay';
  pptx.subject = `AegisPay Executive ${totalSlides}-Slide System Architecture & User Manual`;
  pptx.title = `AegisPay — Executive Presentation & User Manual (${totalSlides} Slides)`;

  const uniqueUrls = Array.from(
    new Set(MANUAL_SLIDES.map((s) => s.imageUrl).filter((u): u is string => Boolean(u))),
  );
  onProgress?.('Embedding high-resolution architectural visuals...');
  await Promise.all(uniqueUrls.map((u) => urlToBase64DataUrl(u)));

  for (const slideData of MANUAL_SLIDES) {
    const layout = getSlideLayoutKind(slideData);
    const slide = pptx.addSlide();
    slide.background = { color: p.bg };

    if (layout === 'cover') {
      // Executive Title Cover Layout
      slide.addShape(pptx.ShapeType.rect, {
        x: 0,
        y: 0,
        w: 0.14,
        h: 7.5,
        fill: { color: p.accent },
        line: { color: p.accent, width: 0 },
      });

      slide.addShape(pptx.ShapeType.roundRect, {
        x: 0.72,
        y: 0.65,
        w: 0.56,
        h: 0.52,
        rectRadius: 0.08,
        fill: { color: p.accentSoft },
        line: { color: p.accent, width: 1.2 },
      });
      slide.addText('AP', {
        x: 0.72,
        y: 0.65,
        w: 0.56,
        h: 0.52,
        align: 'center',
        valign: 'middle',
        fontFace: 'Consolas',
        fontSize: 15,
        bold: true,
        color: p.accent,
      });

      slide.addText('AEGISPAY  ·  OFFICIAL USER MANUAL & ARCHITECTURE DECK', {
        x: 1.44,
        y: 0.72,
        w: 6.2,
        h: 0.38,
        valign: 'middle',
        fontFace: 'Consolas',
        fontSize: 10.5,
        bold: true,
        color: p.accent,
      });

      slide.addText('AegisPay\nPayment Gateway,\nACID Ledger &\nFraud Defense Suite', {
        x: 0.72,
        y: 1.48,
        w: 5.9,
        h: 2.75,
        fontFace: 'Calibri',
        fontSize: 34,
        bold: true,
        color: p.title,
      });

      slide.addText(slideData.subtitle, {
        x: 0.72,
        y: 4.25,
        w: 5.8,
        h: 1.0,
        fontFace: 'Calibri',
        fontSize: 12.5,
        color: p.body,
      });

      // Executive presenter & metadata footer block on cover
      slide.addShape(pptx.ShapeType.line, {
        x: 0.72,
        y: 5.42,
        w: 5.7,
        h: 0,
        line: { color: p.gold, width: 1.5 },
      });

      slide.addText('MADE BY ANKUR UPADHYAY', {
        x: 0.72,
        y: 5.58,
        w: 5.7,
        h: 0.36,
        fontFace: 'Calibri',
        fontSize: 14,
        bold: true,
        color: p.gold,
      });

      slide.addText(`${totalSlides}-Slide Interactive Presentation  ·  Demo Login: ID 001 / Password 001`, {
        x: 0.72,
        y: 5.95,
        w: 5.7,
        h: 0.3,
        fontFace: 'Consolas',
        fontSize: 9.5,
        color: p.muted,
      });

      // Right architectural framed showcase on cover
      renderPptxVisualExhibit(pptx, slide, slideData, p, 6.82, 0.85, 5.9, 5.55);

      slide.addText(`Page 01 of ${totalSlides}  ·  AegisPay Executive Template`, {
        x: 0.72,
        y: 6.98,
        w: 12.0,
        h: 0.3,
        align: 'right',
        fontFace: 'Consolas',
        fontSize: 8.5,
        color: p.muted,
      });
      continue;
    }

    if (layout === 'closing') {
      // Prestigious Closing & Attribution Slide
      slide.addShape(pptx.ShapeType.rect, {
        x: 0,
        y: 0,
        w: 13.333,
        h: 0.08,
        fill: { color: p.gold },
        line: { color: p.gold, width: 0 },
      });

      slide.addText(`END OF ${totalSlides}-SLIDE EXECUTIVE PRESENTATION  ·  SLIDE ${totalSlides} / ${totalSlides}`, {
        x: 0.75,
        y: 0.45,
        w: 11.83,
        h: 0.3,
        fontFace: 'Consolas',
        fontSize: 10,
        bold: true,
        color: p.accent,
      });

      slide.addText('Made by Ankur Upadhyay', {
        x: 0.75,
        y: 1.0,
        w: 7.2,
        h: 0.85,
        fontFace: 'Calibri',
        fontSize: 38,
        bold: true,
        color: p.title,
      });

      slide.addShape(pptx.ShapeType.line, {
        x: 0.75,
        y: 1.92,
        w: 2.8,
        h: 0,
        line: { color: p.gold, width: 2.2 },
      });

      slide.addText(slideData.subtitle, {
        x: 0.75,
        y: 2.08,
        w: 6.0,
        h: 0.8,
        fontFace: 'Calibri',
        fontSize: 13,
        color: p.body,
      });

      renderPptxNumberedInsights(pptx, slide, slideData.bullets, slideData.howToUse, p, 0.75, 2.98, 6.0, 3.65);
      renderPptxVisualExhibit(pptx, slide, slideData, p, 7.02, 1.0, 5.65, 5.63);

      slide.addShape(pptx.ShapeType.line, {
        x: 0.75,
        y: 6.94,
        w: 11.92,
        h: 0,
        line: { color: p.rule, width: 0.75 },
      });
      slide.addText(`AEGISPAY PLATFORM  ·  DESIGNED & BUILT BY ANKUR UPADHYAY  ·  ${totalSlides} / ${totalSlides}`, {
        x: 0.75,
        y: 7.02,
        w: 11.92,
        h: 0.3,
        align: 'center',
        fontFace: 'Consolas',
        fontSize: 9.5,
        bold: true,
        color: p.gold,
      });
      continue;
    }

    // Running chrome for Divider, Visual, and Flowchart slides
    addPptChrome(pptx, slide, slideData, p);

    if (layout === 'divider') {
      const chap = getChapterNumber(slideData.section);
      // Editorial Chapter Number Pill/Block + Title
      slide.addShape(pptx.ShapeType.roundRect, {
        x: 0.6,
        y: 0.85,
        w: 1.05,
        h: 0.92,
        rectRadius: 0.08,
        fill: { color: p.accentSoft },
        line: { color: p.accent, width: 1.1 },
      });
      slide.addText(chap, {
        x: 0.6,
        y: 0.85,
        w: 1.05,
        h: 0.92,
        align: 'center',
        valign: 'middle',
        fontFace: 'Consolas',
        fontSize: 28,
        bold: true,
        color: p.accent,
      });

      slide.addText(`CHAPTER ${chap}  ·  ${slideData.section.toUpperCase()}`, {
        x: 1.82,
        y: 0.85,
        w: 10.9,
        h: 0.28,
        fontFace: 'Consolas',
        fontSize: 9.5,
        bold: true,
        color: p.gold,
      });
      slide.addText(slideData.title, {
        x: 1.82,
        y: 1.14,
        w: 10.9,
        h: 0.62,
        fontFace: 'Calibri',
        fontSize: 24,
        bold: true,
        color: p.title,
      });
      slide.addText(slideData.subtitle, {
        x: 0.6,
        y: 1.88,
        w: 12.13,
        h: 0.48,
        fontFace: 'Calibri',
        fontSize: 12,
        color: p.body,
      });

      renderPptxNumberedInsights(pptx, slide, slideData.bullets, slideData.howToUse, p, 0.6, 2.48, 5.88, 4.3);
      if (slideData.imageUrl) {
        renderPptxVisualExhibit(pptx, slide, slideData, p, 6.72, 2.48, 6.01, 4.3);
      } else if (slideData.flowchart) {
        renderPptxFlowchart(pptx, slide, slideData, p, 6.72, 2.48, 6.01, 4.3);
      }
      continue;
    }

    // Standard Visual Showcase OR Flowchart Executive Slide
    slide.addText(slideData.title, {
      x: 0.6,
      y: 0.8,
      w: 12.13,
      h: 0.56,
      fontFace: 'Calibri',
      fontSize: 24,
      bold: true,
      color: p.title,
    });
    slide.addText(slideData.subtitle, {
      x: 0.6,
      y: 1.38,
      w: 12.13,
      h: 0.52,
      fontFace: 'Calibri',
      fontSize: 12,
      color: p.body,
    });

    renderPptxNumberedInsights(pptx, slide, slideData.bullets, slideData.howToUse, p, 0.6, 2.04, 5.88, 4.74);

    if (layout === 'visual' && slideData.imageUrl) {
      renderPptxVisualExhibit(pptx, slide, slideData, p, 6.72, 2.04, 6.01, 4.74);
    } else if (slideData.flowchart) {
      renderPptxFlowchart(pptx, slide, slideData, p, 6.72, 2.04, 6.01, 4.74);
    }
  }

  onProgress?.('Writing PowerPoint (.pptx) file...');
  const suffix = theme === 'ivory' ? 'Light_Theme' : 'Dark_Theme';
  const filename = `AegisPay_User_Manual_${totalSlides}_Slides_${suffix}_Ankur_Upadhyay.pptx`;
  await pptx.writeFile({ fileName: filename });
  return { filename, slideCount: MANUAL_SLIDES.length };
}

function drawPdfChrome(doc: jsPDF, slideData: ManualSlide, p: PdfThemePalette): void {
  const totalSlides = MANUAL_SLIDES.length;
  // Top accent hairline
  doc.setFillColor(...p.accent);
  doc.rect(0, 0, 297, 1.6, 'F');

  // Monogram badge
  doc.setFillColor(...p.accentSoft);
  doc.setDrawColor(...p.accent);
  doc.setLineWidth(0.3);
  doc.roundedRect(13, 5, 7.5, 6.5, 1.2, 1.2, 'FD');
  doc.setFont('courier', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(...p.accent);
  doc.text('AP', 16.75, 9.2, { align: 'center' });

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(...p.muted);
  doc.text('AEGISPAY  |  EXECUTIVE SYSTEM ARCHITECTURE & USER MANUAL', 23, 9.2);

  doc.setFont('courier', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(...p.accent);
  doc.text(
    `${slideData.section.toUpperCase()}  ·  ${String(slideData.page).padStart(2, '0')} / ${totalSlides}`,
    284,
    9.2,
    { align: 'right' },
  );

  doc.setDrawColor(...p.rule);
  doc.setLineWidth(0.25);
  doc.line(13, 14, 284, 14);

  // Footer
  doc.line(13, 155, 284, 155);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(...p.muted);
  doc.text('AegisPay Financial Infrastructure Suite', 13, 160.5);

  doc.setFont('helvetica', 'bold');
  doc.setTextColor(...p.gold);
  doc.text('Made by Ankur Upadhyay', 148.5, 160.5, { align: 'center' });

  doc.setFont('courier', 'normal');
  doc.setTextColor(...p.muted);
  doc.text(`Page ${String(slideData.page).padStart(2, '0')} of ${totalSlides}`, 284, 160.5, { align: 'right' });

  // Progress bar along bottom edge
  doc.setFillColor(...p.accent);
  doc.rect(0, 165.4, (297 * slideData.page) / totalSlides, 1.6, 'F');
}

function drawPdfInsights(
  doc: jsPDF,
  bullets: string[],
  howToUse: string,
  p: PdfThemePalette,
  x: number,
  y: number,
  w: number,
  h: number,
): void {
  const calloutH = 18;
  const gap = 2.4;
  const listH = h - calloutH - 3.2;
  const rowH = (listH - gap * (bullets.length - 1)) / bullets.length;

  bullets.forEach((b, idx) => {
    const ry = y + idx * (rowH + gap);
    doc.setFillColor(...p.surface);
    doc.setDrawColor(...p.border);
    doc.setLineWidth(0.28);
    doc.roundedRect(x, ry, w, rowH, 1.8, 1.8, 'FD');

    doc.setFillColor(...p.accentSoft);
    doc.setDrawColor(...p.accent);
    doc.roundedRect(x + 3, ry + rowH / 2 - 3.8, 8.2, 7.6, 1.2, 1.2, 'FD');

    doc.setFont('courier', 'bold');
    doc.setFontSize(7.8);
    doc.setTextColor(...p.accent);
    doc.text(`0${idx + 1}`, x + 7.1, ry + rowH / 2 + 1.1, { align: 'center' });

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.6);
    doc.setTextColor(...p.body);
    const wrapped = doc.splitTextToSize(b, w - 16.5);
    const lines = wrapped.slice(0, 3);
    const textStartY = ry + rowH / 2 - ((lines.length - 1) * 3.8) / 2 + 1.1;
    doc.text(lines, x + 13.8, textStartY);
  });

  const cy = y + listH + 3.2;
  doc.setFillColor(...p.calloutBg);
  doc.setDrawColor(...p.calloutBorder);
  doc.roundedRect(x, cy, w, calloutH, 1.8, 1.8, 'FD');

  doc.setFont('courier', 'bold');
  doc.setFontSize(7.2);
  doc.setTextColor(...p.accent);
  doc.text('OPERATOR GUIDE', x + 4, cy + 5.6);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(...p.calloutText);
  const howLines = doc.splitTextToSize(howToUse, w - 8);
  doc.text(howLines.slice(0, 2), x + 4, cy + 10.6);
}

function drawPdfVisualExhibit(
  doc: jsPDF,
  slideData: ManualSlide,
  p: PdfThemePalette,
  rx: number,
  ry: number,
  rw: number,
  rh: number,
): void {
  doc.setFillColor(...p.surface);
  doc.setDrawColor(...p.border);
  doc.setLineWidth(0.32);
  doc.roundedRect(rx, ry, rw, rh, 2.2, 2.2, 'FD');

  const dataUrl = slideData.imageUrl ? imageDataUrlCache.get(slideData.imageUrl) : null;
  const hasMetrics = Boolean(slideData.keyMetrics?.length);
  const imgH = hasMetrics ? rh - 30 : rh - 16;

  if (dataUrl) {
    doc.addImage(dataUrl, 'JPEG', rx + 3.8, ry + 3.8, rw - 7.6, imgH);
  }

  if (slideData.imageCaption) {
    doc.setFont('courier', 'normal');
    doc.setFontSize(7.2);
    doc.setTextColor(...p.muted);
    const capLines = doc.splitTextToSize(slideData.imageCaption, rw - 10);
    doc.text(capLines.slice(0, 1), rx + rw / 2, ry + 8.8 + imgH, { align: 'center' });
  }

  if (hasMetrics && slideData.keyMetrics) {
    const count = slideData.keyMetrics.length;
    const mw = (rw - 10 - (count - 1) * 2.8) / count;
    const my = ry + rh - 15.5;
    slideData.keyMetrics.forEach((m, idx) => {
      const mx = rx + 5 + idx * (mw + 2.8);
      doc.setFillColor(...p.surfaceAlt);
      doc.setDrawColor(...p.border);
      doc.roundedRect(mx, my, mw, 12, 1.4, 1.4, 'FD');

      doc.setFont('courier', 'normal');
      doc.setFontSize(6.2);
      doc.setTextColor(...p.muted);
      doc.text(m.label.toUpperCase(), mx + mw / 2, my + 4.4, { align: 'center' });

      doc.setFont('courier', 'bold');
      doc.setFontSize(7.4);
      doc.setTextColor(...p.accent);
      doc.text(m.value, mx + mw / 2, my + 9.4, { align: 'center' });
    });
  }
}

function drawPdfFlowchart(
  doc: jsPDF,
  slideData: ManualSlide,
  p: PdfThemePalette,
  rx: number,
  ry: number,
  rw: number,
  rh: number,
): void {
  const fc = slideData.flowchart!;
  doc.setFillColor(...p.surface);
  doc.setDrawColor(...p.border);
  doc.setLineWidth(0.32);
  doc.roundedRect(rx, ry, rw, rh, 2.2, 2.2, 'FD');

  doc.setFont('courier', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(...p.accent);
  doc.text(fc.caption.toUpperCase(), rx + 5, ry + 7.5);

  doc.setDrawColor(...p.rule);
  doc.line(rx + 5, ry + 10.5, rx + rw - 5, ry + 10.5);

  const steps = fc.steps;
  const n = steps.length;
  const startY = ry + 14.5;
  const availH = rh - 19;
  const gap = 5.2;
  const boxH = (availH - (n - 1) * gap) / n;

  steps.forEach((st, i) => {
    const pal = p.tones[st.tone];
    const y = startY + i * (boxH + gap);

    doc.setFillColor(...pal.fill);
    doc.setDrawColor(...pal.stroke);
    doc.setLineWidth(0.38);
    doc.roundedRect(rx + 6, y, rw - 12, boxH, 1.8, 1.8, 'FD');

    doc.setFillColor(...p.surfaceAlt);
    doc.setDrawColor(...pal.stroke);
    doc.roundedRect(rx + 9.5, y + boxH / 2 - 3.6, 10, 7.2, 1.2, 1.2, 'FD');

    doc.setFont('courier', 'bold');
    doc.setFontSize(7.4);
    doc.setTextColor(...pal.stroke);
    doc.text(st.code, rx + 14.5, y + boxH / 2 + 1, { align: 'center' });

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.2);
    doc.setTextColor(...pal.title);
    doc.text(st.label, rx + 22.5, y + boxH / 2 + 1);

    doc.setFont('courier', 'normal');
    doc.setFontSize(7.8);
    doc.setTextColor(...pal.text);
    doc.text(st.detail, rx + rw - 9.5, y + boxH / 2 + 1, { align: 'right' });

    if (i < n - 1) {
      const cx = rx + rw / 2;
      doc.setDrawColor(...p.accent);
      doc.setLineWidth(0.5);
      doc.line(cx, y + boxH + 0.5, cx, y + boxH + gap - 1.2);
      doc.setFillColor(...p.accent);
      doc.triangle(
        cx - 1.4,
        y + boxH + gap - 2.3,
        cx + 1.4,
        y + boxH + gap - 2.3,
        cx,
        y + boxH + gap - 0.3,
        'F',
      );
    }
  });
}

/**
 * Generates and downloads an executive 30-page PDF User Manual (.pdf) matching the selected
 * Obsidian Executive or Boardroom Ivory presentation template.
 */
export async function exportUserManualPdf(
  theme: SlideTemplateTheme = 'obsidian',
  onProgress?: (label: string) => void,
): Promise<{ filename: string; pageCount: number }> {
  const p = PDF_THEMES[theme];
  const totalSlides = MANUAL_SLIDES.length;
  onProgress?.(`Building ${totalSlides}-page ${theme === 'ivory' ? 'Light Theme' : 'Dark Theme'} PDF...`);

  const doc = new jsPDF({
    orientation: 'landscape',
    unit: 'mm',
    format: [297, 167],
    compress: true,
  });

  doc.setProperties({
    title: `AegisPay — ${totalSlides}-Page Executive Presentation & User Manual`,
    subject: 'Complete Architecture, Setup Guide & Feature Reference',
    author: 'Ankur Upadhyay',
    creator: 'AegisPay Executive Documentation Engine',
  });

  const uniqueUrls = Array.from(
    new Set(MANUAL_SLIDES.map((s) => s.imageUrl).filter((u): u is string => Boolean(u))),
  );
  onProgress?.('Embedding high-resolution architectural visuals into PDF...');
  await Promise.all(uniqueUrls.map((u) => urlToBase64DataUrl(u)));

  MANUAL_SLIDES.forEach((slideData, idx) => {
    if (idx > 0) doc.addPage([297, 167], 'landscape');
    const layout = getSlideLayoutKind(slideData);

    doc.setFillColor(...p.bg);
    doc.rect(0, 0, 297, 167, 'F');

    if (layout === 'cover') {
      doc.setFillColor(...p.accent);
      doc.rect(0, 0, 3.2, 167, 'F');

      doc.setFillColor(...p.accentSoft);
      doc.setDrawColor(...p.accent);
      doc.setLineWidth(0.35);
      doc.roundedRect(16, 15, 12, 11, 1.8, 1.8, 'FD');
      doc.setFont('courier', 'bold');
      doc.setFontSize(11);
      doc.setTextColor(...p.accent);
      doc.text('AP', 22, 22, { align: 'center' });

      doc.setFont('courier', 'bold');
      doc.setFontSize(8.5);
      doc.text('AEGISPAY  ·  OFFICIAL USER MANUAL & ARCHITECTURE DECK', 32, 21.8);

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(26);
      doc.setTextColor(...p.title);
      doc.text(['AegisPay', 'Payment Gateway,', 'ACID Ledger &', 'Fraud Defense Suite'], 16, 42);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(10);
      doc.setTextColor(...p.body);
      const subLines = doc.splitTextToSize(slideData.subtitle, 125);
      doc.text(subLines.slice(0, 4), 16, 95);

      doc.setDrawColor(...p.gold);
      doc.setLineWidth(0.7);
      doc.line(16, 122, 138, 122);

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(12);
      doc.setTextColor(...p.gold);
      doc.text('MADE BY ANKUR UPADHYAY', 16, 131);

      doc.setFont('courier', 'normal');
      doc.setFontSize(8.2);
      doc.setTextColor(...p.muted);
      doc.text(`${totalSlides}-Page Executive Manual  ·  Demo Login: ID 001 / Password 001`, 16, 138);

      drawPdfVisualExhibit(doc, slideData, p, 150, 18, 133, 128);

      doc.setFont('courier', 'normal');
      doc.setFontSize(7.8);
      doc.setTextColor(...p.muted);
      doc.text(`Page 01 of ${totalSlides}  ·  AegisPay Executive Template`, 283, 160, { align: 'right' });
      return;
    }

    if (layout === 'closing') {
      doc.setFillColor(...p.gold);
      doc.rect(0, 0, 297, 2, 'F');

      doc.setFont('courier', 'bold');
      doc.setFontSize(8.2);
      doc.setTextColor(...p.accent);
      doc.text(`END OF ${totalSlides}-PAGE EXECUTIVE PRESENTATION  ·  PAGE ${totalSlides} / ${totalSlides}`, 16, 14);

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(28);
      doc.setTextColor(...p.title);
      doc.text('Made by Ankur Upadhyay', 16, 29);

      doc.setDrawColor(...p.gold);
      doc.setLineWidth(0.8);
      doc.line(16, 35, 82, 35);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9.5);
      doc.setTextColor(...p.body);
      const sub = doc.splitTextToSize(slideData.subtitle, 132);
      doc.text(sub.slice(0, 2), 16, 42);

      drawPdfInsights(doc, slideData.bullets, slideData.howToUse, p, 16, 56, 132, 92);
      drawPdfVisualExhibit(doc, slideData, p, 154, 20, 128, 128);

      doc.setDrawColor(...p.rule);
      doc.setLineWidth(0.25);
      doc.line(16, 155, 282, 155);
      doc.setFont('courier', 'bold');
      doc.setFontSize(8.5);
      doc.setTextColor(...p.gold);
      doc.text(`AEGISPAY PLATFORM  ·  DESIGNED & BUILT BY ANKUR UPADHYAY  ·  ${totalSlides} / ${totalSlides}`, 148.5, 161, {
        align: 'center',
      });
      return;
    }

    drawPdfChrome(doc, slideData, p);

    if (layout === 'divider') {
      const chap = getChapterNumber(slideData.section);
      doc.setFillColor(...p.accentSoft);
      doc.setDrawColor(...p.accent);
      doc.setLineWidth(0.38);
      doc.roundedRect(13, 19, 22, 19, 2, 2, 'FD');

      doc.setFont('courier', 'bold');
      doc.setFontSize(19);
      doc.setTextColor(...p.accent);
      doc.text(chap, 24, 31.2, { align: 'center' });

      doc.setFont('courier', 'bold');
      doc.setFontSize(8);
      doc.setTextColor(...p.gold);
      doc.text(`CHAPTER ${chap}  ·  ${slideData.section.toUpperCase()}`, 39, 24.5);

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(17.5);
      doc.setTextColor(...p.title);
      doc.text(slideData.title, 39, 34);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9.2);
      doc.setTextColor(...p.body);
      const subLines = doc.splitTextToSize(slideData.subtitle, 271);
      doc.text(subLines.slice(0, 2), 13, 44.5);

      drawPdfInsights(doc, slideData.bullets, slideData.howToUse, p, 13, 53, 132, 97);
      if (slideData.imageUrl) {
        drawPdfVisualExhibit(doc, slideData, p, 150, 53, 134, 97);
      } else if (slideData.flowchart) {
        drawPdfFlowchart(doc, slideData, p, 150, 53, 134, 97);
      }
      return;
    }

    // Standard Visual Showcase OR Flowchart Slide
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(17.5);
    doc.setTextColor(...p.title);
    doc.text(slideData.title, 13, 24);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.2);
    doc.setTextColor(...p.body);
    const subLines = doc.splitTextToSize(slideData.subtitle, 271);
    doc.text(subLines.slice(0, 2), 13, 31.5);

    drawPdfInsights(doc, slideData.bullets, slideData.howToUse, p, 13, 42, 132, 108);
    if (layout === 'visual' && slideData.imageUrl) {
      drawPdfVisualExhibit(doc, slideData, p, 150, 42, 134, 108);
    } else if (slideData.flowchart) {
      drawPdfFlowchart(doc, slideData, p, 150, 42, 134, 108);
    }
  });

  onProgress?.(`Saving ${totalSlides}-page PDF file...`);
  const suffix = theme === 'ivory' ? 'Light_Theme' : 'Dark_Theme';
  const filename = `AegisPay_User_Manual_${totalSlides}_Pages_${suffix}_Ankur_Upadhyay.pdf`;
  doc.save(filename);
  return { filename, pageCount: MANUAL_SLIDES.length };
}
