import { inferDocumentMimeType, safeFetchJson } from '../../lib/safeFetch.ts';
import {
  buildLocalDocumentAnalysis,
  extractDocumentInBrowser,
} from '../../lib/clientDocumentExtractor.ts';

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function formatRichAiText(rawText: string): string {
  const lines = rawText.split(/\r?\n/);
  const rendered = lines
    .filter((line) => !/^\s*\|?[\s:-]{3,}(\|[\s:-]+)*\|?\s*$/.test(line))
    .filter((line) => !/^\s*---+\s*$/.test(line))
    .map((line) => {
      const trimmed = line.trim();
      if (!trimmed) return '<div class="h-1.5"></div>';
      const escaped = escapeHtml(trimmed)
        .replace(/\*\*([^*]+)\*\*/g, '<strong class="text-slate-100 font-semibold">$1</strong>');
      if (/^#{1,4}\s+/.test(trimmed)) {
        const heading = escaped.replace(/^#{1,4}\s+/, '');
        return `<div class="text-cyan-200 font-semibold mt-1.5 mb-0.5">${heading}</div>`;
      }
      if (/^\|.*\|$/.test(trimmed)) {
        const cells = escaped
          .slice(1, -1)
          .split('|')
          .map((c) => c.trim())
          .filter(Boolean);
        return `<div class="text-slate-200 leading-relaxed">${cells.join(' — ')}</div>`;
      }
      return `<div class="leading-relaxed">${escaped}</div>`;
    });
  return rendered.join('');
}

function pcm16ToBase64(float32: Float32Array): string {
  const buf = new ArrayBuffer(float32.length * 2);
  const view = new DataView(buf);
  for (let i = 0; i < float32.length; i++) {
    const s = Math.max(-1, Math.min(1, float32[i]));
    view.setInt16(i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }
  const bytes = new Uint8Array(buf);
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

export class AiLabView {
  readonly root: HTMLElement;
  private translateWs: WebSocket | null = null;
  private micStream: MediaStream | null = null;
  private audioCtx: AudioContext | null = null;
  private nextPlayTime = 0;

  constructor() {
    this.root = document.createElement('div');
    this.root.className = 'h-full w-full overflow-y-auto p-4 lg:p-5 space-y-4';
    this.buildLayout();
  }

  private buildLayout(): void {
    this.root.innerHTML = `
      <div class="aegis-panel rounded-xl p-4 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 class="text-sm font-semibold tracking-wide text-slate-100">HELPFUL SAFETY LOOKUP &amp; DOCUMENT TOOLS</h2>
          <p class="text-xs text-slate-400">Card Rule Search, Shop Location Check, Document Reader, Pattern Finder &amp; Live Voice Translator</p>
        </div>
        <span class="font-mono-num text-[11px] px-2 py-0.5 rounded bg-cyan-500/15 text-cyan-300 border border-cyan-500/35">SAFE SERVER TOOLS</span>
      </div>

      <div class="grid grid-cols-1 xl:grid-cols-2 gap-4">
        <!-- 1. Regulatory Search -->
        <section class="aegis-panel rounded-xl p-4 space-y-3">
          <div class="flex items-center justify-between">
            <h3 class="text-xs font-semibold tracking-wide text-cyan-300">1. CARD SAFETY &amp; RULE LOOKUP</h3>
            <span class="font-mono-num text-[10px] text-slate-400">Live Web Search</span>
          </div>
          <div class="flex gap-2">
            <input id="ai-search-input" type="text" value="Visa card fraud dispute rules for online payments" class="flex-1 bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-slate-100" />
            <button type="button" id="btn-ai-search" class="px-3 py-1.5 rounded-lg bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-400/50 text-cyan-200 text-xs font-semibold">Search</button>
          </div>
          <div id="ai-search-output" class="bg-slate-950/80 border border-slate-800 rounded-lg p-3 text-xs text-slate-300 min-h-[120px] max-h-56 overflow-y-auto whitespace-pre-wrap">Look up official card dispute rules or bank safety guidelines.</div>
        </section>

        <!-- 2. Merchant Location Verification -->
        <section class="aegis-panel rounded-xl p-4 space-y-3">
          <div class="flex items-center justify-between">
            <h3 class="text-xs font-semibold tracking-wide text-emerald-300">2. SHOP ADDRESS &amp; MAP CHECKER</h3>
            <span class="font-mono-num text-[10px] text-slate-400">Map Verification</span>
          </div>
          <div class="grid grid-cols-1 sm:grid-cols-4 gap-2">
            <input id="ai-maps-query" type="text" value="Verify fintech commercial district near Marina Bay Financial Centre" class="sm:col-span-2 bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-slate-100" />
            <input id="ai-maps-lat" type="number" step="0.0001" value="1.2797" aria-label="Latitude" class="bg-slate-950 border border-slate-700 rounded-lg px-2 py-1.5 text-xs font-mono-num text-slate-100" />
            <input id="ai-maps-lng" type="number" step="0.0001" value="103.8545" aria-label="Longitude" class="bg-slate-950 border border-slate-700 rounded-lg px-2 py-1.5 text-xs font-mono-num text-slate-100" />
          </div>
          <button type="button" id="btn-ai-maps" class="px-3 py-1.5 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/50 text-emerald-200 text-xs font-semibold">Check Shop Location</button>
          <div id="ai-maps-output" class="bg-slate-950/80 border border-slate-800 rounded-lg p-3 text-xs text-slate-300 min-h-[110px] max-h-56 overflow-y-auto whitespace-pre-wrap">Check whether a shop address and map coordinates match.</div>
        </section>

        <!-- 3. Evidence Document Analyzer -->
        <section class="aegis-panel rounded-xl p-4 space-y-3">
          <div class="flex items-center justify-between">
            <h3 class="text-xs font-semibold tracking-wide text-violet-300">3. RECEIPT &amp; DOCUMENT READER</h3>
            <span class="font-mono-num text-[10px] text-slate-400">PDF / DOCX / XLSX / CSV / TXT</span>
          </div>
          <div class="flex flex-wrap items-center gap-2">
            <input id="ai-doc-file" type="file" accept=".pdf,.txt,.csv,.json,.docx,.xlsx,.pptx" class="text-xs text-slate-300 max-w-full file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border file:border-violet-400/40 file:bg-violet-500/20 file:text-violet-200 file:text-xs" />
            <button type="button" id="btn-ai-doc" class="px-3 py-1.5 rounded-lg bg-violet-500/20 hover:bg-violet-500/30 border border-violet-400/50 text-violet-200 text-xs font-semibold">Read Document</button>
          </div>
          <div id="ai-doc-output" class="bg-slate-950/80 border border-slate-800 rounded-lg p-3 text-xs text-slate-300 min-h-[120px] max-h-56 overflow-y-auto whitespace-pre-wrap">Upload a receipt, bank statement, or dispute PDF to pull out the key facts.</div>
        </section>

        <!-- 4. Similarity Matcher + Live Speech Translation -->
        <section class="aegis-panel rounded-xl p-4 space-y-3">
          <div class="flex items-center justify-between">
            <h3 class="text-xs font-semibold tracking-wide text-amber-300">4. SCAM PATTERN FINDER &amp; LIVE TRANSLATOR</h3>
            <span class="font-mono-num text-[10px] text-slate-400">Case Match + Voice</span>
          </div>

          <div class="flex gap-2">
            <input id="ai-embed-query" type="text" value="Four accounts cycling ₹5k through currency exchange merchant on shared device" class="flex-1 bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-slate-100" />
            <button type="button" id="btn-ai-embed" class="px-3 py-1.5 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/50 text-amber-200 text-xs font-semibold">Find Match</button>
          </div>
          <div id="ai-embed-output" class="bg-slate-950/80 border border-slate-800 rounded-lg p-2.5 text-xs text-slate-300 max-h-32 overflow-y-auto">Compare a suspicious description against known past scam cases.</div>

          <div class="border-t border-slate-800 pt-2.5 space-y-2">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <span class="text-xs font-semibold text-slate-200">Live Voice Translator</span>
              <div class="flex items-center gap-2">
                <select id="live-lang-select" aria-label="Target language" class="bg-slate-950 border border-slate-700 rounded px-2 py-1 text-xs font-mono-num text-slate-100">
                  <option value="es">Spanish (es)</option>
                  <option value="ja">Japanese (ja)</option>
                  <option value="fr">French (fr)</option>
                  <option value="de">German (de)</option>
                </select>
                <button type="button" id="btn-live-translate" class="px-3 py-1 rounded-lg bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-400/50 text-cyan-200 text-xs font-semibold">Start Mic</button>
              </div>
            </div>
            <div id="live-translate-output" class="bg-slate-950/80 border border-slate-800 rounded-lg p-2.5 text-[11px] font-mono-num text-slate-300 min-h-[54px] max-h-28 overflow-y-auto">Disconnected. Click Start Mic to translate support calls live.</div>
          </div>
        </section>
      </div>
    `;

    this.root.querySelector('#btn-ai-search')?.addEventListener('click', () => void this.runSearch());
    this.root.querySelector('#btn-ai-maps')?.addEventListener('click', () => void this.runMaps());
    this.root.querySelector('#btn-ai-doc')?.addEventListener('click', () => void this.runDocAnalysis());
    this.root.querySelector('#btn-ai-embed')?.addEventListener('click', () => void this.runEmbedMatch());
    this.root.querySelector('#btn-live-translate')?.addEventListener('click', () => void this.toggleLiveTranslate());
  }

  private async runSearch(): Promise<void> {
    const input = this.root.querySelector('#ai-search-input') as HTMLInputElement;
    const outEl = this.root.querySelector('#ai-search-output')!;
    outEl.textContent = 'Checking card safety rules...';
    try {
      const { ok, data } = await safeFetchJson<{
        text?: string;
        sources?: Array<{ uri: string; title: string }>;
      }>('/api/ai/search', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query: input.value.trim() }),
      });
      if (!ok) {
        outEl.innerHTML = `<span class="text-rose-400">${escapeHtml(data.error || 'Search error')}</span>`;
        return;
      }
      const links = (data.sources ?? [])
        .map(
          (s: { uri: string; title: string }) =>
            `<a href="${escapeHtml(s.uri)}" target="_blank" rel="noopener noreferrer" class="inline-block mr-2 mt-1 text-cyan-300 underline">${escapeHtml(s.title)}</a>`,
        )
        .join('');
      outEl.innerHTML = `<div>${formatRichAiText(data.text || '')}</div>${links ? `<div class="mt-2 pt-2 border-t border-slate-800">${links}</div>` : ''}`;
    } catch (err) {
      outEl.innerHTML = `<span class="text-rose-400">${escapeHtml(err instanceof Error ? err.message : String(err))}</span>`;
    }
  }

  private async runMaps(): Promise<void> {
    const query = (this.root.querySelector('#ai-maps-query') as HTMLInputElement).value.trim();
    const lat = Number((this.root.querySelector('#ai-maps-lat') as HTMLInputElement).value);
    const lng = Number((this.root.querySelector('#ai-maps-lng') as HTMLInputElement).value);
    const outEl = this.root.querySelector('#ai-maps-output')!;
    outEl.textContent = 'Checking shop address and coordinates...';
    try {
      const { ok, data } = await safeFetchJson<{
        text?: string;
        places?: Array<{ uri: string; title: string }>;
      }>('/api/ai/maps', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query, lat, lng }),
      });
      if (!ok) {
        outEl.innerHTML = `<span class="text-rose-400">${escapeHtml(data.error || 'Maps check failed')}</span>`;
        return;
      }
      const places = (data.places ?? [])
        .map((p: { uri: string; title: string }) =>
          p.uri
            ? `<a href="${escapeHtml(p.uri)}" target="_blank" rel="noopener noreferrer" class="inline-block mr-2 mt-1 text-emerald-300 underline">${escapeHtml(p.title)}</a>`
            : `<span class="inline-block mr-2 mt-1 text-emerald-300">${escapeHtml(p.title)}</span>`,
        )
        .join('');
      outEl.innerHTML = `<div>${formatRichAiText(data.text || '')}</div>${places ? `<div class="mt-2 pt-2 border-t border-slate-800">${places}</div>` : ''}`;
    } catch (err) {
      outEl.innerHTML = `<span class="text-rose-400">${escapeHtml(err instanceof Error ? err.message : String(err))}</span>`;
    }
  }

  private async runDocAnalysis(): Promise<void> {
    const fileInput = this.root.querySelector('#ai-doc-file') as HTMLInputElement;
    const outEl = this.root.querySelector('#ai-doc-output')!;
    const file = fileInput.files?.[0];
    if (!file) {
      outEl.innerHTML = `<span class="text-amber-300">Select a file first (.pdf, .txt, .csv, .docx, .xlsx, .pptx).</span>`;
      return;
    }
    if (file.size > 50 * 1024 * 1024) {
      outEl.innerHTML = `<span class="text-rose-400">File is larger than 50 MB. Please choose a smaller document.</span>`;
      return;
    }
    outEl.textContent = `Reading ${file.name}...`;
    const mimeType = inferDocumentMimeType(file);
    try {
      // 1. Extract readable text & metadata directly in the browser (handles FlateDecode PDFs & Office XML)
      const extracted = await extractDocumentInBrowser(file, mimeType, 12000);

      // 2. Include raw base64 ONLY for compact visual receipts/images/small PDFs (<= 1.2 MB)
      //    Large PDFs (like 60-page manuals) send only the compact <25 KB extracted text payload
      //    so they never trip reverse-proxy payload caps or timeout HTML pages.
      let base64Data: string | undefined;
      const shouldAttachRawBinary =
        file.size <= 1_200_000 &&
        (mimeType.startsWith('image/') ||
          (mimeType === 'application/pdf' && extracted.extractedText.length < 400));

      if (shouldAttachRawBinary) {
        base64Data = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => {
            const raw = String(reader.result ?? '');
            resolve(raw.includes(',') ? raw.split(',')[1] : raw);
          };
          reader.onerror = () => reject(reader.error ?? new Error('Unable to read selected file.'));
          reader.readAsDataURL(file);
        });
      }

      const { ok, data } = await safeFetchJson<{ analysis?: string }>('/api/ai/analyze-doc', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fileName: file.name,
          mimeType,
          fileSizeBytes: extracted.fileSizeBytes,
          pageCount: extracted.pageCount,
          extractedText: extracted.extractedText || `Uploaded document: ${file.name}`,
          ...(base64Data ? { base64Data } : {}),
        }),
      });

      if (ok && data.analysis && data.analysis.trim().length > 0) {
        outEl.innerHTML = formatRichAiText(data.analysis);
        return;
      }

      // 3. Seamless local fallback if static/proxy environment returns HTML or server is unreachable
      outEl.innerHTML = formatRichAiText(buildLocalDocumentAnalysis(extracted));
    } catch {
      try {
        const extracted = await extractDocumentInBrowser(file, mimeType, 12000);
        outEl.innerHTML = formatRichAiText(buildLocalDocumentAnalysis(extracted));
      } catch (err) {
        outEl.innerHTML = `<span class="text-rose-400">${escapeHtml(err instanceof Error ? err.message : String(err))}</span>`;
      }
    }
  }

  private async runEmbedMatch(): Promise<void> {
    const query = (this.root.querySelector('#ai-embed-query') as HTMLInputElement).value.trim();
    const outEl = this.root.querySelector('#ai-embed-output')!;
    outEl.textContent = 'Comparing against known scam cases...';
    try {
      const { ok, data } = await safeFetchJson<{
        matches?: Array<{ id: string; title: string; similarity: number; recommendedGate: string }>;
      }>('/api/ai/embed-match', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query }),
      });
      if (!ok) {
        outEl.innerHTML = `<span class="text-rose-400">${escapeHtml(data.error || 'Pattern check failed')}</span>`;
        return;
      }
      outEl.innerHTML = (data.matches ?? [])
        .map(
          (m: { id: string; title: string; similarity: number; recommendedGate: string }) => `
          <div class="flex items-center justify-between py-1 border-b border-slate-800/70 last:border-0">
            <span class="text-slate-200 truncate mr-2">${escapeHtml(m.id)}: ${escapeHtml(m.title)}</span>
            <span class="font-mono-num text-amber-300 shrink-0">${(m.similarity * 100).toFixed(1)}%</span>
          </div>
        `,
        )
        .join('');
    } catch (err) {
      outEl.innerHTML = `<span class="text-rose-400">${escapeHtml(err instanceof Error ? err.message : String(err))}</span>`;
    }
  }

  private async toggleLiveTranslate(): Promise<void> {
    const btn = this.root.querySelector('#btn-live-translate') as HTMLButtonElement;
    const outEl = this.root.querySelector('#live-translate-output')!;

    if (this.translateWs) {
      this.stopLiveTranslate();
      btn.textContent = 'Start Mic';
      return;
    }

    const lang = (this.root.querySelector('#live-lang-select') as HTMLSelectElement).value;
    const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
    outEl.textContent = 'Connecting live translation stream...';
    btn.textContent = 'Stop Mic';

    try {
      const ws = new WebSocket(`${proto}//${location.host}/ws/live-translate?lang=${encodeURIComponent(lang)}`);
      this.translateWs = ws;

      ws.onmessage = (ev) => {
        const msg = JSON.parse(ev.data) as {
          inputTranscript?: string;
          outputTranscript?: string;
          audio?: string;
          error?: string;
        };
        if (msg.error) {
          outEl.innerHTML = `<span class="text-rose-400">${escapeHtml(msg.error)}</span>`;
          this.stopLiveTranslate();
          btn.textContent = 'Start Mic';
          return;
        }
        if (msg.inputTranscript) {
          outEl.textContent = `You: ${msg.inputTranscript}`;
        }
        if (msg.outputTranscript) {
          outEl.textContent = `Translated (${lang}): ${msg.outputTranscript}`;
        }
        if (msg.audio) {
          this.playPcm24k(msg.audio);
        }
      };

      ws.onclose = () => {
        this.stopLiveTranslate();
        btn.textContent = 'Start Mic';
      };

      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      this.micStream = stream;
      const ctx = new AudioContext({ sampleRate: 16000 });
      this.audioCtx = ctx;
      const src = ctx.createMediaStreamSource(stream);
      const proc = ctx.createScriptProcessor(4096, 1, 1);
      src.connect(proc);
      proc.connect(ctx.destination);
      proc.onaudioprocess = (e) => {
        if (ws.readyState === WebSocket.OPEN) {
          const pcm = pcm16ToBase64(e.inputBuffer.getChannelData(0));
          ws.send(JSON.stringify({ audio: pcm }));
        }
      };
      outEl.textContent = `Streaming 16kHz audio (${lang})... Speak into microphone.`;
    } catch (err) {
      outEl.innerHTML = `<span class="text-rose-400">${escapeHtml(err instanceof Error ? err.message : 'Microphone unavailable')}</span>`;
      this.stopLiveTranslate();
      btn.textContent = 'Start Mic';
    }
  }

  private playPcm24k(base64Pcm: string): void {
    if (!this.audioCtx) this.audioCtx = new AudioContext({ sampleRate: 24000 });
    const binary = atob(base64Pcm);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    const int16 = new Int16Array(bytes.buffer);
    const float32 = new Float32Array(int16.length);
    for (let i = 0; i < int16.length; i++) float32[i] = int16[i] / 32768;

    const audioBuf = this.audioCtx.createBuffer(1, float32.length, 24000);
    audioBuf.getChannelData(0).set(float32);
    const src = this.audioCtx.createBufferSource();
    src.buffer = audioBuf;
    src.connect(this.audioCtx.destination);
    const now = this.audioCtx.currentTime;
    if (this.nextPlayTime < now) this.nextPlayTime = now;
    src.start(this.nextPlayTime);
    this.nextPlayTime += audioBuf.duration;
  }

  private stopLiveTranslate(): void {
    this.translateWs?.close();
    this.translateWs = null;
    this.micStream?.getTracks().forEach((t) => t.stop());
    this.micStream = null;
  }

  dispose(): void {
    this.stopLiveTranslate();
    void this.audioCtx?.close();
  }
}
