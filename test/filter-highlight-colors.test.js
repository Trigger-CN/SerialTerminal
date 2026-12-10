'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const source = fs.readFileSync(path.join(__dirname, '..', 'renderer.js'), 'utf8');
function extract(name) {
    const start = source.indexOf(`function ${name}(`);
    assert.ok(start >= 0);
    return source.slice(start, source.indexOf('\n}', start) + 2);
}
function fixture(rules = []) {
    const context = vm.createContext({
        compiledHighlightRules: rules.map(([regex, color]) => ({ re: new RegExp(regex, 'g'), color })),
        globalFilterRegexCache: new WeakMap(),
        highlightColors: { filter: { background: 'gray', foreground: 'white' } },
        hexToAnsi: color => `<fg:${color}>`, hexToAnsiBackground: color => `<bg:${color}>`
    });
    vm.runInContext(extract('collectGlobalHighlightMatches') + '\n' + extract('applyHighlighting'), context);
    return context;
}
function cells(output) {
    let fg = null, bg = null, bold = false;
    const result = [];
    for (const part of output.split(/(<fg:[^>]+>|<bg:[^>]+>|\x1b\[1m|\x1b\[0m)/)) {
        if (part.startsWith('<fg:')) fg = part.slice(4, -1);
        else if (part.startsWith('<bg:')) bg = part.slice(4, -1);
        else if (part === '\x1b[1m') bold = true;
        else if (part === '\x1b[0m') { fg = null; bg = null; bold = false; }
        else for (const char of part) result.push({ char, fg, bg, bold });
    }
    return result;
}
test('filter spanning differently colored global rules keeps every original foreground', () => {
    const f = fixture([['ERROR', 'red'], ['123', 'cyan']]);
    const text = 'ERROR code=123 done';
    const normal = cells(f.applyHighlighting(text));
    const filtered = cells(f.applyHighlighting(text, /ERROR code=123/));
    assert.deepEqual(filtered.map(c => c.fg), normal.map(c => c.fg));
    assert.deepEqual(filtered.map(c => c.bg), Array.from(text, (_, i) => i < 14 ? 'gray' : null));
    assert.ok(filtered.slice(0, 14).every(c => c.bold));
    assert.ok(filtered.slice(14).every(c => !c.bold));
});
test('filter inside a larger global match does not expand its background', () => {
    const f = fixture([['abcdef', 'green']]);
    const result = cells(f.applyHighlighting('abcdef!', /cd/));
    assert.deepEqual(result.map(c => c.fg), ['green', 'green', 'green', 'green', 'green', 'green', null]);
    assert.deepEqual(result.map(c => c.bg), [null, null, 'gray', 'gray', null, null, null]);
});
test('filter-only matches retain default text color, including multiple matches', () => {
    const f = fixture();
    const result = cells(f.applyHighlighting('one two one', /one/));
    assert.ok(result.every(c => c.fg === null));
    assert.deepEqual(result.map(c => c.bg), ['gray', 'gray', 'gray', null, null, null, null, null, 'gray', 'gray', 'gray']);
    assert.equal(f.applyHighlighting('plain', /missing/), 'plain');
});
test('overlapping global rule precedence stays the same with and without filtering', () => {
    const f = fixture([['abcd', 'red'], ['cdef', 'blue']]);
    const before = cells(f.applyHighlighting('abcdef'));
    const after = cells(f.applyHighlighting('abcdef', /bcde/));
    assert.deepEqual(after.map(c => c.fg), before.map(c => c.fg));
    assert.ok(before.every(c => c.fg === 'blue'));
    assert.deepEqual(after.map(c => c.bg), [null, 'gray', 'gray', 'gray', 'gray', null]);
});
test('cached global matches are not mutated and empty filter matches terminate', () => {
    const f = fixture([['red', 'red']]);
    const matches = f.collectGlobalHighlightMatches('red red');
    const saved = JSON.stringify(matches);
    assert.equal(cells(f.applyHighlighting('red red', /red/, matches)).map(c => c.char).join(''), 'red red');
    assert.equal(JSON.stringify(matches), saved);
    assert.equal(f.applyHighlighting('abc', /(?:)/), 'abc');
});
test('settings no longer expose a foreground override for filter matches', () => {
    for (const file of ['preferences.html', 'preferences.js']) {
        const text = fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
        assert.doesNotMatch(text, /filterHighlightForeground/);
        assert.match(text, /filterHighlightBackground/);
    }
});
