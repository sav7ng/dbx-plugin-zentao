// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { resolveExternalHref, sanitizeHtml, sanitizeUrl } from './sanitizeHtml';

describe('sanitizeHtml', () => {
  it('blocks javascript: schemes obfuscated with HTML entities, control chars, or mixed case', () => {
    const payloads = [
      '<a href="java&#9;script:alert(1)">tab-entity</a>',
      '<a href="java&#10;script:alert(1)">lf-entity</a>',
      '<a href="java&#13;script:alert(1)">cr-entity</a>',
      '<a href="&#x09;javascript:alert(1)">hex-tab</a>',
      '<a href="&#106;&#97;&#118;&#97;&#115;&#99;&#114;&#105;&#112;&#116;&#58;alert(1)">full-entity</a>',
      '<a href="JaVaScRiPt:alert(1)">mixed</a>',
      `<a href="java\t\n\r\u0000script:alert(1)">raw-ctl</a>`,
      '<a href="vbscript:msgbox(1)">vb</a>',
    ];

    for (const payload of payloads) {
      const out = sanitizeHtml(payload);
      expect(out, payload).not.toMatch(/\bhref\s*=/i);
      expect(out.toLowerCase(), payload).not.toContain('javascript:');
      expect(out.toLowerCase(), payload).not.toContain('vbscript:');
    }
  });

  it('blocks data:, blob:, file:, and protocol-relative URLs', () => {
    const payloads = [
      '<a href="data:text/html,<script>alert(1)</script>">d</a>',
      '<img src="data:image/svg+xml,<svg onload=alert(1)>">',
      '<a href="blob:https://example.com/123">b</a>',
      '<a href="file:///etc/passwd">f</a>',
      '<a href="//evil.example/phish">p</a>',
      '<img src="//evil.example/track.png">',
    ];

    for (const payload of payloads) {
      const out = sanitizeHtml(payload);
      expect(out, payload).not.toMatch(/\b(href|src)\s*=/i);
    }
  });

  it('strips dangerous attributes and forbidden tags', () => {
    const input = [
      '<script>alert(1)</script>',
      '<iframe src="https://evil.example"></iframe>',
      '<svg><a xlink:href="javascript:alert(1)">svg-link</a></svg>',
      '<math><mtext>m</mtext></math>',
      '<form action="https://evil.example"><button formaction="javascript:alert(1)">go</button></form>',
      '<img src="/file-read-1.png" srcset="https://evil.example/x.png 2x" onerror="alert(1)" style="color:red" alt="shot">',
      '<a href="https://example.com/doc" ping="https://evil.example/p" onclick="alert(1)" target="_self" style="color:red">doc</a>',
    ].join('');

    const out = sanitizeHtml(input, { baseUrl: 'https://zentao.example.com' });
    expect(out).not.toMatch(/<(script|iframe|svg|math|form|button)\b/i);
    expect(out).not.toMatch(/\b(srcset|ping|xlink:href|formaction|onerror|onclick|style|target)\s*=/i);
    expect(out).toContain('src="/file-read-1.png"');
    expect(out).toContain('href="https://example.com/doc"');
    expect(out).toContain('rel="noopener noreferrer"');
  });

  it('preserves safe rich text markup and http/https links', () => {
    const input = '<p><strong>Hello</strong></p><table><thead><tr><th>A</th></tr></thead><tbody><tr><td>1</td></tr></tbody></table><pre><code>ok</code></pre><a href="http://zentao.example.com/task-view-1.html">Task 1</a>';
    const out = sanitizeHtml(input);
    expect(out).toContain('<strong>Hello</strong>');
    expect(out).toContain('<table>');
    expect(out).toContain('<pre><code>ok</code></pre>');
    expect(out).toContain('href="http://zentao.example.com/task-view-1.html"');
    expect(out).toContain('rel="noopener noreferrer"');
  });
});

describe('sanitizeUrl & resolveExternalHref', () => {
  it('validates absolute and relative URLs strictly', () => {
    expect(sanitizeUrl('java\tscript:alert(1)')).toBeNull();
    expect(sanitizeUrl('https://github.com/sav7ng/dbx-plugin-zentao')).toBe('https://github.com/sav7ng/dbx-plugin-zentao');
    expect(sanitizeUrl('/file-read-42.png', { allowRelative: true, baseUrl: 'https://zentao.example.com' })).toBe('/file-read-42.png');
    expect(sanitizeUrl('/file-read-42.png', { allowRelative: false })).toBeNull();

    expect(resolveExternalHref('java\nscript:alert(1)', 'https://zentao.example.com')).toBeNull();
    expect(resolveExternalHref('//evil.example', 'https://zentao.example.com')).toBeNull();
    expect(resolveExternalHref('/task-view-10.html', 'https://zentao.example.com')).toBe('https://zentao.example.com/task-view-10.html');
    expect(resolveExternalHref('https://example.com/x', 'https://zentao.example.com')).toBe('https://example.com/x');
  });
});
