// Shared by every part page. A page calls part({...}) once; see README.md.

// A value as OpenSCAD source.
const lit = v => typeof v === 'string' ? JSON.stringify(v) : String(v);

function part({ id, fields, check, notes, files }) {
  const KEY = 'scad-parts:' + id;
  const form = document.querySelector('form');
  const rows = [];

  function el(tag, props, ...kids) {
    const e = Object.assign(document.createElement(tag), props);
    e.append(...kids);
    return e;
  }

  // --- the form ---

  for (const f of fields) {
    if (typeof f === 'string') { form.append(el('h2', { textContent: f })); continue; }
    const [name, label, def, opt = {}] = f;
    let input;
    if (typeof def === 'boolean') {
      input = el('select', {}, ...['Yes', 'No'].map(c => el('option', { value: c, textContent: c })));
    } else if (typeof def === 'string') {
      input = el('select', {}, ...opt.choices.map(c => el('option', { value: c, textContent: c })));
    } else {
      input = el('input', { type: 'number', inputMode: 'decimal', step: opt.step || 0.1, min: opt.int ? 1 : 0 });
    }
    input.id = name;
    input.autocomplete = 'off';
    const text = el('label', { htmlFor: name }, label);
    if (opt.note) text.append(el('small', { textContent: opt.note }));
    const error = el('div', { className: 'error', id: name + '-error' });
    input.setAttribute('aria-describedby', error.id);
    const row = el('div', { className: 'field' }, text, input, error);
    form.append(row);
    rows.push({ name, label, def, opt, input, error, row });
  }

  const set = (r, v) => { if (typeof r.def === 'boolean') r.input.value = v ? 'Yes' : 'No'; else r.input.value = v; };
  const raw = r => typeof r.def === 'boolean' ? r.input.value === 'Yes' : r.input.value;

  const reset = el('button', { type: 'button', textContent: 'Reset to defaults' });
  const notesBox = el('div', { className: 'notes' });
  notesBox.setAttribute('aria-live', 'polite');
  form.append(reset, notesBox);

  // --- saved values ---

  let saved = {};
  try { saved = JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) {}
  for (const r of rows) {
    const ok = typeof saved[r.name] === (typeof r.def === 'boolean' ? 'boolean' : 'string')
      && (!r.opt.choices || r.opt.choices.includes(saved[r.name]));
    set(r, ok ? saved[r.name] : r.def);
  }

  // --- output: one download link and one source view per file ---

  const out = document.querySelector('#out');
  const views = [];

  function header(title, names) {
    const width = Math.max(...names.map(n => n.length));
    return `// ${title}\n// Sizes are in mm.\n//\n` + names.map(n =>
      `//   ${n.padEnd(width)}  ${rows.find(r => r.name === n).label}\n`).join('') + '\n';
  }

  function copyButton(pre) {
    const button = el('button', { type: 'button', textContent: 'Copy' });
    button.setAttribute('aria-live', 'polite');
    let timer;
    button.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(pre.textContent);
        button.textContent = 'Copied';
      } catch (e) {
        // No clipboard access: select the source so it can be copied by hand.
        getSelection().selectAllChildren(pre);
        button.textContent = 'Selected';
      }
      clearTimeout(timer);
      timer = setTimeout(() => { button.textContent = 'Copy'; }, 2000);
    });
    return button;
  }

  function update() {
    const v = {}, errors = {};
    const bad = (name, message) => { errors[name] = errors[name] || message; };

    for (const r of rows) v[r.name] = typeof r.def === 'number' ? r.input.valueAsNumber : raw(r);
    for (const r of rows) {
      r.row.hidden = !!r.opt.when && !r.opt.when(v);
      if (typeof r.def !== 'number') continue;
      const n = v[r.name];
      const problem = !Number.isFinite(n) ? 'Enter a number.'
        : r.opt.int && (n < 1 || n % 1) ? 'Use a whole number, 1 or more.'
        : n < 0 ? 'Can\u2019t be negative.'
        : n === 0 && !r.opt.zero ? 'Must be more than 0.' : '';
      if (!problem) continue;
      // A hidden field isn't used, but its variable is still in the file.
      if (r.row.hidden) v[r.name] = r.def; else bad(r.name, problem);
    }
    if (!Object.keys(errors).length) check(v, bad);
    const valid = !Object.keys(errors).length;

    for (const r of rows) {
      r.error.textContent = errors[r.name] || '';
      r.input.setAttribute('aria-invalid', r.name in errors);
    }
    const lines = !valid ? ['Fix the sizes marked with ! to download.'] : notes ? notes(v) : [];
    notesBox.replaceChildren(...lines.map(t => el('div', { textContent: t })));

    const made = valid ? files(v, header) : [];
    made.forEach((f, i) => {
      if (!views[i]) {
        const pre = el('pre', { tabIndex: 0 });
        views[i] = { link: el('a', { className: 'download' }), pre };
        out.append(el('h2', { textContent: f.label }), views[i].link,
          el('div', { className: 'source' }, el('div', { className: 'bar' }, 'Preview', copyButton(pre)), pre));
      }
      const { link, pre } = views[i];
      URL.revokeObjectURL(link.href);
      link.href = URL.createObjectURL(new Blob([f.scad], { type: 'application/octet-stream' }));
      link.download = f.name;
      link.textContent = 'Download ' + f.name;
      pre.textContent = f.scad;
    });
    out.hidden = !valid;
  }

  form.addEventListener('input', () => {
    update();
    try {
      localStorage.setItem(KEY, JSON.stringify(Object.fromEntries(rows.map(r => [r.name, raw(r)]))));
    } catch (e) {}
  });
  form.addEventListener('submit', e => e.preventDefault());
  reset.addEventListener('click', () => {
    for (const r of rows) set(r, r.def);
    try { localStorage.removeItem(KEY); } catch (e) {}
    update();
  });
  update();
}
