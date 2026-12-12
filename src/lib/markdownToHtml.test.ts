import test from 'node:test';
import assert from 'node:assert/strict';
import { markdownToHtml } from './markdownToHtml';

test('renders headings as semantic h2/h3/h4', () => {
  const html = markdownToHtml('## 1. The Economic Autopsy\n\n### Incumbent Moat\n\n#### Sub detail');
  assert.match(html, /<h2>1\. The Economic Autopsy<\/h2>/);
  assert.match(html, /<h3>Incumbent Moat<\/h3>/);
  assert.match(html, /<h4>Sub detail<\/h4>/);
});

test('renders GFM tables with alignment', () => {
  const md = [
    '| Market | Rank | Price |',
    '| :--- | :--- | ---: |',
    '| US | #1 | $5.99 |',
    '| JP | #2 | ¥900 |',
  ].join('\n');
  const html = markdownToHtml(md);
  assert.match(html, /<table>/);
  assert.match(html, /<thead><tr><th>Market<\/th><th>Rank<\/th><th style="text-align:right">Price<\/th><\/tr><\/thead>/);
  assert.match(html, /<td style="text-align:right">¥900<\/td>/);
});

test('does not swallow headings and paragraphs after a table', () => {
  const md = [
    '| Market | Rank |',
    '| :--- | :--- |',
    '| US | #1 |',
    '',
    '## 2. Next Section',
    '',
    'Paragraph after the table.',
  ].join('\n');
  const html = markdownToHtml(md);
  assert.match(html, /<tbody><tr><td>US<\/td><td>#1<\/td><\/tr><\/tbody>/);
  assert.match(html, /<h2>2\. Next Section<\/h2>/);
  assert.match(html, /<p>Paragraph after the table\.<\/p>/);
  assert.ok(!html.includes('Next Section</th>'));
});

test('renders ordered lists with nested unordered items', () => {
  const md = [
    '1. **Zero-Friction Hook**: open app',
    '   - *Typical complaint*: crashes',
    '   - *Your counter-move*: rewrite',
    '2. **Core Paid Value**: track sleep',
  ].join('\n');
  const html = markdownToHtml(md);
  assert.match(html, /<ol><li><strong>Zero-Friction Hook<\/strong>: open app/);
  assert.match(html, /<ul><li><em>Typical complaint<\/em>: crashes<\/li>/);
  assert.ok(html.indexOf('<li><em>Your counter-move<\/em>') > html.indexOf('<ul>'));
});

test('renders blockquotes, bold, italics and inline code', () => {
  const html = markdownToHtml(
    '> **Official Pitch Analyzed**: *"Sleep better tonight"*\n\nUse `swift package` to install **the core**.',
  );
  assert.match(html, /<blockquote><p><strong>Official Pitch Analyzed<\/strong>: <em>&quot;Sleep better tonight&quot;<\/em><\/p><\/blockquote>/);
  assert.match(html, /<code>swift package<\/code>/);
});

test('escapes raw HTML to prevent injection', () => {
  const html = markdownToHtml('Hello <script>alert(1)</script> & <b>bold</b>');
  assert.ok(!html.includes('<script>'));
  assert.ok(html.includes('&lt;script&gt;'));
  assert.ok(html.includes('&amp;'));
});

test('renders horizontal rules and plain paragraphs', () => {
  const html = markdownToHtml('Intro paragraph.\n\n---\n\nOutro paragraph.');
  assert.match(html, /<p>Intro paragraph\.<\/p>/);
  assert.match(html, /<hr\/>/);
  assert.match(html, /<p>Outro paragraph\.<\/p>/);
});

test('renders fenced code blocks', () => {
  const html = markdownToHtml('```swift\nlet x = 1 < 2\n```');
  assert.match(html, /<pre><code>let x = 1 &lt; 2<\/code><\/pre>/);
});
