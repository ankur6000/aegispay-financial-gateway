export async function safeFetchJson<T = Record<string, unknown>>(
  input: RequestInfo | URL,
  init?: RequestInit,
): Promise<{
  ok: boolean;
  status: number;
  headers: Headers;
  isHtmlResponse: boolean;
  data: T & { error?: string };
}> {
  const mergedHeaders = new Headers(init?.headers ?? {});
  if (!mergedHeaders.has('Accept')) {
    mergedHeaders.set('Accept', 'application/json');
  }
  const requestInit: RequestInit = {
    credentials: 'same-origin',
    ...init,
    headers: mergedHeaders,
  };

  const runOnce = async () => {
    const res = await fetch(input, requestInit);
    const rawText = await res.text();
    return { res, trimmed: rawText.trim() };
  };

  let { res, trimmed } = await runOnce();

  // Retry once cleanly if a preview/auth proxy returned a transient HTML wake-up response
  if (trimmed.startsWith('<')) {
    await new Promise((r) => setTimeout(r, 450));
    ({ res, trimmed } = await runOnce());
  }

  if (!trimmed) {
    return {
      ok: res.ok,
      status: res.status,
      headers: res.headers,
      isHtmlResponse: false,
      data: { error: res.ok ? undefined : `Server returned HTTP ${res.status} with empty body.` } as T & {
        error?: string;
      },
    };
  }

  try {
    const parsed = JSON.parse(trimmed) as T & { error?: string };
    return { ok: res.ok, status: res.status, headers: res.headers, isHtmlResponse: false, data: parsed };
  } catch {
    const looksLikeHtml = trimmed.startsWith('<');
    return {
      ok: false,
      status: res.status,
      headers: res.headers,
      isHtmlResponse: looksLikeHtml,
      data: {
        error: looksLikeHtml
          ? `Server returned an unexpected HTML response (HTTP ${res.status}). Please retry or check server logs.`
          : trimmed.slice(0, 220),
      } as T & { error?: string },
    };
  }
}

export function inferDocumentMimeType(file: File): string {
  if (file.type && file.type !== 'application/octet-stream') {
    return file.type;
  }
  const lower = file.name.toLowerCase();
  if (lower.endsWith('.pdf')) return 'application/pdf';
  if (lower.endsWith('.csv')) return 'text/csv';
  if (lower.endsWith('.txt') || lower.endsWith('.log') || lower.endsWith('.md')) return 'text/plain';
  if (lower.endsWith('.json')) return 'application/json';
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg';
  if (lower.endsWith('.webp')) return 'image/webp';
  if (lower.endsWith('.docx'))
    return 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
  if (lower.endsWith('.xlsx'))
    return 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
  if (lower.endsWith('.pptx'))
    return 'application/vnd.openxmlformats-officedocument.presentationml.presentation';
  return 'application/octet-stream';
}
