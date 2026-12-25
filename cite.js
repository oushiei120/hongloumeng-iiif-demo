/* 多版本引用工具（本地检索台与公开站共用）。
   用法：HLMCite.init('cite_config.json 的地址')；HLMCite.open(results, 'zh' | 'ja')
   results 为检索结果数组：[{ query, by_edition: { ed_id: [hit, ...] } }]
   hit 需有 ed_id、page_no、region_xywh、matched_text、hit_type，可有 char_start。 */
(function () {
  const T = {
    zh: {
      title: '生成引用', eds: '要引用的底本', fmt: '格式', copy: '复制', copied: '已复制', close: '关闭',
      f_note: '脚注简注', f_detail: '逐本分条', f_md: 'Markdown', f_bib: 'BibTeX', f_key: '仅引用键',
      none: '当前检索结果里，所选底本没有可引用的命中。',
      hint: '默认合并为一条脚注与单条并观链接，仅单注异文与推定对应；需逐本坐标可切「逐本分条」。',
      ch: n => `第${n}回`, pg: n => `第${n}页`, sep: '，', aligned: '推定对应', approx: '近似匹配，请核对', noimg: '影像未公开',
      mergedLink: '并观：', mergedBtn: n => `一键并观 ${n} 本`, mergedCount: n => `${n}本并观`,
      bookTitle: '《红楼梦》',
      site: '红楼梦诸本对校 · IIIF 善本影像检索',
      reads: txt => `作「${txt}」`, listSep: '、', headSep: '：', endPunc: '。', colon: '：',
    },
    'zh-Hant': {
      title: '產生引用', eds: '要引用的底本', fmt: '格式', copy: '複製', copied: '已複製', close: '關閉',
      f_note: '腳註簡註', f_detail: '逐本分條', f_md: 'Markdown', f_bib: 'BibTeX', f_key: '僅引用鍵',
      none: '目前檢索結果中，所選底本沒有可引用的命中。',
      hint: '預設合併為一條腳註與單條併觀連結，僅單註異文與推定對應；如需逐本座標請切至「逐本分條」。',
      ch: n => `第${n}回`, pg: n => `第${n}頁`, sep: '，', aligned: '推定對應', approx: '近似比對，請核對', noimg: '影像未公開',
      mergedLink: '併觀：', mergedBtn: n => `一鍵併觀 ${n} 本`, mergedCount: n => `${n}本併觀`,
      bookTitle: '《紅樓夢》',
      site: '紅樓夢諸本對校 · IIIF 善本影像檢索',
      reads: txt => `作「${txt}」`, listSep: '、', headSep: '：', endPunc: '。', colon: '：',
    },
    ja: {
      title: '引用を作成', eds: '引用する底本', fmt: '形式', copy: 'コピー', copied: 'コピーしました', close: '閉じる',
      f_note: '脚注（簡略）', f_detail: '底本別一覧', f_md: 'Markdown', f_bib: 'BibTeX', f_key: '引用キーのみ',
      none: '現在の検索結果には、選択した底本の引用できる箇所がありません。',
      hint: '既定では1本の脚注と併観リンクに統合（異文・対応推定のみ注記）；底本別座標は「底本別一覧」へ。',
      ch: n => `第${n}回`, pg: n => `p.${n}`, sep: '、', aligned: '対応推定', approx: '近似一致・要確認', noimg: '画像未公開',
      mergedLink: '併観：', mergedBtn: n => `${n}本を一括併観`, mergedCount: n => `${n}本併観`,
      bookTitle: '『紅楼夢』',
      site: '紅樓夢諸本對校 · IIIF 善本画像検索',
      reads: txt => `作「${txt}」`, listSep: '、', headSep: '：', endPunc: '。', colon: '：',
    },
    en: {
      title: 'Cite', eds: 'Editions to cite', fmt: 'Format', copy: 'Copy', copied: 'Copied', close: 'Close',
      f_note: 'Merged Footnote', f_detail: 'Per-Edition', f_md: 'Markdown', f_bib: 'BibTeX', f_key: 'Cite Keys',
      none: 'No citable hits for the selected editions in the current result.',
      hint: 'Default merges all selected witnesses into one footnote and one deep link (annotating variants and aligned fallbacks only). Switch to "Per-Edition" for individual coordinates.',
      ch: n => `Ch. ${n}`, pg: n => `p.${n}`, sep: ', ', aligned: 'aligned fallback', approx: 'approx. match, verify image', noimg: 'image not public',
      mergedLink: 'Parallel view: ', mergedBtn: n => `Open ${n} editions`, mergedCount: n => `${n}-edition view`,
      bookTitle: 'Dream of the Red Chamber',
      site: 'Hongloumeng Collation · IIIF Facsimile Search',
      reads: txt => `reads "${txt}"`, listSep: ', ', headSep: ': ', endPunc: '.', colon: ': ',
    },
  };
  let CFG = null, cfgPromise = null, lang = 'zh', results = [], dlg = null;
  const store = (k, v) => { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch (e) { return null; } };
  let fmt = store('hlmCiteFmt') || 'note';
  let off = new Set((store('hlmCiteOff') || '').split(',').filter(Boolean));

  function init(url) {
    cfgPromise = fetch(url).then(r => r.json()).then(c => { CFG = c; return c; });
    return cfgPromise;
  }

  function chapterOf(ed, page, charStart) {
    let found = null;
    for (const [n, sp, sc, ep] of (CFG.editions[ed] || {}).chapters || []) {
      if ((sp < page || (sp === page && sc <= (charStart || 0))) && page <= ep) found = n;
    }
    return found;
  }

  function entryOf(hit, query) {
    const ed = CFG.editions[hit.ed_id];
    if (!ed || !hit.region_xywh) return null;
    const t = T[lang];
    const [x, y, w, h] = hit.region_xywh.map(Math.round);
    const isPublic = ed.public_pages.includes(hit.page_no);
    const ch = chapterOf(hit.ed_id, hit.page_no, hit.char_start);
    return {
      ed: hit.ed_id, name: ed[lang] || ed.zh, page: hit.page_no, ch, query,
      xywh: [x, y, w, h], isPublic,
      key: `${ed.pub_id || ed.mid}-p${String(hit.page_no).padStart(4, '0')}`,
      text: hit.matched_text || '', aligned: hit.hit_type === 'aligned',
      approx: hit.hit_type !== 'aligned' && typeof hit.score === 'number' && hit.score < 0.8,
      url: isPublic ? `${CFG.public_site}?at=${hit.ed_id}:${hit.page_no}:${x},${y},${w},${h}&lang=${lang}` : '',
      where: [ch ? t.ch(ch) : '', t.pg(hit.page_no)].filter(Boolean),
    };
  }

  const SHORT_NAMES = {
    zh: { jiaxu: '甲戌', jimao: '己卯', gengchen: '庚辰', shuxu: '舒序', zheng: '郑藏', qixu: '戚序', menggao: '梦稿', jiachen: '甲辰', chengjia: '程甲' },
    'zh-Hant': { jiaxu: '甲戌', jimao: '己卯', gengchen: '庚辰', shuxu: '舒序', zheng: '鄭藏', qixu: '戚序', menggao: '夢稿', jiachen: '甲辰', chengjia: '程甲' },
    ja: { jiaxu: '甲戌', jimao: '己卯', gengchen: '庚辰', shuxu: '舒序', zheng: '鄭蔵', qixu: '戚序', menggao: '夢稿', jiachen: '甲辰', chengjia: '程甲' },
    en: { jiaxu: 'Jiaxu', jimao: 'Jimao', gengchen: 'Gengchen', shuxu: 'Shuxu', zheng: 'Zheng', qixu: 'Qixu', menggao: 'Menggao', jiachen: 'Jiachen', chengjia: 'Cheng A' },
  };

  function shortName(edId, ed) {
    return (SHORT_NAMES[lang] && SHORT_NAMES[lang][edId]) || (ed[lang] || ed.zh).replace(/本$/, '');
  }

  function encodeEdsParam(pubList) {
    const order = Object.keys(CFG.editions);
    const nums = [...new Set(pubList.map(e => order.indexOf(e.ed) + 1).filter(n => n > 0))].sort((a, b) => a - b);
    if (!nums.length) return '';
    const ranges = [];
    let s = nums[0], p = nums[0];
    for (let i = 1; i < nums.length; i++) {
      if (nums[i] === p + 1) { p = nums[i]; }
      else { ranges.push(s === p ? `${s}` : `${s}-${p}`); s = p = nums[i]; }
    }
    ranges.push(s === p ? `${s}` : `${s}-${p}`);
    return ranges.join(',');
  }

  function groupUrl(g, encodeQuery) {
    const pub = g.list.filter(e => e.isPublic);
    if (!pub.length) return '';
    if (g.query && g.query.trim()) {
      const q = g.query.trim();
      const qVal = encodeQuery ? encodeURIComponent(q) : q.replace(/\s+/g, '%20').replace(/&/g, '%26');
      const hitParam = (g.total_groups > 1 && g.hit_idx > 1) ? `&hit=${g.hit_idx}` : '';
      const baseParam = (g.base_ed && g.base_ed !== 'auto') ? `&base=${encodeURIComponent(g.base_ed)}` : '';
      const edsStr = encodeEdsParam(pub);
      return `${CFG.public_site}?q=${qVal}${edsStr ? `&eds=${edsStr}` : ''}${hitParam}${baseParam}`;
    }
    const items = pub.map(e => `${e.ed}:${e.page}:${e.xywh.join(',')}`).join(';');
    return `${CFG.public_site}?at=${items}&lang=${lang}`;
  }

  function majorityText(list) {
    const cnt = new Map();
    list.forEach(e => {
      if (e.text) cnt.set(e.text, (cnt.get(e.text) || 0) + 1);
    });
    let best = '', bestN = 0;
    cnt.forEach((n, txt) => { if (n > bestN) { best = txt; bestN = n; } });
    return best;
  }

  function collect() {
    const groups = [];
    results.forEach(item => {
      const list = [];
      Object.keys(CFG.editions).forEach(edId => {
        const arr = (item.by_edition || {})[edId];
        if (!arr || !arr.length || off.has(edId)) return;
        const e = entryOf(arr[0], item.query);
        if (e) list.push(e);
      });
      if (list.length) groups.push({ query: item.query, hit_idx: item.hit_idx || 1, total_groups: item.total_groups || 1, base_ed: item.base_ed || '', list });
    });
    return groups;
  }

  function formatGroupNote(g, t) {
    const maj = majorityText(g.list);
    const chs = [...new Set(g.list.map(e => e.ch).filter(Boolean))];
    const chLabel = chs.length === 1 ? t.ch(chs[0]) : '';
    const isEn = lang === 'en';
    const items = g.list.map(e => {
      const extras = [];
      if (e.text && maj && e.text !== maj) extras.push(t.reads(e.text));
      if (e.aligned) extras.push(t.aligned);
      else if (e.approx) extras.push(t.approx);
      if (!e.isPublic) extras.push(t.noimg);
      const loc = chLabel ? `p.${e.page}` : `${e.ch ? t.ch(e.ch) + ' ' : ''}p.${e.page}`;
      const sn = shortName(e.ed, CFG.editions[e.ed]);
      return isEn
        ? `${sn} ${loc}${extras.length ? ` (${extras.join(', ')})` : ''}`
        : `${sn} ${loc}${extras.length ? `（${extras.join('，')}）` : ''}`;
    });
    const qWrap = g.query ? (isEn ? ` "${g.query}"` : `「${g.query}」`) : '';
    const head = isEn
      ? `${t.bookTitle}${chLabel ? ', ' + chLabel : ''}${qWrap}`
      : `${t.bookTitle}${chLabel}${qWrap}`;
    const body = `${head}${t.headSep}${items.join(t.listSep)}${t.endPunc}`;
    const u = groupUrl(g, false);
    return u ? `${body}\n${t.mergedLink}${u}` : body;
  }

  function render(groups) {
    const t = T[lang];
    const isEn = lang === 'en';
    const quote = e => isEn
      ? `"${e.text}"${e.aligned ? ` (${t.aligned})` : (e.approx ? ` (${t.approx})` : '')}`
      : `「${e.text}」${e.aligned ? `（${t.aligned}）` : (e.approx ? `（${t.approx}）` : '')}`;
    if (fmt === 'key') return groups.map(g => g.list.map(e => e.key).join('; ')).join('\n');
    if (fmt === 'detail') {
      return groups.map(g => g.list.map(e =>
        isEn
          ? `${e.name}, ${e.where.join(t.sep)} (${e.key}): ${quote(e)}${e.url ? ' ' + e.url : ` (${t.noimg})`}`
          : `${e.name}${e.where.join(t.sep)}（${e.key}）：${quote(e)}${e.url ? ' ' + e.url : `（${t.noimg}）`}`
      ).join('\n')).join('\n\n');
    }
    if (fmt === 'md') {
      return groups.map(g => {
        const maj = majorityText(g.list);
        const chs = [...new Set(g.list.map(e => e.ch).filter(Boolean))];
        const chLabel = chs.length === 1 ? t.ch(chs[0]) : '';
        const items = g.list.map(e => {
          const extras = [];
          if (e.text && maj && e.text !== maj) extras.push(t.reads(e.text));
          if (e.aligned) extras.push(t.aligned);
          else if (e.approx) extras.push(t.approx);
          if (!e.isPublic) extras.push(t.noimg);
          const loc = chLabel ? t.pg(e.page) : e.where.join(' ');
          return isEn
            ? `${e.name} ${loc} (${e.key}${extras.length ? ', ' + extras.join(', ') : ''})`
            : `${e.name}${loc}（${e.key}${extras.length ? '，' + extras.join('，') : ''}）`;
        }).join(isEn ? '; ' : '；');
        const u = groupUrl(g, true);
        const head = g.query ? (isEn ? `**"${g.query}"**` : `**「${g.query}」**`) : '';
        const meta = [chLabel, t.mergedCount(g.list.length)].filter(Boolean).join(isEn ? ', ' : '，');
        return isEn
          ? `- ${head}${meta ? ` (${meta})` : ''}: ${items}${u ? ` — [${t.mergedBtn(g.list.filter(e => e.isPublic).length)}](${u})` : ''}`
          : `- ${head}${meta ? `（${meta}）` : ''}：${items}${u ? ` — [${t.mergedBtn(g.list.filter(e => e.isPublic).length)}](${u})` : ''}`;
      }).join('\n');
    }
    if (fmt === 'bib') {
      const today = new Date().toISOString().slice(0, 10);
      const esc = s => s.replace(/[{}\\%&#_]/g, c => '\\' + c);
      const citeKeys = [];
      const items = groups.map((g, gi) => {
        const firstKey = 'hlm' + g.list[0].key.replace('-', '');
        const k = groups.length > 1 ? `${firstKey}g${gi + 1}` : `${firstKey}multi`;
        citeKeys.push(k);
        const noteStr = g.list.map(e => `${e.name}${e.where.join('')}(${e.key})`).join('；');
        const u = groupUrl(g, true);
        return [
          `@misc{${k},`,
          `  title = {${esc(`${g.query ? `「${g.query}」` : ''}${t.mergedCount(g.list.length)}`)}} ,`.replace('} ,', '},'),
          `  note = {${esc(noteStr)}},`,
          `  howpublished = {${esc(t.site)}},`,
          u ? `  url = {${u}},\n  urldate = {${today}},` : null,
          `}`,
        ].filter(Boolean).join('\n');
      });
      return `% \\cite{${citeKeys.join(',')}}\n\n` + items.join('\n\n');
    }
    // default 'note': merged single-link footnote
    return groups.map(g => formatGroupNote(g, t)).join('\n\n');
  }

  function build() {
    if (dlg) return;
    const style = document.createElement('style');
    style.textContent = `
      dialog.hlm-cite { border: none; border-radius: 8px; padding: 0; width: min(680px, calc(100vw - 28px)); max-height: calc(100vh - 40px);
        background: #fcfbf8; color: #1c1917; box-shadow: 0 24px 70px rgba(0,0,0,.45); font-family: -apple-system, BlinkMacSystemFont, "Hiragino Sans", "PingFang SC", sans-serif; }
      dialog.hlm-cite::backdrop { background: rgba(15,13,11,.6); }
      .hlm-cite header { all: unset; display: flex; justify-content: space-between; align-items: center; padding: 14px 20px; border-bottom: 1px solid rgba(42,35,29,.12); }
      .hlm-cite h2 { margin: 0; font-size: 17px; font-family: "Songti SC", "Hiragino Mincho ProN", serif; letter-spacing: .06em; }
      .hlm-cite .body { padding: 14px 20px 18px; font-size: 13px; }
      .hlm-cite .lab { font-size: 12px; font-weight: 600; color: #4a433c; margin: 0 0 6px; }
      .hlm-cite .row { display: flex; flex-wrap: wrap; gap: 6px; margin-bottom: 13px; }
      .hlm-cite .tg { border: 1px solid rgba(42,35,29,.22); background: transparent; color: #6f665c; padding: 4px 11px; border-radius: 3px; font-size: 13px; cursor: pointer; font-family: inherit; }
      .hlm-cite .tg.on { background: #25211e; border-color: #25211e; color: #f7f3eb; }
      .hlm-cite .tg:disabled { opacity: .4; cursor: default; }
      .hlm-cite textarea { display: block; width: 100%; height: 190px; box-sizing: border-box; resize: vertical; padding: 11px 13px; border: 1px solid rgba(42,35,29,.22); border-radius: 4px;
        background: #f7f4ee; color: #1c1917; font: 12.8px/1.68 "SF Mono", Menlo, "PingFang SC", monospace; }
      .hlm-cite .foot { display: flex; align-items: flex-start; gap: 14px; margin-top: 12px; }
      .hlm-cite .hint { flex: 1; margin: 0; font-size: 12px; line-height: 1.65; color: #6f665c; }
      .hlm-cite .go { background: #a83228; color: #fcf9f2; border: none; padding: 9px 22px; border-radius: 4px; font-size: 14px; font-weight: 600; cursor: pointer; white-space: nowrap; font-family: inherit; }
      .hlm-cite .x { border: 1px solid rgba(42,35,29,.25); background: transparent; color: #4a433c; padding: 6px 12px; border-radius: 4px; font-size: 12.5px; cursor: pointer; font-family: inherit; }`;
    document.head.appendChild(style);
    dlg = document.createElement('dialog');
    dlg.className = 'hlm-cite';
    dlg.innerHTML = `<header><h2 data-k="title"></h2><button class="x" data-k="close" data-act="close"></button></header>
      <div class="body">
        <p class="lab" data-k="eds"></p><div class="row" data-box="eds"></div>
        <p class="lab" data-k="fmt"></p><div class="row" data-box="fmt"></div>
        <textarea readonly spellcheck="false"></textarea>
        <div class="foot"><p class="hint" data-k="hint"></p><button class="go" data-act="copy"></button></div>
      </div>`;
    document.body.appendChild(dlg);
    dlg.addEventListener('click', ev => {
      const b = ev.target.closest('button');
      if (ev.target === dlg || (b && b.dataset.act === 'close')) return dlg.close();
      if (!b) return;
      if (b.dataset.ed) { off.has(b.dataset.ed) ? off.delete(b.dataset.ed) : off.add(b.dataset.ed); store('hlmCiteOff', [...off].join(',')); refresh(); }
      if (b.dataset.fmt) { fmt = b.dataset.fmt; store('hlmCiteFmt', fmt); refresh(); }
      if (b.dataset.act === 'copy') copy(b);
    });
  }

  function copy(btn) {
    const ta = dlg.querySelector('textarea');
    const done = () => { btn.textContent = T[lang].copied; setTimeout(() => { btn.textContent = T[lang].copy; }, 1400); };
    const fallback = () => { ta.focus(); ta.select(); try { document.execCommand('copy'); done(); } catch (e) {} };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(ta.value).then(done, fallback);
    else fallback();
  }

  function refresh() {
    const t = T[lang];
    dlg.querySelectorAll('[data-k]').forEach(el => { el.textContent = t[el.dataset.k]; });
    dlg.querySelector('[data-act=copy]').textContent = t.copy;
    const hasHit = edId => results.some(r => ((r.by_edition || {})[edId] || []).length);
    dlg.querySelector('[data-box=eds]').innerHTML = Object.entries(CFG.editions).map(([edId, ed]) =>
      `<button class="tg ${!off.has(edId) && hasHit(edId) ? 'on' : ''}" data-ed="${edId}" role="switch" aria-checked="${!off.has(edId)}" ${hasHit(edId) ? '' : 'disabled'}>${ed[lang] || ed.zh}</button>`).join('');
    dlg.querySelector('[data-box=fmt]').innerHTML = ['note', 'detail', 'md', 'bib', 'key'].map(f =>
      `<button class="tg ${f === fmt ? 'on' : ''}" data-fmt="${f}">${t['f_' + f]}</button>`).join('');
    const groups = collect();
    dlg.querySelector('textarea').value = groups.length ? render(groups) : t.none;
  }

  async function open(res, lng) {
    if (!cfgPromise) throw new Error('HLMCite.init(url) 尚未调用');
    await cfgPromise;
    results = res || [];
    lang = T[lng] ? lng : 'zh';
    build();
    refresh();
    if (!dlg.open) dlg.showModal();
  }

  // 解析引用链接里的 at=版本:页:x,y,w,h（支持 ; 分隔多本）
  function parseAtList(search) {
    const raw = new URLSearchParams(search).get('at') || '';
    if (!raw) return [];
    return raw.split(';').map(part => {
      const m = /^([a-z]+):(\d+):(\d+),(\d+),(\d+),(\d+)$/.exec(part.trim());
      return m ? { ed: m[1], page: +m[2], xywh: [+m[3], +m[4], +m[5], +m[6]] } : null;
    }).filter(Boolean);
  }

  function parseAt(search) {
    return parseAtList(search)[0] || null;
  }

  window.HLMCite = { init, open, parseAt, parseAtList, _render: (res, lng, f) => { results = res; lang = lng; fmt = f; return render(collect()); } };
})();
