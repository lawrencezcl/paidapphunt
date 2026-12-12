/**
 * Minimal dependency-free Markdown -> semantic HTML converter for edge runtimes.
 *
 * Supports exactly the constructs emitted by the teardown synthesizer and case
 * study writer: ATX headings (## ### ####), GFM tables (with :--- / ---:
 * alignment), ordered/unordered lists (one nesting level), fenced code blocks,
 * blockquotes, horizontal rules, and inline **bold** / *italic* / `code`.
 *
 * Everything is HTML-escaped first, so generated store copy can never inject
 * markup. Output is intentionally on a single line per block to keep edge
 * response bodies small.
 */

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/** Inline spans: `code`, **strong**, *em*. Applied after escaping. */
function renderInline(escaped: string): string {
  return escaped
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/\*([^*]+)\*/g, '<em>$1</em>');
}

interface TableCell {
  text: string;
  align: 'left' | 'center' | 'right';
}

function splitTableRow(line: string): string[] {
  let cleaned = line.trim();
  if (cleaned.startsWith('|')) cleaned = cleaned.slice(1);
  if (cleaned.endsWith('|')) cleaned = cleaned.slice(0, -1);
  return cleaned.split('|').map((cell) => cell.trim());
}

function isTableDivider(line: string): boolean {
  if (!line.includes('-') || !line.includes('|')) return false;
  return splitTableRow(line).every((cell) => /^:?-{2,}:?$/.test(cell));
}

function tableAlignments(divider: string): Array<'left' | 'center' | 'right'> {
  return splitTableRow(divider).map((cell) => {
    const left = cell.startsWith(':');
    const right = cell.endsWith(':');
    if (left && right) return 'center';
    if (right) return 'right';
    return 'left';
  });
}

function renderTable(rows: string[], dividerIdx: number): { html: string; consumed: number } {
  const alignments = tableAlignments(rows[dividerIdx]);
  const headerCells = splitTableRow(rows[dividerIdx - 1]);

  // Body rows continue only while lines still look like table rows.
  const bodyRows: string[] = [];
  for (let j = dividerIdx + 1; j < rows.length; j += 1) {
    const line = rows[j];
    if (!line.trim() || !line.includes('|')) break;
    bodyRows.push(line);
  }

  const th = headerCells
    .map((cell, i) => {
      const style = alignments[i] === 'left' ? '' : ` style="text-align:${alignments[i]}"`;
      return `<th${style}>${renderInline(cell)}</th>`;
    })
    .join('');

  const body = bodyRows
    .map((row) => {
      const cells = splitTableRow(row);
      const td = cells
        .map((cell, i) => {
          const style = alignments[i] === 'left' ? '' : ` style="text-align:${alignments[i]}"`;
          return `<td${style}>${renderInline(cell)}</td>`;
        })
        .join('');
      return `<tr>${td}</tr>`;
    })
    .join('');

  return {
    html: `<table><thead><tr>${th}</tr></thead><tbody>${body}</tbody></table>`,
    consumed: dividerIdx + 1 + bodyRows.length,
  };
}

interface ListSlot {
  html: string;
  consumed: number;
}

function renderListBlock(lines: string[], startIdx: number): ListSlot {
  const topOrdered = /^\d+\.\s/.test(lines[startIdx]);
  const items: string[] = [];
  let i = startIdx;

  while (i < lines.length) {
    const line = lines[i];
    const topMatch = topOrdered
      ? line.match(/^\d+\.\s+(.*)$/)
      : line.match(/^-\s+(.*)$/);
    if (topMatch) {
      items.push(`<li>${renderInline(topMatch[1])}</li>`);
      i += 1;
      continue;
    }
    const nestedMatch = line.match(/^\s{2,}-\s+(.*)$/);
    if (nestedMatch && items.length > 0) {
      // Collect the nested run and attach it inside the previous top item.
      const nested: string[] = [];
      while (i < lines.length) {
        const nestedRun = lines[i].match(/^\s{2,}-\s+(.*)$/);
        if (!nestedRun) break;
        nested.push(`<li>${renderInline(nestedRun[1])}</li>`);
        i += 1;
      }
      items[items.length - 1] = items[items.length - 1].replace(
        /<\/li>$/,
        `<ul>${nested.join('')}</ul></li>`,
      );
      continue;
    }
    break;
  }

  const tag = topOrdered ? 'ol' : 'ul';
  return { html: `<${tag}>${items.join('')}</${tag}>`, consumed: i - startIdx };
}

export function markdownToHtml(markdown: string): string {
  const normalized = markdown.replace(/\r\n/g, '\n').trim();
  if (!normalized) return '';

  const lines = normalized.split('\n');
  const out: string[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];

    if (!line.trim()) {
      i += 1;
      continue;
    }

    // Fenced code block
    const fence = line.match(/^```\S*\s*$/);
    if (fence) {
      const code: string[] = [];
      i += 1;
      while (i < lines.length && !/^```\s*$/.test(lines[i])) {
        code.push(lines[i]);
        i += 1;
      }
      i += 1; // closing fence
      out.push(`<pre><code>${escapeHtml(code.join('\n'))}</code></pre>`);
      continue;
    }

    // Heading
    const heading = line.match(/^(#{2,4})\s+(.*)$/);
    if (heading) {
      const level = heading[1].length;
      out.push(`<h${level}>${renderInline(escapeHtml(heading[2].trim()))}</h${level}>`);
      i += 1;
      continue;
    }

    // Horizontal rule (standalone --- / ***)
    if (/^(-{3,}|\*{3,})\s*$/.test(line)) {
      out.push('<hr/>');
      i += 1;
      continue;
    }

    // Table: header row followed by a divider row
    if (line.includes('|') && i + 1 < lines.length && isTableDivider(lines[i + 1])) {
      const { html, consumed } = renderTable(lines.slice(i), 1);
      out.push(html);
      i += consumed;
      continue;
    }

    // Blockquote (consecutive > lines collapse into one)
    if (line.startsWith('>')) {
      const quoted: string[] = [];
      while (i < lines.length && lines[i].startsWith('>')) {
        quoted.push(lines[i].replace(/^>\s?/, ''));
        i += 1;
      }
      out.push(`<blockquote><p>${renderInline(escapeHtml(quoted.join(' ').trim()))}</p></blockquote>`);
      continue;
    }

    // Lists (top-level "1. " or "- ")
    if (/^\d+\.\s/.test(line) || /^-\s/.test(line)) {
      const { html, consumed } = renderListBlock(lines, i);
      out.push(html);
      i += consumed;
      continue;
    }

    // Paragraph (consecutive non-empty, non-structural lines)
    const para: string[] = [];
    while (
      i < lines.length &&
      lines[i].trim() &&
      !/^(#{2,4}\s|>\s?|```\S*\s*$|\d+\.\s|-\s|(-{3,}|\*{3,})\s*$)/.test(lines[i]) &&
      !(lines[i].includes('|') && i + 1 < lines.length && isTableDivider(lines[i + 1]))
    ) {
      para.push(lines[i].trim());
      i += 1;
    }
    if (para.length > 0) {
      out.push(`<p>${renderInline(escapeHtml(para.join(' ')))}</p>`);
    }
  }

  return out.join('\n');
}
