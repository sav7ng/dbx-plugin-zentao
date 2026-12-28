import React, { useMemo } from 'react';
import { Empty } from 'antd';

const ALLOWED_TAGS = new Set([
  'p', 'br', 'div', 'span', 'b', 'strong', 'i', 'em', 'u', 's', 'del',
  'ul', 'ol', 'li', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'blockquote',
  'pre', 'code', 'table', 'thead', 'tbody', 'tr', 'th', 'td', 'a', 'img', 'hr',
]);

function sanitizeHTML(raw: string): string {
  if (!raw) return '';
  const parser = new DOMParser();
  const doc = parser.parseFromString(raw, 'text/html');

  const walk = (node: Node) => {
    const children = Array.from(node.childNodes);
    for (const child of children) {
      if (child.nodeType === Node.ELEMENT_NODE) {
        const el = child as HTMLElement;
        const tag = el.tagName.toLowerCase();
        if (tag === 'script' || tag === 'style' || tag === 'iframe' || tag === 'object' || tag === 'embed' || tag === 'form') {
          el.remove();
          continue;
        }
        if (!ALLOWED_TAGS.has(tag)) {
          const frag = doc.createDocumentFragment();
          while (el.firstChild) frag.appendChild(el.firstChild);
          el.replaceWith(frag);
          walk(node);
          return;
        }
        for (const attr of Array.from(el.attributes)) {
          const name = attr.name.toLowerCase();
          const val = attr.value.trim().toLowerCase();
          if (name.startsWith('on') || name === 'style' || ((name === 'href' || name === 'src') && (val.startsWith('javascript:') || val.startsWith('vbscript:') || val.startsWith('data:text/html')))) {
            el.removeAttribute(attr.name);
          }
        }
        if (tag === 'a') {
          el.setAttribute('rel', 'noopener noreferrer');
        }
        walk(el);
      }
    }
  };

  walk(doc.body);
  return doc.body.innerHTML;
}

export const SafeHtml: React.FC<{ html?: string; emptyText?: string }> = ({ html, emptyText = '-' }) => {
  const clean = useMemo(() => sanitizeHTML(html || ''), [html]);
  if (!clean.trim()) {
    return <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={emptyText} />;
  }
  return <div className="zt-safe-html" dangerouslySetInnerHTML={{ __html: clean }} />;
};
