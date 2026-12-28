// The working demos. Everything runs in the page; nothing is sent anywhere.
{
document.documentElement.classList.add('demos');
const $ = (id) => document.getElementById(id);
const SAMPLE = `package com.example.library;

@RestController
@RequestMapping("/loans")
public class LoanController {

  private final LoanService loans;
  private final Clock clock;

  @GetMapping("/{id}")
  public Loan find(@PathVariable Long id) {
    return loans.find(id);
  }

  @PostMapping
  @Transactional
  public Loan borrow(@RequestBody LoanRequest request) {
    return loans.borrow(request, clock.instant());
  }

  // TODO: charge late fees
}`;

// ---- Java class to context file ----
function describe(source) {
  const todos = [...source.matchAll(/\/\/\s*TODO:?\s*(.+)/gi)].map((m) => m[1].trim());
  const code = source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
  const type = code.match(/\b(class|interface|record|enum)\s+(\w+)/);
  if (!type) return 'Paste a Java class to begin.';
  const head = code.slice(0, type.index), body = code.slice(type.index);
  const kinds = { RestController: 'a REST controller', Controller: 'a web controller', Service: 'a service', Repository: 'a repository', Entity: 'a database entity', Configuration: 'a configuration class', Component: 'a Spring component' };
  const kind = Object.keys(kinds).find((k) => new RegExp('@' + k + '\\b').test(head));
  const pkg = code.match(/package\s+([\w.]+)/), base = (head.match(/@RequestMapping\(\s*(?:value\s*=\s*)?"([^"]*)"/) || [])[1] || '';
  const out = [`# ${type[2]}`, '', `${type[2]} is ${kinds[kind] || (/^[aeiou]/.test(type[1]) ? 'an ' : 'a ') + type[1]}${pkg ? ` in ${pkg[1]}` : ''}.`];
  const uses = [...body.matchAll(/private\s+final\s+([\w<>, ]+?)\s+\w+\s*;/g)].map((m) => m[1]);
  if (uses.length) out.push('', '## Depends on', ...uses.map((u) => `- ${u}`));
  const ends = [], other = [];
  for (const m of body.matchAll(/((?:@\w+(?:\([^)]*\))?\s*)*)public\s+(?!class|interface|record|enum)(?:static\s+)?([\w<>\[\], ?]+?)\s+(\w+)\s*\(/g)) {
    const map = m[1].match(/@(Get|Post|Put|Patch|Delete)Mapping(?:\(\s*(?:value\s*=\s*)?"([^"]*)")?/), tx = /@Transactional\b/.test(m[1]) ? ', in one transaction' : '';
    if (map) ends.push(`- ${map[1].toUpperCase()} ${base + (map[2] || '') || '/'}\n  ${m[3]}() returns ${m[2]}${tx}`);
    else other.push(`- ${m[3]}() returns ${m[2]}${tx}`);
  }
  if (ends.length) out.push('', '## Endpoints', ...ends);
  if (other.length) out.push('', '## Public methods', ...other);
  if (todos.length) out.push('', '## Unfinished', ...todos.map((t) => `- ${t}`));
  return out.join('\n');
}

// ---- an order that has to add up ----
const ORDER = 1200;
let state = { rows: ['300', '300', '300', '250'], code: SAMPLE };
const books = (n) => `${n.toLocaleString('en-US')} ${n === 1 ? 'book' : 'books'}`;
const whole = (t) => { const s = String(t).replace(/[,\s]/g, ''); return /^\d{1,9}$/.test(s) ? +s : null; };
const sum = () => state.rows.reduce((a, r) => a + (whole(r) || 0), 0);
function check() {
  const values = state.rows.map(whole), bad = values.findIndex((v) => !v), total = sum(), box = $('answer');
  let head = '201 Created', text = `All ${books(ORDER)} have a branch. The order is accepted.`;
  if (bad >= 0) { head = '400 Bad Request'; text = `Branch ${bad + 1} needs a whole number above zero. Nothing was ordered.`; }
  else if (total !== ORDER) { head = '422 Rejected'; text = `The branches add up to ${books(Math.abs(ORDER - total))} too ${total < ORDER ? 'few' : 'many'}. Nothing was ordered.`; }
  box.classList.toggle('ok', head[0] === '2'); box.children[0].textContent = head; box.children[1].textContent = text;
  $('total').textContent = total.toLocaleString('en-US'); $('add').disabled = state.rows.length >= 6;
}
function drawRows() {
  $('rows').replaceChildren(...state.rows.map((value, i) => {
    const row = document.createElement('div'), label = document.createElement('label'), input = document.createElement('input'), x = document.createElement('button');
    row.className = 'row'; label.textContent = `Branch ${i + 1}`; label.htmlFor = input.id = `branch-${i + 1}`;
    input.inputMode = 'numeric'; input.autocomplete = 'off'; input.value = value; input.oninput = () => { state.rows[i] = input.value; check(); };
    x.type = 'button'; x.className = 'x'; x.textContent = '×'; x.setAttribute('aria-label', `Remove branch ${i + 1}`); x.disabled = state.rows.length === 1;
    x.onclick = () => { state.rows.splice(i, 1); drawRows(); $('add').focus(); };
    row.append(label, input, x); return row;
  }));
  check();
}
$('add').onclick = () => { state.rows.push(String(Math.max(0, ORDER - sum()))); drawRows(); };
$('split').onclick = () => { const n = state.rows.length, base = Math.floor(ORDER / n); state.rows = state.rows.map((_, i) => String(base + (i < ORDER % n ? 1 : 0))); drawRows(); };

$('code').oninput = (e) => { state.code = e.target.value; $('ctx').textContent = describe(state.code); };
function begin(saved) {
  if (saved && Array.isArray(saved.rows)) state = { ...state, ...saved };
  $('code').value = state.code; $('ctx').textContent = describe(state.code); drawRows();
}
// ---- which failures are the code's fault? ----
const RUNS = [
  ['Run 212: FAILED\nRun 213, same commit: PASSED\nNothing changed in between.', 'env', 'The same code failed and then passed, so the code didn’t decide the result.'],
  ['LoanTotalsTest: expected 40.00, got 39.99\nRerun 3 times: FAILED every time.', 'code', 'It fails the same way every time, on a specific value. That’s a real bug.'],
  ['Timed out waiting for the test database.\nFour other branches failed in the same minute.', 'env', 'Unrelated branches broke together, so look at what they share.'],
  ['Passed until yesterday’s commit.\nHas FAILED on every run since.', 'code', 'The failures start at one commit and never stop. Start with that change.'],
  ['Passes alone. FAILS only when 200 other\ntests run beside it on a busy machine.', 'env', 'The result depends on load, not on the change being tested. The test setup needs work.'],
  ['NullPointerException in LoanService, line 48.\nSame line on every machine.', 'code', 'Same line, every machine. That one belongs to the code.']];
let quiz = { at: 0, right: 0, picked: '' };
function drawQuiz() {
  const [text, cause, why] = RUNS[quiz.at], done = !!quiz.picked, last = quiz.at === RUNS.length - 1;
  $('sAt').textContent = `Run ${quiz.at + 1} of ${RUNS.length}`; $('sScore').textContent = `${quiz.right} right`; $('sRun').textContent = text;
  document.querySelectorAll('#sPick button').forEach((b) => { b.disabled = done; b.setAttribute('aria-pressed', quiz.picked === b.dataset.a); });
  $('sSay').children[0].textContent = !done ? 'What caused this?' : quiz.picked === cause ? 'That’s right' : cause === 'code' ? 'It was the code' : 'It was the environment';
  $('sSay').children[1].textContent = done ? why : 'Look for what stayed the same between runs.';
  $('sNext').disabled = !done; $('sNext').textContent = last ? 'Play again' : 'Next run';
}
document.querySelectorAll('#sPick button').forEach((b) => b.onclick = () => { quiz.picked = b.dataset.a; if (b.dataset.a === RUNS[quiz.at][1]) quiz.right++; drawQuiz(); $('sNext').focus(); });
$('sNext').onclick = () => { quiz = quiz.at === RUNS.length - 1 ? { at: 0, right: 0, picked: '' } : { at: quiz.at + 1, right: quiz.right, picked: '' }; drawQuiz(); $('sRun').focus({ preventScroll: true }); };
drawQuiz();

const hot = window.claude && window.claude.hot; // keeps a preview's inputs when the page is updated
if (hot && hot.snapshot) hot.snapshot(() => state);
if (hot && hot.ready) hot.ready(begin); else begin(hot && hot.data);
}
