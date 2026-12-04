'use strict';

window.NestClarraFormat = (() => {
  function inline(text, escape) {
    const tokens = /\\([*_~`\\])|`([^`\n]+)`|\*\*\*(\S(?:.*?\S)?)\*\*\*|(?:\*\*(\S(?:.*?\S)?)\*\*|__(\S(?:.*?\S)?)__)|(?<![\w*])\*(?!\*)(\S(?:[^*]*?\S)?)\*(?![\w*])/g;
    let output = '';
    let end = 0;
    for (const match of text.matchAll(tokens)) {
      output += escape(text.slice(end,match.index));
      const [,literal,code,both,bold,underscore,italic] = match;
      if (literal) output += escape(literal);
      else if (code) output += '<code>' + escape(code) + '</code>';
      else if (both) output += '<strong><em>' + escape(both) + '</em></strong>';
      else if (bold || underscore) output += '<strong>' + escape(bold || underscore) + '</strong>';
      else output += '<em>' + escape(italic) + '</em>';
      end = match.index + match[0].length;
    }
    return output + escape(text.slice(end));
  }

  function render(text, escape) {
    const lines = text.replace(/\r\n?/g,'\n').split('\n');
    const blocks = [];
    let paragraph = [];
    let list = null;
    const flushParagraph = () => {
      if (paragraph.length) blocks.push('<p>' + paragraph.map(line => inline(line,escape)).join('<br>') + '</p>');
      paragraph = [];
    };
    const flushList = () => {
      if (!list) return;
      const start = list.tag === 'ol' && list.start !== 1 ? ' start="' + list.start + '"' : '';
      blocks.push('<' + list.tag + start + '>' + list.items.join('') + '</' + list.tag + '>');
      list = null;
    };

    for (let index = 0; index < lines.length; index += 1) {
      const line = lines[index].trim();
      if (!line) { flushParagraph(); continue; }
      if (/^`{3,}[\w+-]*\s*$/.test(line)) {
        flushParagraph();
        flushList();
        const code = [];
        while (++index < lines.length && !/^`{3,}\s*$/.test(lines[index].trim())) code.push(lines[index]);
        blocks.push('<pre><code>' + escape(code.join('\n')) + '</code></pre>');
        continue;
      }
      const item = line.match(/^(?:(\d{1,6})[.)]|[-+*])\s+(.+)$/);
      if (item) {
        flushParagraph();
        const tag = item[1] ? 'ol' : 'ul';
        const number = item[1] ? Number(item[1]) : null;
        if (list?.tag !== tag) {
          flushList();
          list = { tag, start:number, next:number, items:[] };
        }
        const value = number !== null && number !== list.next ? ' value="' + number + '"' : '';
        list.items.push('<li' + value + '>' + inline(item[2],escape) + '</li>');
        if (number !== null) list.next = number + 1;
        continue;
      }
      flushList();
      const title = line.match(/^#{1,6}\s+(.+?)\s*#*$/);
      const boldTitle = line.match(/^(\*\*|__)(?=\S)(.+?)\1$/);
      if (title || boldTitle) {
        flushParagraph();
        blocks.push('<h3>' + inline(title ? title[1] : boldTitle[2],escape) + '</h3>');
      } else paragraph.push(line);
    }
    flushList();
    flushParagraph();
    return blocks.join('');
  }
  return { render };
})();
