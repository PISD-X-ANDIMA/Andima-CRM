/**
 * Parses `a2_record_conversations.attachment_url` (plain URL or JSON string array)
 * into a normalized list of non-empty URLs.
 */
export function parseAttachmentUrls(raw: unknown): string[] {
  if (Array.isArray(raw)) {
    return raw.map((u) => String(u || '').trim()).filter(Boolean);
  }
  if (typeof raw !== 'string') return [];

  const trimmed = raw.trim();
  if (!trimmed) return [];

  if (trimmed.startsWith('[')) {
    try {
      const parsed = JSON.parse(trimmed);
      if (Array.isArray(parsed)) {
        return parsed.map((u) => String(u || '').trim()).filter(Boolean);
      }
    } catch {
      // Treat malformed JSON bracket strings as a plain single URL fallback.
    }
  }

  return [trimmed];
}

/**
 * Serializes 0, 1, or multiple attachment URLs into the `attachment_url` TEXT column
 * while preserving plain-URL backward compatibility for single-file rows.
 */
export function serializeAttachmentUrls(urls: string[]): string | null {
  const cleaned = Array.from(new Set(urls.map((u) => String(u || '').trim()).filter(Boolean)));
  if (cleaned.length === 0) return null;
  if (cleaned.length === 1) return cleaned[0];
  return JSON.stringify(cleaned);
}

/**
 * Extracts a clean display filename from a Supabase Storage / external URL,
 * stripping legacy `<timestamp>_` prefixes and decoding URI encoding.
 */
export function fileNameFromUrl(url: string, fallback: string): string {
  const raw = url.split('/').pop()?.split('?')[0] || fallback;
  try {
    return decodeURIComponent(raw).replace(/^\d{10,}_/, '');
  } catch {
    return raw.replace(/^\d{10,}_/, '');
  }
}

/**
 * Extracts a lowercase file extension (e.g. `docx`, `xlsx`, `png`, `pdf`) from a filename or URL.
 */
export function fileTypeFromName(fileName: string, fallback = 'file'): string {
  const clean = (fileName || '').split('?')[0].split('#')[0].trim();
  const lastSegment = clean.split('/').pop() || clean;
  const dotIdx = lastSegment.lastIndexOf('.');
  if (dotIdx > 0 && dotIdx < lastSegment.length - 1) {
    const ext = lastSegment.slice(dotIdx + 1).trim().toLowerCase();
    if (/^[a-z0-9]{1,10}$/.test(ext)) {
      return ext;
    }
  }
  return fallback;
}

function triggerBrowserDownload(href: string, fileName: string) {
  const anchor = document.createElement('a');
  anchor.href = href;
  anchor.download = fileName;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
}

/**
 * Downloads a conversation attachment via blob/data URL or the proxy download endpoint.
 * Returns `true` when the download succeeds cleanly so callers can display a success toast.
 */
export async function downloadRecordAttachment(fileUrl: string, fileName: string): Promise<boolean> {
  const downloadEndpoint = `/api/record-conversation/download?url=${encodeURIComponent(fileUrl)}&filename=${encodeURIComponent(fileName)}`;
  try {
    if (fileUrl.startsWith('blob:') || fileUrl.startsWith('data:')) {
      triggerBrowserDownload(fileUrl, fileName);
      return true;
    }

    const res = await fetch(downloadEndpoint);
    if (res.ok) {
      const blob = await res.blob();
      const blobUrl = window.URL.createObjectURL(blob);
      triggerBrowserDownload(blobUrl, fileName);
      setTimeout(() => window.URL.revokeObjectURL(blobUrl), 1500);
      return true;
    }

    triggerBrowserDownload(downloadEndpoint, fileName);
    return false;
  } catch (err) {
    console.error('Download attachment failed:', err);
    triggerBrowserDownload(downloadEndpoint, fileName);
    return false;
  }
}
