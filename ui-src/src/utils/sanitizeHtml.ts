import DOMPurify from 'dompurify';

const CONTROL_CHARS_RE = /[\u0000-\u001f\u007f-\u009f]/g;
const SCHEME_PREFIX_RE = /^[a-z][a-z0-9+.-]*:/i;

const ALLOWED_TAGS = [
  'p', 'br', 'div', 'span', 'b', 'strong', 'i', 'em', 'u', 's', 'del',
  'ul', 'ol', 'li', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'blockquote',
  'pre', 'code', 'table', 'thead', 'tbody', 'tr', 'th', 'td', 'a', 'img', 'hr',
];

const ALLOWED_ATTR = new Set([
  'href', 'title', 'alt', 'src', 'width', 'height', 'colspan', 'rowspan',
]);

const FORBID_TAGS = [
  'script', 'style', 'iframe', 'object', 'embed', 'form', 'svg', 'math', 'base', 'meta', 'link',
];

const FORBID_ATTR = [
  'style', 'srcset', 'ping', 'xlink:href', 'formaction', 'poster', 'background', 'action',
];

export function stripControlChars(raw: string): string {
  return raw.replace(CONTROL_CHARS_RE, '');
}

function parseHttpBase(baseUrl?: string): URL | null {
  if (!baseUrl) return null;
  try {
    const cleaned = stripControlChars(baseUrl).trim();
    if (!cleaned) return null;
    const parsed = new URL(cleaned);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed;
    }
    return null;
  } catch {
    return null;
  }
}

export function sanitizeUrl(
  raw: string,
  options: { allowRelative?: boolean; baseUrl?: string } = {},
): string | null {
  if (!raw) return null;
  const cleaned = stripControlChars(raw).trim();
  if (!cleaned) return null;

  // Reject protocol-relative URLs (//evil.example/path).
  if (cleaned.startsWith('//')) {
    return null;
  }

  const isAbsoluteWithScheme = SCHEME_PREFIX_RE.test(cleaned);
  if (isAbsoluteWithScheme) {
    try {
      const parsed = new URL(cleaned);
      if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
        return cleaned;
      }
      return null;
    } catch {
      return null;
    }
  }

  // Reject anything that contains a colon before the first '/', '?', or '#'.
  const firstDelim = cleaned.search(/[/?#]/);
  const head = firstDelim >= 0 ? cleaned.slice(0, firstDelim) : cleaned;
  if (head.includes(':')) {
    return null;
  }

  if (!options.allowRelative) {
    const base = parseHttpBase(options.baseUrl);
    if (!base) return null;
    try {
      const parsed = new URL(cleaned, base);
      if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
        return parsed.href;
      }
      return null;
    } catch {
      return null;
    }
  }

  try {
    const base = parseHttpBase(options.baseUrl) || new URL('https://zentao.invalid/');
    const parsed = new URL(cleaned, base);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return cleaned;
    }
    return null;
  } catch {
    return null;
  }
}

export function resolveExternalHref(raw: string, baseUrl?: string): string | null {
  if (!raw) return null;
  const cleaned = stripControlChars(raw).trim();
  if (!cleaned || cleaned.startsWith('//')) {
    return null;
  }

  const isAbsoluteWithScheme = SCHEME_PREFIX_RE.test(cleaned);
  if (isAbsoluteWithScheme) {
    try {
      const parsed = new URL(cleaned);
      if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
        return parsed.href;
      }
      return null;
    } catch {
      return null;
    }
  }

  const firstDelim = cleaned.search(/[/?#]/);
  const head = firstDelim >= 0 ? cleaned.slice(0, firstDelim) : cleaned;
  if (head.includes(':')) {
    return null;
  }

  const base = parseHttpBase(baseUrl);
  if (!base) return null;
  try {
    const resolved = new URL(cleaned, base);
    if (resolved.protocol === 'http:' || resolved.protocol === 'https:') {
      return resolved.href;
    }
    return null;
  } catch {
    return null;
  }
}

const ZENTAO_IMG_PLACEHOLDER_RE = /^\{(\d+)\.(png|jpe?g|gif|webp|bmp|ico|avif)\}$/i;

export function normalizeZenTaoImageSrc(raw: string): string {
  const cleaned = stripControlChars(raw).trim();
  const match = ZENTAO_IMG_PLACEHOLDER_RE.exec(cleaned);
  if (match) {
    return `index.php?m=file&f=read&t=${match[2].toLowerCase()}&fileID=${match[1]}`;
  }
  return cleaned;
}

export function shouldProxyZenTaoImage(safeSrc: string, baseUrl?: string): boolean {
  const cleaned = stripControlChars(safeSrc).trim();
  if (!cleaned || cleaned.startsWith('//')) return false;
  if (!SCHEME_PREFIX_RE.test(cleaned)) {
    const firstDelim = cleaned.search(/[/?#]/);
    const head = firstDelim >= 0 ? cleaned.slice(0, firstDelim) : cleaned;
    return !head.includes(':');
  }
  const base = parseHttpBase(baseUrl);
  if (!base) return false;
  try {
    const parsed = new URL(cleaned);
    return parsed.origin === base.origin;
  } catch {
    return false;
  }
}

export function sanitizeHtml(
  raw: string,
  options: { baseUrl?: string; proxyZenTaoImages?: boolean } = {},
): string {
  if (!raw) return '';

  const purified = DOMPurify.sanitize(raw, {
    ALLOWED_TAGS,
    ALLOWED_ATTR: Array.from(ALLOWED_ATTR),
    ALLOW_DATA_ATTR: false,
    ALLOW_ARIA_ATTR: false,
    FORBID_TAGS,
    FORBID_ATTR,
  });

  if (!purified) return '';

  const parser = new DOMParser();
  const doc = parser.parseFromString(purified, 'text/html');
  const allowedTagSet = new Set(ALLOWED_TAGS);

  const walk = (node: Node) => {
    const children = Array.from(node.childNodes);
    for (const child of children) {
      if (child.nodeType !== Node.ELEMENT_NODE) continue;
      const el = child as HTMLElement;
      const tag = el.tagName.toLowerCase();

      if (FORBID_TAGS.includes(tag)) {
        el.remove();
        continue;
      }
      if (!allowedTagSet.has(tag)) {
        const frag = doc.createDocumentFragment();
        while (el.firstChild) frag.appendChild(el.firstChild);
        el.replaceWith(frag);
        walk(node);
        return;
      }

      for (const attr of Array.from(el.attributes)) {
        const name = attr.name.toLowerCase();
        if (name.startsWith('on') || !ALLOWED_ATTR.has(name)) {
          el.removeAttribute(attr.name);
        }
      }

      if (tag === 'a') {
        const rawHref = el.getAttribute('href');
        if (rawHref !== null) {
          const safeHref = sanitizeUrl(rawHref, { allowRelative: true, baseUrl: options.baseUrl });
          if (safeHref) {
            el.setAttribute('href', safeHref);
            el.setAttribute('rel', 'noopener noreferrer');
          } else {
            el.removeAttribute('href');
          }
        }
        el.removeAttribute('target');
      }

      if (tag === 'img') {
        const rawSrc = el.getAttribute('src');
        if (rawSrc !== null) {
          const normalized = normalizeZenTaoImageSrc(rawSrc);
          const safeSrc = sanitizeUrl(normalized, { allowRelative: true, baseUrl: options.baseUrl });
          if (safeSrc) {
            if (options.proxyZenTaoImages && shouldProxyZenTaoImage(safeSrc, options.baseUrl)) {
              el.removeAttribute('src');
              el.setAttribute('data-zt-img-src', safeSrc);
              el.classList.add('zt-safe-img', 'zt-safe-img--loading');
            } else {
              el.setAttribute('src', safeSrc);
            }
          } else {
            el.removeAttribute('src');
          }
        }
      }

      walk(el);
    }
  };

  walk(doc.body);
  return doc.body.innerHTML;
}
