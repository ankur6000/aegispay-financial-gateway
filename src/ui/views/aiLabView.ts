function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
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
          <h2 class="text-sm font-semibold tracking-wide text-slate-100">COMPLIANCE RESEARCH, LOCATION CHECK &amp; DOCUMENT TOOLS</h2>
          <p class="text-xs text-slate-400">Regulatory Search, Merchant Location Check, Dispute Document Parser, Pattern Matching &amp; Live Speech Translation</p>
        </div>
        <span class="font-mono-num text-[11px] px-2 py-0.5 rounded bg-cyan-500/15 text-cyan-300 border border-cyan-500/35">SECURE SERVER PROXY</span>
      </div>

      <div class="grid grid-cols-1 xl:grid-cols-2 gap-4">
        <!-- 1. Regulatory Search -->
        <section class="aegis-panel rounded-xl p-4 space-y-3">
          <div class="flex items-center justify-between">
            <h3 class="text-xs font-semibold tracking-wide text-cyan-300">1. REGULATORY &amp; CARD NETWORK LOOKUP</h3>
            <span class="font-mono-num text-[10px] text-slate-400">Live Web Search</span>
          </div>
          <div class="flex gap-2">
            <input id="ai-search-input" type="text" value="Visa reason code 10.4 card-absent fraud evidence requirements PCI-DSS 4.0" class="flex-1 bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-slate-100" />
            <button type="button" id="btn-ai-search" class="px-3 py-1.5 rounded-lg bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-400/50 text-cyan-200 text-xs font-semibold">Search</button>
          </div>
          <div id="ai-search-output" class="bg-slate-950/80 border border-slate-800 rounded-lg p-3 text-xs text-slate-300 min-h-[120px] max-h-56 overflow-y-auto whitespace-pre-wrap">Run a live card-network rule or compliance lookup.</div>
        </section>

        <!-- 2. Merchant Location Verification -->
        <section class="aegis-panel rounded-xl p-4 space-y-3">
          <div class="flex items-center justify-between">
            <h3 class="text-xs font-semibold tracking-wide text-emerald-300">2. MERCHANT ADDRESS &amp; GEO-VERIFIER</h3>
            <span class="font-mono-num text-[10px] text-slate-400">Maps Verification</span>
          </div>
          <div class="grid grid-cols-1 sm:grid-cols-4 gap-2">
            <input id="ai-maps-query" type="text" value="Verify fintech commercial district near Marina Bay Financial Centre" class="sm:col-span-2 bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-slate-100" />
            <input id="ai-maps-lat" type="number" step="0.0001" value="1.2797" aria-label="Latitude" class="bg-slate-950 border border-slate-700 rounded-lg px-2 py-1.5 text-xs font-mono-num text-slate-100" />
            <input id="ai-maps-lng" type="number" step="0.0001" value="103.8545" aria-label="Longitude" class="bg-slate-950 border border-slate-700 rounded-lg px-2 py-1.5 text-xs font-mono-num text-slate-100" />
          </div>
          <button type="button" id="btn-ai-maps" class="px-3 py-1.5 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/50 text-emerald-200 text-xs font-semibold">Verify Terminal Location</button>
          <div id="ai-maps-output" class="bg-slate-950/80 border border-slate-800 rounded-lg p-3 text-xs text-slate-300 min-h-[110px] max-h-56 overflow-y-auto whitespace-pre-wrap">Verify merchant addresses and terminal GPS coordinates.</div>
        </section>

        <!-- 3. Evidence Document Analyzer -->
        <section class="aegis-panel rounded-xl p-4 space-y-3">
          <div class="flex items-center justify-between">
            <h3 class="text-xs font-semibold tracking-wide text-violet-300">3. DISPUTE DOCUMENT PARSER</h3>
            <span class="font-mono-num text-[10px] text-slate-400">PDF / DOCX / XLSX / CSV / TXT</span>
          </div>
          <div class="flex flex-wrap items-center gap-2">
            <input id="ai-doc-file" type="file" accept=".pdf,.txt,.csv,.json,.docx,.xlsx,.pptx" class="text-xs text-slate-300 max-w-full file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border file:border-violet-400/40 file:bg-violet-500/20 file:text-violet-200 file:text-xs" />
            <button type="button" id="btn-ai-doc" class="px-3 py-1.5 rounded-lg bg-violet-500/20 hover:bg-violet-500/30 border border-violet-400/50 text-violet-200 text-xs font-semibold">Parse Document</button>
          </div>
          <div id="ai-doc-output" class="bg-slate-950/80 border border-slate-800 rounded-lg p-3 text-xs text-slate-300 min-h-[120px] max-h-56 overflow-y-auto whitespace-pre-wrap">Upload a chargeback invoice, dispute statement, or PDF log to extract key facts.</div>
        </section>

        <!-- 4. Similarity Matcher + Live Speech Translation -->
        <section class="aegis-panel rounded-xl p-4 space-y-3">
          <div class="flex items-center justify-between">
            <h3 class="text-xs font-semibold tracking-wide text-amber-300">4. PATTERN MATCHER &amp; LIVE TRANSLATOR</h3>
            <span class="font-mono-num text-[10px] text-slate-400">Vector Match + Voice</span>
          </div>

          <div class="flex gap-2">
            <input id="ai-embed-query" type="text" value="Four accounts cycling $5k through currency exchange merchant on shared device" class="flex-1 bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-slate-100" />
            <button type="button" id="btn-ai-embed" class="px-3 py-1.5 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/50 text-amber-200 text-xs font-semibold">Match</button>
          </div>
          <div id="ai-embed-output" class="bg-slate-950/80 border border-slate-800 rounded-lg p-2.5 text-xs text-slate-300 max-h-32 overflow-y-auto">Rank similarity against known fraud ring patterns in the case library.</div>

          <div class="border-t border-slate-800 pt-2.5 space-y-2">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <span class="text-xs font-semibold text-slate-200">Live Analyst Speech Translator</span>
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
            <div id="live-translate-output" class="bg-slate-950/80 border border-slate-800 rounded-lg p-2.5 text-[11px] font-mono-num text-slate-300 min-h-[54px] max-h-28 overflow-y-auto">Disconnected. Click Start Mic to translate cross-border analyst calls in real time.</div>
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
    outEl.textContent = 'Querying Google Search grounding...';
    try {
      const res = await fetch('/api/ai/search', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query: input.value.trim() }),
      });
      const data = await res.json();
      if (!res.ok) {
        outEl.innerHTML = `<span class="text-rose-400">${escapeHtml(data.error || 'Search error')}</span>`;
        return;
      }
      const links = (data.sources ?? [])
        .map(
          (s: { uri: string; title: string }) =>
            `<a href="${escapeHtml(s.uri)}" target="_blank" rel="noopener noreferrer" class="inline-block mr-2 mt-1 text-cyan-300 underline">${escapeHtml(s.title)}</a>`,
        )
        .join('');
      outEl.innerHTML = `<div>${escapeHtml(data.text || '')}</div>${links ? `<div class="mt-2 pt-2 border-t border-slate-800">${links}</div>` : ''}`;
    } catch (err) {
      outEl.innerHTML = `<span class="text-rose-400">${escapeHtml(err instanceof Error ? err.message : String(err))}</span>`;
    }
  }

  private async runMaps(): Promise<void> {
    const query = (this.root.querySelector('#ai-maps-query') as HTMLInputElement).value.trim();
    const lat = Number((this.root.querySelector('#ai-maps-lat') as HTMLInputElement).value);
    const lng = Number((this.root.querySelector('#ai-maps-lng') as HTMLInputElement).value);
    const outEl = this.root.querySelector('#ai-maps-output')!;
    outEl.textContent = 'Verifying coordinates via Google Maps grounding...';
    try {
      const res = await fetch('/api/ai/maps', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query, lat, lng }),
      });
      const data = await res.json();
      if (!res.ok) {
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
      outEl.innerHTML = `<div>${escapeHtml(data.text || '')}</div>${places ? `<div class="mt-2 pt-2 border-t border-slate-800">${places}</div>` : ''}`;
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
    outEl.textContent = `Analyzing ${file.name}...`;
    try {
      const base64Data = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => {
          const raw = String(reader.result ?? '');
          resolve(raw.includes(',') ? raw.split(',')[1] : raw);
        };
        reader.onerror = () => reject(reader.error);
        reader.readAsDataURL(file);
      });

      const res = await fetch('/api/ai/analyze-doc', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          base64Data,
          mimeType: file.type || 'application/octet-stream',
          fileName: file.name,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        outEl.innerHTML = `<span class="text-rose-400">${escapeHtml(data.error || 'Document analysis failed')}</span>`;
        return;
      }
      outEl.textContent = data.analysis || 'No findings returned.';
    } catch (err) {
      outEl.innerHTML = `<span class="text-rose-400">${escapeHtml(err instanceof Error ? err.message : String(err))}</span>`;
    }
  }

  private async runEmbedMatch(): Promise<void> {
    const query = (this.root.querySelector('#ai-embed-query') as HTMLInputElement).value.trim();
    const outEl = this.root.querySelector('#ai-embed-output')!;
    outEl.textContent = 'Computing embeddings...';
    try {
      const res = await fetch('/api/ai/embed-match', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query }),
      });
      const data = await res.json();
      if (!res.ok) {
        outEl.innerHTML = `<span class="text-rose-400">${escapeHtml(data.error || 'Embedding match failed')}</span>`;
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
