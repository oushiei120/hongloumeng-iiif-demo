/**
 * HLM Authority Entity & Spatial-Relation Mapper (entity_mapper.js)
 * Inspired by Kiyonori Nagasaki's TEIviewer4EAJ (<persName>, <placeName>, 参照関係 & GIS):
 * - Unified disambiguated text span matcher across all workbench modules
 * - Interactive SVG Ego-Network Graph (人物・地方 参照関係図)
 * - Browseable Person (173) & Place (44) directory + universal modal inspector
 * - Cross-module postMessage / URL navigation (多版本检索 ↔ TEI 文献对读 ↔ 原貌定本 ↔ 红学抄本地图)
 */
(function (global) {
  'use strict';

  let DATA = null;
  let BY_ID = {};
  let FAM_BY_ID = {};
  let ADJ = {}; // id -> [{ otherId, label, kind, dir }]
  let FORM_INFO = {};
  let MATCH_RX = null;
  let INIT_PROMISE = null;
  let STYLED = false;
  let MODAL = null;
  let MODAL_CUR_ID = null;
  let MODAL_OPTS = {};

  function esc(s) {
    return String(s ?? '').replace(/[&<>"']/g, c => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[c]));
  }

  function ensureStyles() {
    if (STYLED) return;
    STYLED = true;
    const st = document.createElement('style');
    st.id = 'hlm-entity-styles';
    st.textContent = `
      /* Inline <persName> & <placeName> subtle underlines (for non-TEI modules) */
      .hlm-ent {
        cursor: pointer;
        border-radius: 2px;
        padding: 0 1px;
        transition: background 0.14s, color 0.14s;
      }
      .hlm-ent.is-person {
        border-bottom: 1.5px solid rgba(166, 52, 42, 0.58);
        background: rgba(166, 52, 42, 0.05);
      }
      .hlm-ent.is-person:hover {
        background: rgba(166, 52, 42, 0.16);
      }
      .hlm-ent.is-place {
        border-bottom: 1.5px dashed rgba(42, 92, 72, 0.68);
        background: rgba(42, 92, 72, 0.06);
      }
      .hlm-ent.is-place:hover {
        background: rgba(42, 92, 72, 0.18);
      }

      /* Nagasaki TEIviewer4EAJ Intra-Text LeaderLine Overlay (TEI Reader #textPane only) */
      #hlm-leader-svg {
        position: fixed;
        inset: 0;
        width: 100vw;
        height: 100vh;
        pointer-events: none;
        z-index: 920;
        overflow: hidden;
      }
      @keyframes hlmDashFlow {
        to { stroke-dashoffset: -18; }
      }
      .hlm-ll-coref {
        stroke-dasharray: 5 3;
        animation: hlmDashFlow 0.9s linear infinite;
      }
      .hlm-ll-offscreen {
        stroke-dasharray: 4 3;
        animation: hlmDashFlow 0.75s linear infinite;
      }
      #hlm-leader-badges {
        position: fixed;
        inset: 0;
        pointer-events: none;
        z-index: 921;
      }
      .hlm-off-badge {
        position: fixed;
        transform: translate(-50%, -50%);
        background: rgba(25, 22, 19, 0.86);
        color: #f7f2e7;
        border: 1px solid rgba(255, 245, 228, 0.24);
        border-radius: 999px;
        padding: 2px 8px;
        font-size: 10.5px;
        font-family: "Noto Sans SC", -apple-system, sans-serif;
        white-space: nowrap;
        box-shadow: 0 2px 8px rgba(0, 0, 0, 0.20);
      }

      /* Nagasaki-style Reference Card & Ego-Network */
      .hlm-ref-card {
        background: #fcfaf5;
        border: 1px solid rgba(42, 35, 28, 0.14);
        border-radius: 7px;
        padding: 12px 14px;
        color: #1f1b18;
        font-family: "Noto Sans SC", "Source Han Sans CN", -apple-system, sans-serif;
      }
      .hlm-ref-top {
        display: flex; align-items: flex-start; justify-content: space-between; gap: 8px;
        margin-bottom: 6px;
      }
      .hlm-ref-title {
        display: flex; align-items: center; gap: 7px; flex-wrap: wrap;
      }
      .hlm-ref-name {
        font-family: "Source Han Serif TC", "Source Han Serif SC", "Noto Serif CJK SC", serif;
        font-size: 16.5px; font-weight: 700; color: #191614; letter-spacing: 0.04em;
      }
      .hlm-ref-badge {
        font-size: 10.5px; font-weight: 600; padding: 1px 7px; border-radius: 999px;
        color: #fff; background: #a6342a;
      }
      .hlm-ref-badge.is-place { background: #2b5c48; }
      .hlm-ref-id {
        font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
        font-size: 10.5px; color: #7a7065; background: rgba(0,0,0,0.045);
        padding: 1px 5px; border-radius: 3px;
      }
      .hlm-ref-summary {
        font-size: 12px; line-height: 1.62; color: #474039; margin: 4px 0 6px;
      }
      .hlm-ref-meta {
        font-size: 11.5px; line-height: 1.55; color: #695f55; margin-bottom: 8px;
      }
      .hlm-ref-meta strong { color: #3a332c; font-weight: 600; }

      .hlm-ego-wrap {
        background: #f6f2e8;
        border: 1px solid rgba(42, 35, 28, 0.10);
        border-radius: 6px;
        margin: 8px 0;
        position: relative;
        overflow: hidden;
      }
      .hlm-ego-caption {
        position: absolute; top: 6px; left: 9px;
        font-size: 10.5px; color: #786e62; letter-spacing: 0.04em;
        pointer-events: none;
      }
      .hlm-ego-svg {
        width: 100%; height: 196px; display: block;
      }
      .hlm-ego-node { cursor: pointer; }
      .hlm-ego-node circle, .hlm-ego-node rect {
        transition: transform 0.15s, stroke-width 0.15s;
      }
      .hlm-ego-node:hover text { font-weight: 700; }

      .hlm-ref-actions {
        display: flex; align-items: center; gap: 6px; flex-wrap: wrap; margin-top: 8px;
      }
      .hlm-ref-btn {
        border: 1px solid rgba(166, 52, 42, 0.36);
        background: #fffdf9;
        color: #9e2a22;
        font-size: 11.5px;
        font-weight: 500;
        padding: 4px 9px;
        border-radius: 4px;
        cursor: pointer;
        transition: all 0.15s;
      }
      .hlm-ref-btn:hover { background: #a6342a; color: #fff; border-color: #a6342a; }
      .hlm-ref-btn.is-green {
        border-color: rgba(43, 92, 72, 0.40);
        color: #265442;
      }
      .hlm-ref-btn.is-green:hover { background: #2b5c48; color: #fff; border-color: #2b5c48; }

      /* Browseable Directory Panel */
      .hlm-dir-wrap {
        display: flex; flex-direction: column; height: 100%; min-height: 0;
        font-family: "Noto Sans SC", -apple-system, sans-serif;
      }
      .hlm-dir-controls {
        padding: 10px 14px; background: #fcfbf8; border-bottom: 1px solid rgba(42,35,28,0.11);
        display: flex; flex-direction: column; gap: 8px; flex-shrink: 0;
      }
      .hlm-dir-toprow { display: flex; gap: 6px; align-items: center; }
      .hlm-dir-seg {
        display: inline-flex; background: #efe9dc; border-radius: 5px; padding: 2px; gap: 2px;
      }
      .hlm-dir-seg button {
        border: none; background: transparent; color: #5f564c; font-size: 12px;
        padding: 4px 10px; border-radius: 4px; cursor: pointer;
      }
      .hlm-dir-seg button.on { background: #fff; color: #1c1917; font-weight: 600; box-shadow: 0 1px 3px rgba(0,0,0,0.06); }
      .hlm-dir-search {
        flex: 1; min-width: 0; border: 1px solid rgba(42,35,28,0.16); border-radius: 4px;
        padding: 5px 8px; font-size: 12px; background: #fff; color: #1c1917; outline: none;
      }
      .hlm-dir-search:focus { border-color: #a6342a; }
      .hlm-dir-subfilters { display: flex; gap: 4px; flex-wrap: wrap; }
      .hlm-sub-pill {
        border: 1px solid rgba(42,35,28,0.13); background: #f7f3ea; color: #5b5248;
        font-size: 11px; padding: 2px 8px; border-radius: 999px; cursor: pointer;
      }
      .hlm-sub-pill.on { background: #1c1917; color: #fff; border-color: #1c1917; }
      .hlm-dir-body {
        flex: 1; overflow-y: auto; padding: 10px 14px 18px; display: flex; flex-direction: column; gap: 10px; min-height: 0;
      }
      .hlm-dir-chips {
        display: flex; flex-wrap: wrap; gap: 6px;
      }
      .hlm-dir-chip {
        border: 1px solid rgba(42,35,28,0.14); background: #fffdf9; color: #26211d;
        border-radius: 5px; padding: 4px 8px; font-size: 12px; cursor: pointer;
        display: inline-flex; align-items: center; gap: 5px; transition: all 0.14s;
      }
      .hlm-dir-chip:hover { border-color: #a6342a; color: #a6342a; }
      .hlm-dir-chip.active { background: #a6342a; color: #fff; border-color: #a6342a; }
      .hlm-dir-chip.is-place:hover { border-color: #2b5c48; color: #2b5c48; }
      .hlm-dir-chip.is-place.active { background: #2b5c48; color: #fff; border-color: #2b5c48; }
      .hlm-dir-chip small { font-size: 10px; opacity: 0.72; }

      /* Universal Modal Dialog */
      dialog.hlm-ent-modal {
        border: 1px solid rgba(42, 35, 28, 0.22);
        border-radius: 10px;
        padding: 0;
        width: min(560px, 94vw);
        max-height: 86vh;
        background: #fcfaf5;
        color: #1c1917;
        box-shadow: 0 22px 58px rgba(0, 0, 0, 0.34);
      }
      dialog.hlm-ent-modal::backdrop { background: rgba(16, 14, 12, 0.45); backdrop-filter: blur(2px); }
      .hlm-ent-modal-hd {
        display: flex; align-items: center; justify-content: space-between;
        padding: 11px 15px; background: #191614; color: #f2ece1;
        font-size: 13px; font-weight: 600; letter-spacing: 0.04em;
      }
      .hlm-ent-modal-x {
        border: none; background: transparent; color: #bfb5a8; font-size: 16px;
        cursor: pointer; padding: 2px 6px; line-height: 1;
      }
      .hlm-ent-modal-x:hover { color: #fff; }
      .hlm-ent-modal-bd { padding: 12px 14px 14px; overflow-y: auto; max-height: calc(86vh - 46px); }
    `;
    document.head.appendChild(st);
  }

  async function init(url = './data/authority_entities.json') {
    ensureStyles();
    if (DATA) return DATA;
    if (INIT_PROMISE) return INIT_PROMISE;

    INIT_PROMISE = fetch(url)
      .then(r => r.ok ? r.json() : null)
      .then(d => {
        if (!d) return null;
        DATA = d;
        BY_ID = {};
        FAM_BY_ID = {};
        ADJ = {};
        FORM_INFO = {};

        (d.families || []).forEach(f => { FAM_BY_ID[f.id] = f; });
        const all = [...(d.people || []), ...(d.places || [])];
        all.forEach(ent => {
          BY_ID[ent.id] = ent;
          ADJ[ent.id] = [];
          const guards = ent.context_guards || {};
          (ent.auto_tei_forms || []).forEach(f => {
            if (!FORM_INFO[f]) {
              FORM_INFO[f] = { id: ent.id, kind: ent.kind, guard: guards[f] || null };
            }
          });
        });

        const seenPair = new Set();
        (d.relations || []).forEach(rel => {
          if (BY_ID[rel.a] && BY_ID[rel.b] && rel.a !== rel.b) {
            const pairKey = rel.a < rel.b ? `${rel.a}|${rel.b}` : `${rel.b}|${rel.a}`;
            if (seenPair.has(pairKey)) return;
            seenPair.add(pairKey);
            ADJ[rel.a].push({ otherId: rel.b, label: rel.label, kind: rel.kind || 'social', dir: 'out' });
            ADJ[rel.b].push({ otherId: rel.a, label: rel.label, kind: rel.kind || 'social', dir: 'in' });
          }
        });

        const sortedForms = Object.keys(FORM_INFO).sort((a, b) => b.length - a.length || a.localeCompare(b));
        if (sortedForms.length) {
          const escaped = sortedForms.map(s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
          MATCH_RX = new RegExp(escaped.join('|'), 'g');
        }
        return DATA;
      })
      .catch(() => null);

    return INIT_PROMISE;
  }

  function get(id) {
    if (!id) return null;
    const clean = String(id).replace(/^#/, '');
    return BY_ID[clean] || null;
  }

  function lookupByQuery(q) {
    if (!DATA || !q) return null;
    const key = String(q).trim().replace(/[，。、；：？！“”‘’《》〈〉（）\s]/g, '');
    const eid = (DATA.alias_lookup || {})[key];
    return eid ? BY_ID[eid] : null;
  }

  function findSpans(txt) {
    if (!MATCH_RX || !txt) return [];
    MATCH_RX.lastIndex = 0;
    const spans = [];
    let m;
    while ((m = MATCH_RX.exec(txt)) !== null) {
      const s = m.index;
      const surf = m[0];
      const e = s + surf.length;
      const info = FORM_INFO[surf];
      if (!info) continue;
      const g = info.guard;
      if (g) {
        const before = txt.slice(Math.max(0, s - 3), s);
        const after = txt.slice(e, Math.min(txt.length, e + 3));
        if (g.not_before && g.not_before.some(nb => before.endsWith(nb))) continue;
        if (g.not_after && g.not_after.some(na => after.startsWith(na))) continue;
      }
      spans.push({ start: s, end: e, surface: surf, id: info.id, kind: info.kind });
    }
    return spans;
  }

  function annotatePlainText(txt, clickFnName = 'HLMEntity.openModal') {
    const spans = findSpans(txt);
    if (!spans.length) return esc(txt);
    let out = '';
    let pos = 0;
    for (const sp of spans) {
      if (sp.start > pos) out += esc(txt.slice(pos, sp.start));
      const cls = sp.kind === 'place' ? 'is-place' : 'is-person';
      const ent = BY_ID[sp.id];
      const tip = ent ? `${ent.name} (#${ent.id}) — 点击查看参照关系与空间映射` : sp.id;
      out += `<span class="hlm-ent ${cls}" data-eid="${esc(sp.id)}" title="${esc(tip)}" onclick="event.stopPropagation();${clickFnName}('${esc(sp.id)}')">${esc(sp.surface)}</span>`;
      pos = sp.end;
    }
    if (pos < txt.length) out += esc(txt.slice(pos));
    return out;
  }

  /* ==================== NAGASAKI-STYLE EGO-NETWORK SVG (参照関係図) ==================== */
  function renderEgoGraphSvg(entId, pivotJsExpr) {
    const center = BY_ID[entId];
    if (!center) return '';
    const edges = (ADJ[entId] || []).slice(0, 9);
    if (!edges.length) return '';

    const W = 460, H = 196, cx = W / 2, cy = H / 2 + 4;
    const rx = 158, ry = 68;

    let linesSvg = '';
    let nodesSvg = '';

    edges.forEach((edge, i) => {
      const other = BY_ID[edge.otherId];
      if (!other) return;
      const ang = -Math.PI / 2 + (i / edges.length) * Math.PI * 2;
      const nx = cx + Math.cos(ang) * rx;
      const ny = cy + Math.sin(ang) * ry;
      const mx = cx + Math.cos(ang) * (rx * 0.50);
      const my = cy + Math.sin(ang) * (ry * 0.50);

      const isSpatial = edge.kind === 'spatial' || other.kind === 'place';
      const stroke = isSpatial ? '#2b5c48' : 'rgba(158, 42, 34, 0.42)';
      const dash = isSpatial ? 'stroke-dasharray="3.5,2.5"' : '';

      linesSvg += `
        <line x1="${cx}" y1="${cy}" x2="${nx.toFixed(1)}" y2="${ny.toFixed(1)}" stroke="${stroke}" stroke-width="1.25" ${dash}/>
        <rect x="${(mx - 19).toFixed(1)}" y="${(my - 7.5).toFixed(1)}" width="38" height="15" rx="3" fill="#f6f2e8" opacity="0.92"/>
        <text x="${mx.toFixed(1)}" y="${(my + 3.5).toFixed(1)}" text-anchor="middle" font-size="9.5" fill="#6b6156">${esc(edge.label)}</text>
      `;

      const nodeFill = other.kind === 'place' ? '#e7f0ec' : '#fffdf9';
      const nodeStroke = other.kind === 'place' ? '#2b5c48' : (FAM_BY_ID[other.family]?.color || '#9e2a22');
      const clickAttr = pivotJsExpr ? `onclick="${pivotJsExpr.replace('__ID__', esc(other.id))}"` : '';

      nodesSvg += `
        <g class="hlm-ego-node" ${clickAttr}>
          <rect x="${(nx - 32).toFixed(1)}" y="${(ny - 11.5).toFixed(1)}" width="64" height="23" rx="11.5" fill="${nodeFill}" stroke="${nodeStroke}" stroke-width="1.35"/>
          <text x="${nx.toFixed(1)}" y="${(ny + 4).toFixed(1)}" text-anchor="middle" font-size="11" fill="#1f1b18">${esc(other.name)}</text>
        </g>
      `;
    });

    const cFill = center.kind === 'place' ? '#2b5c48' : (FAM_BY_ID[center.family]?.color || '#a6342a');
    const centerSvg = `
      <g>
        <rect x="${cx - 38}" y="${cy - 14}" width="76" height="28" rx="14" fill="${cFill}" stroke="#fff" stroke-width="2"/>
        <text x="${cx}" y="${cy + 4.5}" text-anchor="middle" font-size="12.5" font-weight="700" fill="#fff">${esc(center.name)}</text>
      </g>
    `;

    return `
      <div class="hlm-ego-wrap">
        <span class="hlm-ego-caption">参照関係図（点击周边节点切换实体）</span>
        <svg class="hlm-ego-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(center.name)}参照关系图">
          ${linesSvg}
          ${nodesSvg}
          ${centerSvg}
        </svg>
      </div>
    `;
  }

  /* ==================== CROSS-MODULE NAVIGATION HELPERS ==================== */
  function jumpToSearch(entityId) {
    const ent = get(entityId);
    if (!ent) return;
    if (MODAL && MODAL.open) MODAL.close();
    if (window.parent !== window) {
      window.parent.postMessage({ type: 'runEntitySearch', q: ent.name, expandAliases: true }, '*');
    } else if (typeof window.runEntitySearchDirect === 'function') {
      window.runEntitySearchDirect(ent.name, true);
    } else {
      location.href = `./index.html?tab=search&q=${encodeURIComponent(ent.name)}&alias=1`;
    }
  }

  function jumpToGarden(siteId) {
    if (!siteId) return;
    if (MODAL && MODAL.open) MODAL.close();
    if (window.parent !== window) {
      window.parent.postMessage({ type: 'openGardenPlace', site_id: siteId }, '*');
    } else if (typeof window.selectGardenSite === 'function') {
      window.switchMapMode('garden');
      window.selectGardenSite(siteId);
    } else {
      location.href = `./index.html?tab=map&garden=${encodeURIComponent(siteId)}`;
    }
  }

  function jumpToMacroGeo(placeId) {
    if (!placeId) return;
    if (MODAL && MODAL.open) MODAL.close();
    if (window.parent !== window) {
      window.parent.postMessage({ type: 'openMacroPlace', place_id: placeId }, '*');
    } else if (typeof window.selectMacroPlace === 'function') {
      window.switchMapMode('macro');
      window.selectMacroPlace(placeId);
    } else {
      location.href = `./index.html?tab=map&macro=${encodeURIComponent(placeId)}`;
    }
  }

  function jumpToTei(ch = '23') {
    const raw = String(ch || '23').trim();
    const norm = /^\d+$/.test(raw) ? raw.padStart(2, '0') : raw;
    const pubValid = ['01', '02', '03', '23', '24'];
    const target = pubValid.includes(norm) ? norm : '23';
    if (MODAL && MODAL.open) MODAL.close();
    if (window.parent !== window) {
      window.parent.postMessage({ type: 'openTeiChapter', ch: target }, '*');
    } else {
      location.href = `./index.html?tab=gengchen&ch=${encodeURIComponent(target)}`;
    }
  }

  /* ==================== RENDER NAGASAKI-STYLE REFERENCE CARD ==================== */
  function renderCardHtml(entityId, opts = {}) {
    const ent = get(entityId);
    if (!ent) return `<div style="font-size:12px;color:#786e62;">未找到该专名记录（${esc(entityId)}）</div>`;

    const isPlace = ent.kind === 'place';
    const fam = !isPlace && ent.family ? FAM_BY_ID[ent.family] : null;
    const badgeColor = isPlace ? '#2b5c48' : (fam?.color || '#a6342a');
    const badgeTxt = isPlace
      ? `地名 · ${ent.type || '书中地点'}`
      : `人物 · ${fam ? fam.name : ''}${fam && ent.role ? '·' : ''}${ent.role || '书中人物'}`;

    const aliases = (ent.search_aliases || [ent.name, ...(ent.aliases || [])]).filter(Boolean);
    const pivotExpr = opts.pivotFn || `HLMEntity.openModal('__ID__')`;
    const graphHtml = renderEgoGraphSvg(ent.id, pivotExpr);

    const gSiteId = ent.garden_site_id || null;
    const macroPlaceId = isPlace && ent.geo ? ent.id : null;
    const geoInfo = isPlace && ent.geo ? `${ent.geo.modern}（${ent.geo.lat.toFixed(2)}°N, ${ent.geo.lng.toFixed(2)}°E）` : '';
    const resInfo = !isPlace && ent.residence_name ? ent.residence_name : '';

    return `
      <div class="hlm-ref-card">
        <div class="hlm-ref-top">
          <div class="hlm-ref-title">
            <span class="hlm-ref-name">${esc(ent.name)}</span>
            <span class="hlm-ref-badge ${isPlace ? 'is-place' : ''}" style="background:${esc(badgeColor)}">${esc(badgeTxt)}</span>
            <span class="hlm-ref-id">#${esc(ent.id)}</span>
          </div>
          ${opts.headerRightHtml || ''}
        </div>
        ${ent.summary ? `<div class="hlm-ref-summary">${esc(ent.summary)}</div>` : ''}
        <div class="hlm-ref-meta">
          <div><strong>异名 / 清抄字形：</strong>${esc(aliases.join(' · ') || ent.name)}</div>
          ${resInfo ? `<div><strong>大观园居处映射：</strong>${esc(resInfo)}</div>` : ''}
          ${geoInfo ? `<div><strong>历史地理映射：</strong>${esc(geoInfo)}</div>` : ''}
        </div>
        ${graphHtml}
        ${opts.extraHtml || ''}
        <div class="hlm-ref-actions">
          <button type="button" class="hlm-ref-btn" onclick="HLMEntity.jumpToSearch('${esc(ent.id)}')">诸本含别称检索 ↗</button>
          ${gSiteId && !opts.hideGardenBtn ? `<button type="button" class="hlm-ref-btn is-green" onclick="HLMEntity.jumpToGarden('${esc(gSiteId)}')">大观园空间定位 ↗</button>` : ''}
          ${macroPlaceId && !opts.hideMacroBtn ? `<button type="button" class="hlm-ref-btn is-green" onclick="HLMEntity.jumpToMacroGeo('${esc(macroPlaceId)}')">历史地理 GIS 定位 ↗</button>` : ''}
          ${!opts.hideTeiBtn ? `<button type="button" class="hlm-ref-btn" onclick="HLMEntity.jumpToTei('${esc(opts.defaultTeiCh || '23')}')">TEI 文献对读 ↗</button>` : ''}
        </div>
      </div>
    `;
  }

  async function openModal(entityId, opts = {}) {
    await init();
    const ent = get(entityId);
    if (!ent) return;
    MODAL_CUR_ID = ent.id;
    MODAL_OPTS = opts;

    if (!MODAL) {
      MODAL = document.createElement('dialog');
      MODAL.className = 'hlm-ent-modal';
      MODAL.innerHTML = `
        <div class="hlm-ent-modal-hd">
          <span>人物・地方 参照関係（Authority &amp; Spatial Mapping）</span>
          <button type="button" class="hlm-ent-modal-x" aria-label="关闭">✕</button>
        </div>
        <div class="hlm-ent-modal-bd" id="hlmEntModalBody"></div>
      `;
      document.body.appendChild(MODAL);
      MODAL.addEventListener('click', (ev) => {
        if (ev.target === MODAL || ev.target.closest('.hlm-ent-modal-x')) MODAL.close();
      });
    }

    document.getElementById('hlmEntModalBody').innerHTML = renderCardHtml(ent.id, Object.assign({}, opts, {
      pivotFn: `HLMEntity.openModal('__ID__')`
    }));
    if (!MODAL.open) {
      if (MODAL.showModal) MODAL.showModal(); else MODAL.setAttribute('open', '');
    }
  }

  /* ==================== MOUNT BROWSEABLE DIRECTORY (FOR /search & OTHER MODULES) ==================== */
  async function mountDirectory(containerEl, opts = {}) {
    if (!containerEl) return;
    await init();
    if (!DATA) {
      containerEl.innerHTML = `<div style="padding:16px;font-size:12.5px;color:#786e62;">未能加载专名权威词表。</div>`;
      return;
    }

    const state = {
      kind: 'person', // 'person' | 'place'
      sub: 'all',
      q: '',
      selectedId: opts.initialId || 'pl-daiyu'
    };

    const uid = 'dir_' + Math.random().toString(36).slice(2, 7);
    window[uid] = {
      setKind(k) {
        state.kind = k;
        state.sub = 'all';
        state.selectedId = k === 'place' ? 'place-xiaoxiangguan' : 'pl-daiyu';
        render();
      },
      setSub(s) {
        state.sub = s;
        render();
      },
      setQ(v) {
        state.q = v.trim();
        renderListOnly();
      },
      pick(id) {
        state.selectedId = id;
        const e = get(id);
        if (e && e.kind !== state.kind) {
          state.kind = e.kind;
          state.sub = 'all';
        }
        render();
        if (typeof opts.onSelect === 'function') opts.onSelect(e);
      }
    };

    containerEl.innerHTML = `
      <div class="hlm-dir-wrap">
        <div class="hlm-dir-controls">
          <div class="hlm-dir-toprow">
            <div class="hlm-dir-seg" id="${uid}_seg"></div>
            <input type="text" class="hlm-dir-search" id="${uid}_q" placeholder="筛选人名、别称或地名…" oninput="window['${uid}'].setQ(this.value)" />
          </div>
          <div class="hlm-dir-subfilters" id="${uid}_subs"></div>
        </div>
        <div class="hlm-dir-body">
          <div id="${uid}_card"></div>
          <div class="hlm-dir-chips" id="${uid}_chips"></div>
        </div>
      </div>
    `;

    function getFilteredItems() {
      const src = state.kind === 'place' ? (DATA.places || []) : (DATA.people || []);
      return src.filter(item => {
        if (state.sub !== 'all') {
          if (state.kind === 'person') {
            if (state.sub === 'four') {
              if (!['shi', 'wang', 'xue', 'lin'].includes(item.family)) return false;
            } else if (state.sub === 'other_all') {
              if (['rong', 'ning', 'shi', 'wang', 'xue', 'lin'].includes(item.family)) return false;
            } else if (item.family !== state.sub) return false;
          } else {
            if (state.sub === 'garden' && !item.garden_site_id) return false;
            if (state.sub === 'geo' && !item.geo) return false;
            if (state.sub === 'mansion' && (item.garden_site_id || item.geo)) return false;
          }
        }
        if (state.q) {
          const hay = [item.name, item.name_trad, ...(item.aliases || []), ...(item.search_aliases || [])].join(' ');
          if (!hay.includes(state.q)) return false;
        }
        return true;
      });
    }

    function renderListOnly() {
      const items = getFilteredItems();
      const chipsEl = document.getElementById(`${uid}_chips`);
      if (!chipsEl) return;
      chipsEl.innerHTML = items.map(it => {
        const isAct = it.id === state.selectedId;
        const subTag = it.kind === 'place'
          ? (it.garden_site_id ? '园景' : (it.geo ? '地理' : '境域'))
          : (FAM_BY_ID[it.family]?.name?.replace('国府', '府') || it.role || '');
        return `<button type="button" class="hlm-dir-chip ${it.kind === 'place' ? 'is-place' : ''} ${isAct ? 'active' : ''}" onclick="window['${uid}'].pick('${esc(it.id)}')">
          <span>${esc(it.name)}</span>${subTag ? `<small>${esc(subTag)}</small>` : ''}
        </button>`;
      }).join('');
    }

    function render() {
      const segEl = document.getElementById(`${uid}_seg`);
      const subsEl = document.getElementById(`${uid}_subs`);
      const cardEl = document.getElementById(`${uid}_card`);
      if (!segEl) return;

      segEl.innerHTML = `
        <button type="button" class="${state.kind === 'person' ? 'on' : ''}" onclick="window['${uid}'].setKind('person')">人物 (${(DATA.people || []).length})</button>
        <button type="button" class="${state.kind === 'place' ? 'on' : ''}" onclick="window['${uid}'].setKind('place')">地方 (${(DATA.places || []).length})</button>
      `;

      const subs = state.kind === 'person'
        ? [
            { k: 'all', lbl: '全部' },
            { k: 'rong', lbl: '荣国府' },
            { k: 'ning', lbl: '宁国府' },
            { k: 'four', lbl: '林·史·王·薛' },
            { k: 'other_all', lbl: '诸系与方外' }
          ]
        : [
            { k: 'all', lbl: '全部地方' },
            { k: 'garden', lbl: '大观园院落 (20)' },
            { k: 'geo', lbl: '历史地理 GIS (15)' },
            { k: 'mansion', lbl: '府邸·寺观·幻境' }
          ];

      subsEl.innerHTML = subs.map(s =>
        `<button type="button" class="hlm-sub-pill ${state.sub === s.k ? 'on' : ''}" onclick="window['${uid}'].setSub('${s.k}')">${esc(s.lbl)}</button>`
      ).join('');

      if (state.selectedId) {
        cardEl.innerHTML = renderCardHtml(state.selectedId, {
          pivotFn: `window['${uid}'].pick('__ID__')`
        });
      }
      renderListOnly();
    }

    render();
  }

  /* ==================== NAGASAKI INTRA-TEXT LEADERLINES (TEI READER #textPane ONLY) ==================== */
  let TEI_PANE = null;
  let LINES_ENABLED = true;
  let LINK_BOOTED = false;
  let HOVER_EID = null;
  let HOVER_EL = null;
  let PINNED_EID = null;
  let PINNED_EL = null;
  let RAF_ID = 0;
  let LEADER_SVG = null;
  let BADGE_LAYER = null;

  function ensureLeaderLayers() {
    if (!TEI_PANE || !document.body) return false;
    if (!LEADER_SVG) {
      LEADER_SVG = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      LEADER_SVG.id = 'hlm-leader-svg';
      document.body.appendChild(LEADER_SVG);
    }
    if (!BADGE_LAYER) {
      BADGE_LAYER = document.createElement('div');
      BADGE_LAYER.id = 'hlm-leader-badges';
      document.body.appendChild(BADGE_LAYER);
    }
    return true;
  }

  function buildTeiIntraCurve(a, b) {
    const dx = b.cx - a.cx;
    const dy = b.cy - a.cy;
    const dist = Math.hypot(dx, dy);
    if (dist < 4) return null;

    // Same vertical column: gentle bow to the right side of the column
    if (Math.abs(dx) < 16) {
      const x1 = a.right;
      const y1 = a.cy;
      const x2 = b.right;
      const y2 = b.cy;
      const bow = Math.min(34, Math.max(14, Math.abs(dy) * 0.22));
      const mx = Math.max(x1, x2) + bow;
      const my = (y1 + y2) * 0.5;
      return {
        d: `M ${x1.toFixed(1)} ${y1.toFixed(1)} Q ${mx.toFixed(1)} ${my.toFixed(1)} ${x2.toFixed(1)} ${y2.toFixed(1)}`,
        x1, y1, x2, y2
      };
    }

    // Across different columns / lines: smooth Nagasaki LeaderLine S-curve between facing edges
    if (Math.abs(dx) >= Math.abs(dy) * 0.55) {
      const goRight = dx >= 0;
      const x1 = goRight ? a.right : a.left;
      const y1 = a.cy;
      const x2 = goRight ? b.left : b.right;
      const y2 = b.cy;
      const span = Math.max(28, Math.abs(x2 - x1) * 0.42);
      const dir = goRight ? 1 : -1;
      return {
        d: `M ${x1.toFixed(1)} ${y1.toFixed(1)} C ${(x1 + dir * span).toFixed(1)} ${y1.toFixed(1)}, ${(x2 - dir * span).toFixed(1)} ${y2.toFixed(1)}, ${x2.toFixed(1)} ${y2.toFixed(1)}`,
        x1, y1, x2, y2
      };
    }

    const goDown = dy >= 0;
    const x1 = a.cx;
    const y1 = goDown ? a.bottom : a.top;
    const x2 = b.cx;
    const y2 = goDown ? b.top : b.bottom;
    const span = Math.max(26, Math.abs(y2 - y1) * 0.42);
    const dir = goDown ? 1 : -1;
    return {
      d: `M ${x1.toFixed(1)} ${y1.toFixed(1)} C ${x1.toFixed(1)} ${(y1 + dir * span).toFixed(1)}, ${x2.toFixed(1)} ${(y2 - dir * span).toFixed(1)}, ${x2.toFixed(1)} ${y2.toFixed(1)}`,
      x1, y1, x2, y2
    };
  }

  function renderLeaderLinesNow() {
    RAF_ID = 0;
    if (!TEI_PANE) return;
    if (!ensureLeaderLayers()) return;

    TEI_PANE.querySelectorAll('.hlm-ent-focus').forEach(el => el.classList.remove('hlm-ent-focus'));
    const modalOpen = Boolean(MODAL && MODAL.open);
    const activeEid = (!LINES_ENABLED || modalOpen) ? null : (HOVER_EID || PINNED_EID);

    if (!activeEid) {
      LEADER_SVG.innerHTML = '';
      BADGE_LAYER.innerHTML = '';
      return;
    }

    const cRect = TEI_PANE.getBoundingClientRect();
    if (cRect.width <= 4 || cRect.height <= 4) {
      LEADER_SVG.innerHTML = '';
      BADGE_LAYER.innerHTML = '';
      return;
    }

    // Strictly query ONLY occurrences inside #textPane (never right-pane inspector or OSD image)
    const nodes = Array.from(TEI_PANE.querySelectorAll(`tei-pers[data-eid="${CSS.escape(activeEid)}"], tei-place[data-eid="${CSS.escape(activeEid)}"]`));
    nodes.forEach(el => el.classList.add('hlm-ent-focus'));

    const visible = [];
    const counts = { left: 0, right: 0, top: 0, bottom: 0 };

    for (const el of nodes) {
      const r = el.getBoundingClientRect();
      if (r.width <= 0.5 || r.height <= 0.5) continue;
      const cx = r.left + r.width * 0.5;
      const cy = r.top + r.height * 0.5;
      if (cx < cRect.left + 2) { counts.left++; continue; }
      if (cx > cRect.right - 2) { counts.right++; continue; }
      if (cy < cRect.top + 2) { counts.top++; continue; }
      if (cy > cRect.bottom - 2) { counts.bottom++; continue; }
      visible.push({
        el,
        left: r.left, top: r.top, right: r.right, bottom: r.bottom,
        cx, cy
      });
    }

    if (!visible.length) {
      LEADER_SVG.innerHTML = '';
      BADGE_LAYER.innerHTML = '';
      return;
    }

    const ent = get(activeEid);
    const isPlace = ent ? ent.kind === 'place' : false;
    const stroke = isPlace ? 'rgba(28, 122, 88, 0.82)' : 'rgba(186, 48, 38, 0.80)';
    const glow = isPlace ? 'rgba(28, 122, 88, 0.14)' : 'rgba(186, 48, 38, 0.14)';

    const prefEl = HOVER_EID ? HOVER_EL : PINNED_EL;
    const source = visible.find(v => prefEl && v.el === prefEl) || visible[0];

    const defs = `
      <defs>
        <clipPath id="hlm-tei-pane-clip">
          <rect x="${cRect.left.toFixed(1)}" y="${cRect.top.toFixed(1)}" width="${cRect.width.toFixed(1)}" height="${cRect.height.toFixed(1)}"/>
        </clipPath>
        <marker id="hlm-arr-coref" viewBox="0 0 10 10" refX="7.5" refY="5" markerWidth="5.8" markerHeight="5.8" orient="auto">
          <path d="M 0 1.5 L 8.5 5 L 0 8.5 z" fill="${stroke}"/>
        </marker>
        <marker id="hlm-arr-off" viewBox="0 0 10 10" refX="7.5" refY="5" markerWidth="5.5" markerHeight="5.5" orient="auto">
          <path d="M 0 1.5 L 8.5 5 L 0 8.5 z" fill="rgba(217, 119, 6, 0.88)"/>
        </marker>
      </defs>
    `;

    let pathsSvg = `<g clip-path="url(#hlm-tei-pane-clip)">`;

    // Connect source occurrence ONLY to other visible occurrences in #textPane
    const peers = visible.filter(v => v !== source).slice(0, 14);
    peers.forEach(peer => {
      const crv = buildTeiIntraCurve(source, peer);
      if (!crv) return;
      pathsSvg += `
        <path d="${crv.d}" fill="none" stroke="${glow}" stroke-width="4.5" stroke-linecap="round"/>
        <path class="hlm-ll-coref" d="${crv.d}" fill="none" stroke="${stroke}" stroke-width="1.65" stroke-linecap="round" marker-end="url(#hlm-arr-coref)"/>
        <circle cx="${crv.x1.toFixed(1)}" cy="${crv.y1.toFixed(1)}" r="2.8" fill="#fffdf9" stroke="${stroke}" stroke-width="1.5"/>
      `;
    });

    // Off-screen indicators strictly inside #textPane margins (Nagasaki PlaceholderLeaderLine)
    let badgesHtml = '';
    const dirDefs = [
      { k: 'right', lbl: (n) => `前文 ${n} 处 →`, tx: cRect.right - 12, ty: Math.max(cRect.top + 28, Math.min(cRect.bottom - 28, source.cy)), bx: cRect.right - 50, by: Math.max(cRect.top + 24, Math.min(cRect.bottom - 24, source.cy - 16)) },
      { k: 'left', lbl: (n) => `← 后文 ${n} 处`, tx: cRect.left + 12, ty: Math.max(cRect.top + 28, Math.min(cRect.bottom - 28, source.cy)), bx: cRect.left + 50, by: Math.max(cRect.top + 24, Math.min(cRect.bottom - 24, source.cy - 16)) },
      { k: 'top', lbl: (n) => `↑ 上文 ${n} 处`, tx: Math.max(cRect.left + 44, Math.min(cRect.right - 44, source.cx)), ty: cRect.top + 12, bx: Math.max(cRect.left + 58, Math.min(cRect.right - 58, source.cx)), by: cRect.top + 28 },
      { k: 'bottom', lbl: (n) => `↓ 下文 ${n} 处`, tx: Math.max(cRect.left + 44, Math.min(cRect.right - 44, source.cx)), ty: cRect.bottom - 12, bx: Math.max(cRect.left + 58, Math.min(cRect.right - 58, source.cx)), by: cRect.bottom - 28 },
    ];
    dirDefs.forEach(dd => {
      const n = counts[dd.k];
      if (!n) return;
      pathsSvg += `<line class="hlm-ll-offscreen" x1="${source.cx.toFixed(1)}" y1="${source.cy.toFixed(1)}" x2="${dd.tx.toFixed(1)}" y2="${dd.ty.toFixed(1)}" stroke="rgba(217, 119, 6, 0.78)" stroke-width="1.45" marker-end="url(#hlm-arr-off)"/>`;
      badgesHtml += `<div class="hlm-off-badge" style="left:${dd.bx.toFixed(1)}px;top:${dd.by.toFixed(1)}px;">${esc(dd.lbl(n))}</div>`;
    });

    pathsSvg += `</g>`;
    LEADER_SVG.innerHTML = defs + pathsSvg;
    BADGE_LAYER.innerHTML = badgesHtml;
  }

  function scheduleLinesRender() {
    if (!TEI_PANE) return;
    if (!RAF_ID) {
      RAF_ID = window.requestAnimationFrame(renderLeaderLinesNow);
    }
  }

  function pinEntity(eid, anchorEl = null) {
    if (!TEI_PANE) return;
    if (!eid) {
      clearPin();
      return;
    }
    PINNED_EID = String(eid).replace(/^#/, '');
    PINNED_EL = (anchorEl && TEI_PANE.contains(anchorEl)) ? anchorEl : null;
    scheduleLinesRender();
  }

  function clearPin() {
    PINNED_EID = null;
    PINNED_EL = null;
    scheduleLinesRender();
  }

  function setLinesEnabled(flag) {
    LINES_ENABLED = typeof flag === 'boolean' ? flag : !LINES_ENABLED;
    scheduleLinesRender();
    return LINES_ENABLED;
  }

  function enableTeiTextLines(textPaneEl) {
    if (!textPaneEl) return;
    TEI_PANE = textPaneEl;
    ensureStyles();
    if (LINK_BOOTED) return;
    LINK_BOOTED = true;

    TEI_PANE.addEventListener('mouseover', (ev) => {
      const t = ev.target && ev.target.closest ? ev.target.closest('tei-pers[data-eid], tei-place[data-eid]') : null;
      if (!t) return;
      const eid = t.getAttribute('data-eid');
      if (!eid) return;
      HOVER_EID = eid;
      HOVER_EL = t;
      scheduleLinesRender();
    });

    TEI_PANE.addEventListener('mouseout', (ev) => {
      const t = ev.target && ev.target.closest ? ev.target.closest('tei-pers[data-eid], tei-place[data-eid]') : null;
      if (!t) return;
      const rel = ev.relatedTarget && ev.relatedTarget.closest ? ev.relatedTarget.closest('tei-pers[data-eid], tei-place[data-eid]') : null;
      if (rel && rel.getAttribute('data-eid') === HOVER_EID) {
        HOVER_EL = rel;
        return;
      }
      HOVER_EID = null;
      HOVER_EL = null;
      scheduleLinesRender();
    });

    TEI_PANE.addEventListener('scroll', scheduleLinesRender, { passive: true });
    window.addEventListener('resize', scheduleLinesRender);
    document.addEventListener('keydown', (ev) => {
      if (ev.key === 'Escape' && PINNED_EID) {
        clearPin();
      }
    });
  }

  global.HLMEntity = {
    init,
    get,
    allData: () => DATA,
    lookupByQuery,
    findSpans,
    annotatePlainText,
    renderEgoGraphSvg,
    renderCardHtml,
    openModal,
    mountDirectory,
    enableTeiTextLines,
    pinEntity,
    clearPin,
    setLinesEnabled,
    areLinesEnabled: () => LINES_ENABLED,
    refreshLines: scheduleLinesRender,
    jumpToSearch,
    jumpToGarden,
    jumpToMacroGeo,
    jumpToTei
  };
})(window);
