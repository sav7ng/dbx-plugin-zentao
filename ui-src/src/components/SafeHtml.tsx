import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Empty, Modal, message } from 'antd';
import { invokeRPC, openExternalUrl } from '../bridge/dbx';
import { useWorkbench } from '../context/WorkbenchContext';
import { resolveExternalHref, sanitizeHtml } from '../utils/sanitizeHtml';

const SAFE_DATA_URL_RE = /^data:image\/(png|jpeg|gif|webp|bmp|x-icon|vnd\.microsoft\.icon|avif);base64,[A-Za-z0-9+/=]+$/i;
const MAX_IMAGE_CACHE_ENTRIES = 80;
const imageCache = new Map<string, string>();

function setCachedImage(key: string, dataUrl: string): void {
  if (imageCache.has(key)) {
    imageCache.delete(key);
  } else if (imageCache.size >= MAX_IMAGE_CACHE_ENTRIES) {
    const oldest = imageCache.keys().next().value;
    if (oldest !== undefined) {
      imageCache.delete(oldest);
    }
  }
  imageCache.set(key, dataUrl);
}

export const SafeHtml: React.FC<{ html?: string; emptyText?: string }> = ({ html, emptyText = '-' }) => {
  const { connectionId, status, locale } = useWorkbench();
  const baseUrl = status?.baseUrl;
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [previewSrc, setPreviewSrc] = useState<string | null>(null);
  const [previewAlt, setPreviewAlt] = useState('');

  const clean = useMemo(
    () => sanitizeHtml(html || '', { baseUrl, proxyZenTaoImages: Boolean(connectionId) }),
    [html, baseUrl, connectionId],
  );

  useEffect(() => {
    const root = containerRef.current;
    if (!root || !connectionId) return;
    let cancelled = false;

    const images = Array.from(root.querySelectorAll<HTMLImageElement>('img[data-zt-img-src]'));
    for (const img of images) {
      const src = img.getAttribute('data-zt-img-src') || '';
      if (!src) continue;
      const cacheKey = `${connectionId}::${src}`;
      const cached = imageCache.get(cacheKey);
      if (cached) {
        img.src = cached;
        img.classList.remove('zt-safe-img--loading', 'zt-safe-img--error');
        img.classList.add('zt-safe-img--ready');
        continue;
      }

      void invokeRPC<{ contentType: string; dataUrl: string }>('zentao/files/image', {
        connectionId,
        src,
      })
        .then((res) => {
          if (cancelled) return;
          const dataUrl = res?.dataUrl || '';
          if (!SAFE_DATA_URL_RE.test(dataUrl)) {
            throw new Error('invalid image data url');
          }
          setCachedImage(cacheKey, dataUrl);
          img.src = dataUrl;
          img.classList.remove('zt-safe-img--loading', 'zt-safe-img--error');
          img.classList.add('zt-safe-img--ready');
        })
        .catch(() => {
          if (cancelled) return;
          const fallbackLabel = locale === 'en' ? 'Image failed to load' : '图片加载失败';
          img.removeAttribute('src');
          img.classList.remove('zt-safe-img--loading', 'zt-safe-img--ready');
          img.classList.add('zt-safe-img--error');
          img.alt = fallbackLabel;
          img.title = fallbackLabel;
          const badge = document.createElement('span');
          badge.className = 'zt-safe-img-fallback';
          badge.textContent = fallbackLabel;
          img.replaceWith(badge);
        });
    }

    return () => {
      cancelled = true;
    };
  }, [clean, connectionId, locale]);

  const handleClick = useCallback(
    (e: React.MouseEvent<HTMLDivElement>) => {
      const target = e.target as HTMLElement | null;
      const img = target?.closest('img') as HTMLImageElement | null;
      if (img) {
        e.preventDefault();
        e.stopPropagation();
        if (img.classList.contains('zt-safe-img--ready') || (img.complete && img.naturalWidth > 0 && img.src)) {
          setPreviewSrc(img.src);
          setPreviewAlt(img.alt || '');
        }
        return;
      }

      const anchor = target?.closest('a[href]') as HTMLAnchorElement | null;
      if (!anchor) return;
      e.preventDefault();
      e.stopPropagation();

      const rawHref = anchor.getAttribute('href') || '';
      const safeUrl = resolveExternalHref(rawHref, baseUrl);
      if (!safeUrl) {
        message.warning(locale === 'en' ? 'Blocked unsafe link' : '已拦截不安全的链接');
        return;
      }

      void openExternalUrl(safeUrl).then((res) => {
        if (res === 'copied') {
          message.info(locale === 'en' ? 'Link copied to clipboard' : '链接已复制到剪贴板');
        } else if (res === 'failed') {
          message.warning(locale === 'en' ? 'Unable to open link' : '无法打开该链接');
        }
      });
    },
    [baseUrl, locale],
  );

  if (!clean.trim()) {
    return <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={emptyText} />;
  }
  return (
    <>
      <div
        ref={containerRef}
        className="zt-safe-html"
        onClick={handleClick}
        dangerouslySetInnerHTML={{ __html: clean }}
      />
      <Modal
        open={Boolean(previewSrc)}
        centered
        footer={null}
        width="auto"
        style={{ maxWidth: '92vw' }}
        onCancel={() => setPreviewSrc(null)}
        title={previewAlt || (locale === 'en' ? 'Image Preview' : '图片预览')}
      >
        {previewSrc && (
          <img
            src={previewSrc}
            alt={previewAlt}
            style={{ display: 'block', maxWidth: '86vw', maxHeight: '78vh', objectFit: 'contain', margin: '0 auto', borderRadius: 6 }}
          />
        )}
      </Modal>
    </>
  );
};
