// Command prompt: ":" opens it, "/" opens it ready to search.
// Content comes from /search.json, fetched the first time the prompt opens.
(function () {
  var PAGES = { posts: '/', tags: '/tags/', about: '/about/', projects: '/projects/', resume: '/resume/', rss: '/feed.xml' };
  var HISTORY_KEY = 'prompt-history';
  var MAX_HITS = 12;

  var panel, out, input, opener;
  var loading = null;      // promise for the site data
  var data = null;
  var listed = [];         // the last numbered list, for "open <n>"
  var past = [];
  var pos = 0;
  var pending = '';        // what was typed before browsing the history

  try { past = JSON.parse(sessionStorage.getItem(HISTORY_KEY)) || []; } catch (e) { past = []; }

  /* ---------------------------- data ---------------------------- */

  // Jekyll strips the tags but leaves entities like &lt;
  function decode(text) {
    return new DOMParser().parseFromString(text, 'text/html').body.textContent;
  }

  function load() {
    if (!loading) {
      loading = fetch('/search.json')
        .then(function (r) {
          if (!r.ok) throw new Error('HTTP ' + r.status);
          return r.json();
        })
        .then(function (d) {
          d.posts.forEach(function (p) {
            p.slug = p.url.replace(/\/$/, '').split('/').pop();
            p.text = decode(p.text);
          });
          data = d;
        })
        .catch(function (e) { loading = null; throw e; });   // so the next command retries
    }
    return loading;
  }

  /* --------------------------- output --------------------------- */

  // Text only, never innerHTML: post text and typed input are both printed as is.
  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined) n.textContent = text;
    return n;
  }

  function print(content, cls) {
    var line = el('div', cls);
    [].concat(content).forEach(function (c) {
      line.appendChild(typeof c === 'string' ? document.createTextNode(c) : c);
    });
    out.appendChild(line);
    return line;
  }

  function error(text) { print(text, 'pr-error'); }

  function external(url) { return /^https?:/.test(url); }

  function link(label, url) {
    var a = el('a', '', label);
    a.href = url;
    if (external(url)) { a.target = '_blank'; a.rel = 'noopener'; }
    return a;
  }

  // Prints items as a numbered list: {label, url, note, detail}
  // The hint comes first, so it's visible however long the list is.
  function list(items, heading) {
    listed = items;
    if (items.length) print((heading ? heading + ' · ' : '') + 'open <number> to go to one', 'pr-note');
    var width = String(items.length).length;
    items.forEach(function (it, i) {
      var num = String(i + 1);
      while (num.length < width) num = ' ' + num;
      var row = print([el('span', 'pr-num', num + ' '), link(it.label, it.url)], 'pr-row');
      if (it.note) row.appendChild(el('span', 'pr-note', '  ' + it.note));
      if (it.detail) {
        it.detail.className = 'pr-detail';
        row.appendChild(it.detail);
      }
    });
  }

  function postItem(p) { return { label: p.title, url: p.url, note: p.date }; }
  function projectItem(p) { return { label: p.name, url: p.url, note: p.lang }; }
  function pageItem(name) { return { label: name, url: PAGES[name] }; }

  /* -------------------------- commands -------------------------- */

  function go(url) {
    if (external(url)) { window.open(url, '_blank', 'noopener'); return; }
    if (url === location.pathname) { close(); return; }
    location.href = url;
  }

  // Everything that can be opened, by the name it's typed as
  function targets() {
    var all = Object.keys(PAGES).map(function (n) { return { name: n, item: pageItem(n) }; });
    all = all.concat(Object.keys(data.links).map(function (n) { return { name: n, item: { label: n, url: data.links[n] } }; }));
    all = all.concat(data.projects.map(function (p) { return { name: p.name, item: projectItem(p) }; }));
    return all.concat(data.posts.map(function (p) { return { name: p.slug, title: p.title, item: postItem(p), post: p }; }));
  }

  // An exact name wins; otherwise anything whose name or title contains the text
  function find(text, pool) {
    var q = text.toLowerCase();
    var exact = pool.filter(function (t) { return t.name.toLowerCase() === q || (t.title || '').toLowerCase() === q; });
    if (exact.length) return exact.slice(0, 1);
    return pool.filter(function (t) { return (t.name + ' ' + (t.title || '')).toLowerCase().indexOf(q) !== -1; });
  }

  function open(arg) {
    if (!arg) { error('usage: open <number or name>'); return; }
    if (/^\d+$/.test(arg) && listed.length) {
      var it = listed[arg - 1];
      if (it) go(it.url); else error('open: the last list has no number ' + arg);
      return;
    }
    var found = find(arg, targets());
    if (found.length === 1) go(found[0].item.url);
    else if (found.length) list(found.map(function (t) { return t.item; }));
    else error('open: ' + arg + ': not found. Try ls, or grep ' + arg);
  }

  function ls(arg) {
    var what = arg.replace(/\/+$/, '');
    if (!what) print('posts/  projects/  tags/  about  resume');
    else if (what === 'posts') list(data.posts.map(postItem));
    else if (what === 'projects') list(data.projects.map(projectItem));
    else if (what === 'tags') {
      var counts = {};
      data.posts.forEach(function (p) {
        p.tags.forEach(function (t) { counts[t] = (counts[t] || 0) + 1; });
      });
      print(Object.keys(counts).sort(function (a, b) { return counts[b] - counts[a] || a.localeCompare(b); })
        .map(function (t) { return t + ' (' + counts[t] + ')'; }).join(', '));
    } else if (PAGES[what]) print(what);
    else error('ls: ' + arg + ': No such file or directory');
  }

  function snippet(text, at, length) {
    var from = Math.max(0, at - 40);
    var to = Math.min(text.length, at + length + 60);
    var line = el('div');
    line.appendChild(document.createTextNode((from ? '…' : '') + text.slice(from, at)));
    line.appendChild(el('mark', '', text.slice(at, at + length)));
    line.appendChild(document.createTextNode(text.slice(at + length, to) + (to < text.length ? '…' : '')));
    return line;
  }

  function grep(arg) {
    var text = arg.replace(/^(["'])(.*)\1$/, '$2');
    if (!text) { error('usage: grep <text>'); return; }
    var q = text.toLowerCase();
    var has = function (s) { return s.toLowerCase().indexOf(q) !== -1; };
    var hits = [];

    data.posts.forEach(function (p) {
      var at = p.text.toLowerCase().indexOf(q);
      var score = has(p.title) ? 3 : p.tags.some(has) ? 2 : at !== -1 ? 1 : 0;
      if (!score) return;
      var item = postItem(p);
      if (at !== -1) item.detail = snippet(p.text, at, text.length);
      hits.push({ score: score, item: item });
    });
    data.projects.forEach(function (p) {
      if (has(p.name) || has(p.desc) || has(p.lang)) {
        var item = projectItem(p);
        item.detail = el('div', '', p.desc);
        hits.push({ score: has(p.name) ? 3 : 1, item: item });
      }
    });

    if (!hits.length) { listed = []; print('no matches for "' + text + '"', 'pr-note'); return; }
    hits.sort(function (a, b) { return b.score - a.score; });
    var heading = hits.length + (hits.length === 1 ? ' match' : ' matches') +
      (hits.length > MAX_HITS ? ', showing the first ' + MAX_HITS : '');
    list(hits.slice(0, MAX_HITS).map(function (h) { return h.item; }), heading);
  }

  function cat(arg) {
    if (!arg) { error('usage: cat <post>'); return; }
    var post;
    if (/^\d+$/.test(arg) && listed[arg - 1]) {
      post = data.posts.filter(function (p) { return p.url === listed[arg - 1].url; })[0];
    } else {
      var found = find(arg, targets().filter(function (t) { return t.post; }));
      if (found.length > 1) { list(found.map(function (t) { return t.item; })); return; }
      post = found[0] && found[0].post;
    }
    if (!post) { error('cat: ' + arg + ': no such post'); return; }
    print([link(post.title, post.url), el('span', 'pr-note', '  ' + post.date + '  ' + post.tags.join(', '))]);
    print(post.text ? post.text.slice(0, 500) + (post.text.length > 500 ? '…' : '') : '(empty)');
  }

  var COMMANDS = {
    help: { hint: 'this list', run: function () {
      Object.keys(COMMANDS).forEach(function (name) {
        var c = COMMANDS[name];
        if (!c.hint) return;
        var usage = name + (c.args ? ' ' + c.args : '');
        while (usage.length < 26) usage += ' ';
        print([el('span', 'pr-cmd', usage), c.hint]);
      });
      print('Tab completes, ↑ ↓ recall earlier commands, Esc closes', 'pr-note');
    } },
    ls: { args: '[posts|projects|tags]', hint: 'list things', data: true, run: ls },
    grep: { args: '<text>', hint: 'search posts and projects', data: true, run: grep },
    open: { args: '<number|name>', hint: 'go to a post, project or page', data: true, run: open },
    cat: { args: '<post>', hint: 'read the start of a post', data: true, run: cat },
    random: { hint: 'open a random post', data: true, run: function () {
      go(data.posts[Math.floor(Math.random() * data.posts.length)].url);
    } },
    whoami: { hint: 'who writes this', data: true, run: function () {
      print(data.author);
      print(data.about, 'pr-note');
    } },
    clear: { hint: 'clear the screen', run: function () { out.textContent = ''; listed = []; } },
    exit: { hint: 'close the prompt', run: function () { close(); } },

    // Not in help
    cd: { data: true, run: function (arg) {
      if (!arg || /^(~|\/|\.\.)\/?$/.test(arg)) go('/'); else open(arg.replace(/\/+$/, ''));
    } },
    pwd: { run: function () { print('~' + location.pathname.replace(/\/$/, '')); } },
    date: { run: function () { print(new Date().toString()); } },
    echo: { run: function (arg) { print(arg); } },
    sudo: { run: function () { error('guest is not in the sudoers file. This incident will be reported.'); } },
    rm: { run: function () { error('rm: permission denied. I spent years on these posts.'); } },
    vim: { run: function () { print('You are already in j/k territory. To exit, try :q'); } },
    emacs: { run: function () { error('emacs: command not found. Did you mean vim?'); } },
    make: { run: function (arg) {
      if (arg === 'coffee') print('    ( (\n     ) )\n  ........\n  |      |]\n  \\      /\n   `----\'', 'pr-pre');
      else error('make: *** No rule to make target \'' + (arg || 'all') + '\'. Stop.');
    } }
  };

  var ALIASES = { '?': 'help', man: 'help', search: 'grep', find: 'grep', less: 'cat', more: 'cat', q: 'exit', 'q!': 'exit', wq: 'exit', quit: 'exit', vi: 'vim', nvim: 'vim' };

  function command(name) {
    var key = name.toLowerCase();
    if (Object.prototype.hasOwnProperty.call(ALIASES, key)) key = ALIASES[key];
    return Object.prototype.hasOwnProperty.call(COMMANDS, key) ? COMMANDS[key] : null;
  }

  function run(raw) {
    var line = raw.trim().replace(/^:\s*/, '');
    if (!line) return;

    if (past[past.length - 1] !== line) past.push(line);
    past = past.slice(-50);
    pos = past.length;
    try { sessionStorage.setItem(HISTORY_KEY, JSON.stringify(past)); } catch (e) { /* private mode */ }

    var echo = print([el('span', 'pr-ps', '$ '), line], 'pr-echo');
    var name = line.split(/\s+/)[0];
    var arg = line.slice(name.length).trim();
    var cmd = command(name);
    var show = function () {
      // Start of this command's output at the top if it's long, else the end
      out.scrollTop = out.contains(echo) ? echo.offsetTop - 6 : 0;
    };

    if (!cmd) { error(name + ': command not found. Try help'); show(); return; }
    if (!cmd.data || data) { cmd.run(arg); show(); return; }

    input.readOnly = true;   // one command at a time while the data loads
    load().then(function () { cmd.run(arg); }, function () { error('Could not load the site index. Try again.'); })
      .then(function () { input.readOnly = false; show(); });
  }

  /* ------------------------- completion ------------------------- */

  function options(value) {
    var m = value.match(/^(\S+)\s+(.*)$/);
    if (!m) {
      return Object.keys(COMMANDS).filter(function (n) { return COMMANDS[n].hint && n.indexOf(value.toLowerCase()) === 0; })
        .map(function (n) { return n + (COMMANDS[n].args ? ' ' : ''); });
    }
    var cmd = command(m[1]);
    var names = [];
    if (cmd === COMMANDS.ls) names = ['posts', 'projects', 'tags'];
    else if (data && cmd === COMMANDS.cat) names = data.posts.map(function (p) { return p.slug; });
    else if (data && (cmd === COMMANDS.open || cmd === COMMANDS.cd)) names = targets().map(function (t) { return t.name; });
    return names.filter(function (n) { return n.toLowerCase().indexOf(m[2].toLowerCase()) === 0; })
      .map(function (n) { return m[1] + ' ' + n; });
  }

  function complete() {
    var opts = options(input.value);
    if (!opts.length) return;
    var common = opts.reduce(function (a, b) {
      var i = 0;
      while (i < a.length && a[i] === b[i]) i++;
      return a.slice(0, i);
    });
    if (common.length > input.value.length || opts.length === 1) { input.value = common; return; }
    print(opts.map(function (o) { return o.trim().split(/\s+/).pop(); }).join('  '), 'pr-note');
    out.scrollTop = out.scrollHeight;
  }

  function recall(step) {
    if (pos === past.length) pending = input.value;
    pos = Math.max(0, Math.min(past.length, pos + step));
    input.value = pos === past.length ? pending : past[pos];
    input.setSelectionRange(input.value.length, input.value.length);
  }

  /* ------------------------ open and close ----------------------- */

  function build() {
    panel = el('section', 'prompt');
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-label', 'Command prompt');
    out = el('div', 'pr-out');
    out.setAttribute('role', 'log');
    out.tabIndex = -1;

    var form = el('form', 'pr-form');
    input = el('input', 'pr-input');
    input.setAttribute('aria-label', 'Command');
    input.autocomplete = 'off';
    input.spellcheck = false;
    input.setAttribute('autocapitalize', 'off');
    input.setAttribute('autocorrect', 'off');
    input.setAttribute('enterkeyhint', 'go');
    var shut = el('button', 'pr-close', '[x]');
    shut.type = 'button';
    shut.setAttribute('aria-label', 'Close command prompt');
    shut.addEventListener('click', close);
    form.appendChild(el('span', 'pr-ps', '$'));
    form.appendChild(input);
    form.appendChild(shut);
    panel.appendChild(out);
    panel.appendChild(form);
    document.body.appendChild(panel);

    print('Type help for commands, or grep <text> to search.', 'pr-note');

    form.addEventListener('submit', function (e) {
      e.preventDefault();
      if (input.readOnly) return;
      var line = input.value;
      input.value = '';
      pending = '';
      run(line);
    });

    panel.addEventListener('keydown', function (e) {
      // The page's own j/k/Enter/Esc keys don't apply in here
      e.stopPropagation();
      if (e.key === 'Escape' && !e.isComposing) { e.preventDefault(); close(); return; }
      if (e.target !== input || e.metaKey || e.ctrlKey || e.altKey || e.shiftKey || e.isComposing) return;
      if (e.key === 'ArrowUp') { e.preventDefault(); recall(-1); }
      else if (e.key === 'ArrowDown') { e.preventDefault(); recall(1); }
      else if (e.key === 'Tab' && input.value) { e.preventDefault(); complete(); }
    });
  }

  function isOpen() { return panel && !panel.hidden; }

  function show(value) {
    if (!isOpen()) opener = document.activeElement;
    if (!panel) build();
    panel.hidden = false;
    input.value = value || '';
    pos = past.length;
    input.focus();
    input.setSelectionRange(input.value.length, input.value.length);
    load().catch(function () { /* reported when a command needs it */ });
  }

  function close() {
    // Hiding a focused input doesn't blur it right away, and it would eat the next key
    if (panel.contains(document.activeElement)) document.activeElement.blur();
    panel.hidden = true;
    if (opener && opener !== document.body) opener.focus();
  }

  // Capture phase, so Esc closes an open prompt instead of going home
  document.addEventListener('keydown', function (e) {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    var t = e.target;
    if (isOpen() && e.key === 'Escape' && !panel.contains(t)) {
      e.preventDefault();
      e.stopImmediatePropagation();
      close();
      return;
    }
    if (t && (/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || t.isContentEditable)) return;
    if (e.key === ':') { e.preventDefault(); e.stopPropagation(); show(''); }
    else if (e.key === '/') { e.preventDefault(); e.stopPropagation(); show('grep '); }
  }, true);

  Array.prototype.forEach.call(document.querySelectorAll('[data-prompt]'), function (b) {
    b.addEventListener('click', function () { show(''); });
  });
})();
