// "How long ago" has one home: casoraAgo in casora-core.js (words) over casoraAgoCount in casora-time.js (number).
// "For how long" likewise: casoraSinceWord in casora-core.js, over the same number. Fails when other code in the
// scripts or the templates builds its own „vor … Std.“ or „seit … Std.“. Call window.casoraAgo or
// window.casoraSinceWord instead; protected spaces or a capital letter go on the result.   node dev/unit/ago_guard.mjs
import fs from 'node:fs';
import assert from 'node:assert/strict';

const ROOT = new URL('../../', import.meta.url);
const read = (p) => fs.readFileSync(new URL(p, ROOT), 'utf8');

// „vor “ or „seit “ that a value is put into (the string ends after it, or ${ follows), with „Std.“ close by: after
// it, or before it where the unit sits in a variable. For „seit“ only a „Std.“ that ends a string counts: „seit“ also
// stands before clock times, next to comments that name hours.
const own = (word) => new RegExp(`(?<![a-zäöü])${word}(?:\\s|\\\\u00a0|\\\\xa0|&nbsp;)(?:\\\\?['"\`]|\\$\\{)`, 'gi');
// The third rule: a `since` helper that returns the hours bare, for a caller to put „seit“ in front of.
const HOURS = /Std\.\\?['"`]/, BARE = /['"`}] Std\.\\?['"`]/;   // BARE: a string of its own, not a comment's example
const RULES = [[own('vor'), /Std\./], [own('seit'), HOURS], [/(?:var|const|let) since = (?:function ?)?\(/g, BARE]];
// The places that may build their own words, each cut out before the scan.
const ALLOWED = {
  'casora-core.js': [
    ['the shared „how long ago“', /\n  function ago\(ms, short\) \{[\s\S]*?\n  \}\n/],
    ['the shared „for how long“', /\n  window\.casoraSinceWord = function \(ms\) \{[\s\S]*?\n  \};\n/],
    // The bell counts an open window in hours up to 48 („seit 47 Std.“), on purpose.
    ['the bell\'s open window', /sub: 'seit ' \+ \(mins < 60 [\s\S]*?' Tagen'\),/],
  ],
  // Pulse counts whole days the same way, and its test calls it with a clock of its own and without core.
  // The network devices count whole days the same way, and their test runs the helper with a clock of its own.
  'local/05-weich-mehr.js': [['the network devices\' „for how long“', /\n  var since = function \(ts\) \{[\s\S]*?\n  \};\n/]],
  'local/14-pulse.js': [['Pulse\'s „for how long“', /\n  P\.since = function \(ts, now\) \{[\s\S]*?\n  \};\n/]],
};
const found = [];
const scan = (name, text) => {
  for (const [re, unit] of RULES) {
    for (const m of text.matchAll(re)) {
      if (unit.test(text.slice(Math.max(0, m.index - 200), m.index + 400))) found.push(name + ':' + text.slice(0, m.index).split('\n').length);
    }
  }
};

const DIR = 'custom_components/casora/scripts/';
for (const f of fs.readdirSync(new URL(DIR, ROOT), { recursive: true }).filter((f) => f.endsWith('.js'))) {
  let text = read(DIR + f);
  for (const [what, block] of ALLOWED[f] || []) {
    const cut = text.match(block);
    assert.ok(cut, what + ' in ' + f);
    text = text.replace(cut[0], () => '\n'.repeat(cut[0].split('\n').length - 1));   // line numbers stay
  }
  scan(f, text);
}
const walk = (node, name) => {
  if (typeof node === 'string') scan(name, node);
  else if (node && typeof node === 'object') for (const [k, v] of Object.entries(node)) walk(v, name ? name + '.' + k : k);
};
walk(JSON.parse(read('dashboards/casora/button_card_templates.json')), '');

assert.deepEqual(found, [], 'own „vor … Std.“ or „seit … Std.“, call window.casoraAgo or window.casoraSinceWord instead');
console.log('ago_guard: ok');
