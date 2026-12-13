import { NextRequest, NextResponse } from 'next/server';
import { getCachedImageBuffer, cacheImage } from '@/server/services/image-cache';
import { agentFetch, isMaimaidxJpHost } from '@/lib/http-agent';
import { logger } from '@/lib/logger';
import { withRequestLogContext } from '@/lib/request-logger';
import { isProxiedImageUrl } from '@/lib/images';

const ALLOWED_IMAGE_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
  'image/avif',
]);

function normalizeAllowedImageType(raw: string | null): string | null {
  const mime = (raw ?? '').split(';')[0]?.trim().toLowerCase();
  return mime && ALLOWED_IMAGE_TYPES.has(mime) ? mime : null;
}

const imageSuccessHeaders = (contentType: string) => ({
  'Content-Type': contentType,
  'X-Content-Type-Options': 'nosniff',
  'Content-Security-Policy': 'sandbox',
  'Cache-Control': 'public, max-age=31536000, immutable',
  'CDN-Cache-Control': 'public, max-age=31536000',
  'Vercel-CDN-Cache-Control': 'public, max-age=31536000',
});

export const GET = withRequestLogContext("image-proxy", async (request: NextRequest, { requestId }) => {
  const { searchParams } = new URL(request.url);
  const imageUrl = searchParams.get('url');

  if (!imageUrl) {
    return new NextResponse('Missing url parameter', { status: 400 });
  }

  if (!isProxiedImageUrl(imageUrl)) {
    return new NextResponse('Unauthorized domain', { status: 403 });
  }

  try {
    // First, try to get cached image buffer
    const cachedResult = await getCachedImageBuffer(imageUrl);
    if (cachedResult) {
      return new NextResponse(new Uint8Array(cachedResult.buffer), {
        headers: imageSuccessHeaders(cachedResult.contentType),
      });
    }

    // If not cached, cache it first (this will save to filesystem)
    await cacheImage(imageUrl);

    // Try to get the cached buffer again
    const newCachedResult = await getCachedImageBuffer(imageUrl);
    if (newCachedResult) {
      return new NextResponse(new Uint8Array(newCachedResult.buffer), {
        headers: imageSuccessHeaders(newCachedResult.contentType),
      });
    }

    // Fallback: fetch directly if caching failed
    const requestInit: RequestInit = {
      redirect: 'error',
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/91.0.4472.124 Safari/537.36',
      },
    };
    const response = isMaimaidxJpHost(imageUrl)
      ? await agentFetch(imageUrl, requestInit)
      : await fetch(imageUrl, requestInit);

    if (!response.ok) {
      return new NextResponse(`Failed to fetch image: ${response.status}`, { status: response.status });
    }

    const contentType = normalizeAllowedImageType(response.headers.get('content-type'));
    if (!contentType) {
      return new NextResponse('Unsupported media type', { status: 415 });
    }

    const imageBuffer = await response.arrayBuffer();

    return new NextResponse(imageBuffer, {
      headers: imageSuccessHeaders(contentType),
    });

  } catch (error) {
    logger.error({ err: error, url: imageUrl }, "Error proxying image");
    return new NextResponse(`Internal server error (${requestId})`, { status: 500 });
  }
});
