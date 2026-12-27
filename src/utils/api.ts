export async function parseApiJson<T = Record<string, unknown>>(
  response: Response,
  fallbackError = 'Server request failed. Please try again.'
): Promise<T> {
  const rawText = await response.text();
  const trimmed = rawText.trim();
  const contentType = response.headers.get('content-type') || '';

  const looksLikeHtml =
    contentType.includes('text/html') ||
    trimmed.startsWith('<!') ||
    /^<html[\s>]/i.test(trimmed);

  if (trimmed && !looksLikeHtml) {
    try {
      return JSON.parse(trimmed) as T;
    } catch {
      // Fall through to clean HTTP status message below
    }
  }

  if (response.status === 413) {
    throw new Error(
      'File ya payload size server limit se bada hai (~30 MB max). Kripya chhota video ya trimmed clip upload karein.'
    );
  }
  if (response.status === 429) {
    throw new Error(
      'API rate limit reach ho gayi hai. 30–60 seconds baad dobara try karein.'
    );
  }
  if (response.status === 502 || response.status === 503 || response.status === 504) {
    throw new Error(
      `Server temporary busy ya timeout (${response.status}). Kripya kuch seconds baad retry karein ya chhota clip use karein.`
    );
  }
  if (response.status === 404) {
    throw new Error(
      'API endpoint nahi mila (404). Page ko refresh karke dobara try karein.'
    );
  }
  if (looksLikeHtml) {
    throw new Error(
      `Server ne JSON ke bajaye HTML error page bheja (HTTP ${response.status}). File size (max ~30 MB) check karein ya thodi der baad retry karein.`
    );
  }

  throw new Error(fallbackError || `Request failed with status ${response.status}.`);
}
