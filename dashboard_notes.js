/**
 * Hokkaido + Tokyo 2027 - Module 6 UI Renderer
 * Trip Notes & Saved Link Inbox (TikTok, Instagram, YouTube, Maps, Tabelog & Quick Memos)
 * Persisted privately in Master Settings (savedNotesJSON -> Google Sheet Settings tab).
 * Never exposed to Parents View.
 */
(function (global) {
  'use strict';

  function formatShortDate(isoStr) {
    if (!isoStr) return '';
    const d = new Date(isoStr);
    if (Number.isNaN(d.getTime())) return String(isoStr).slice(0, 10);
    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    return `${months[d.getMonth()]} ${d.getDate()}`;
  }

  function linkifySafeText(raw, C) {
    const str = String(raw || '');
    if (!str) return '';
    const urlRe = /(https?:\/\/[^\s<>"']+)/gi;
    const parts = str.split(urlRe);
    return parts.map((part, idx) => {
      if (idx % 2 === 1) {
        const cleaned = part.replace(/[.,;:!?)\]}'"»]+$/, '');
        const trailing = part.slice(cleaned.length);
        if (C.isSafeHttpUrl(cleaned)) {
          return `<a href="${C.escHtml(cleaned)}" target="_blank" rel="noopener" class="text-pine underline break-all hover:opacity-80">${C.escHtml(cleaned)}</a>${C.escHtml(trailing)}`;
        }
      }
      return C.escHtml(part).replace(/\n/g, '<br>');
    }).join('');
  }

  function buildDisplayTitle(item, src) {
    if (item.title) return item.title;
    if (item.url) {
      if (src.key === 'tiktok') return 'Saved TikTok video';
      if (src.key === 'instagram') return 'Saved Instagram post';
      if (src.key === 'youtube') return 'Saved YouTube video';
      if (src.key === 'maps') return 'Saved Google Maps spot';
      if (src.key === 'tabelog') return 'Saved Tabelog restaurant';
      if (src.key === 'xhs') return 'Saved Xiaohongshu post';
      return src.label ? `Saved link (${src.label})` : 'Saved link';
    }
    if (item.note) {
      const firstLine = item.note.split('\n')[0].trim();
      return firstLine.length > 80 ? firstLine.slice(0, 77) + '...' : firstLine;
    }
    return 'Untitled note';
  }

  function formatCompactUrl(url) {
    if (!url) return '';
    try {
      const u = new URL(url);
      const path = (u.pathname === '/' ? '' : u.pathname) + (u.search || '');
      const compact = u.hostname.replace(/^www\./i, '') + path;
      return compact.length > 68 ? compact.slice(0, 65) + '...' : compact;
    } catch (_) {
      return url.length > 68 ? url.slice(0, 65) + '...' : url;
    }
  }

  function getFilteredNotes(app) {
    const C = global.TripDashboardCore;
    const notes = C.parseSavedNotes(app.state.settings);
    const statusFilter = app.ui.notesStatusFilter || 'open';
    const tagFilter = app.ui.notesTagFilter || 'All';
    const query = String(app.ui.notesSearchQuery || '').trim().toLowerCase();

    const filtered = notes.filter((n) => {
      if (statusFilter === 'open' && n.status === 'done') return false;
      if (statusFilter === 'done' && n.status !== 'done') return false;
      if (tagFilter !== 'All' && n.tag !== tagFilter) return false;
      if (query) {
        const src = C.detectNoteSource(n.url);
        const hay = `${n.title} ${n.note} ${n.url} ${n.tag} ${src.label}`.toLowerCase();
        if (!hay.includes(query)) return false;
      }
      return true;
    });

    filtered.sort((a, b) => {
      if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
      if (statusFilter === 'all' && a.status !== b.status) return a.status === 'open' ? -1 : 1;
      return String(b.createdAt || '').localeCompare(String(a.createdAt || ''));
    });

    return { all: notes, filtered };
  }

  function renderNotesListHtml(app) {
    const C = global.TripDashboardCore;
    const { all, filtered } = getFilteredNotes(app);
    const statusFilter = app.ui.notesStatusFilter || 'open';
    const tagFilter = app.ui.notesTagFilter || 'All';
    const query = String(app.ui.notesSearchQuery || '').trim();

    if (all.length === 0) {
      return `
        <div class="rounded-2xl bg-white border border-dashed border-stoneLine p-8 text-center space-y-2.5">
          <div class="text-2xl" aria-hidden="true">📌</div>
          <div class="font-serif text-lg font-medium text-ink">Your trip inbox is empty</div>
          <p class="text-xs sm:text-sm text-inkSoft max-w-md mx-auto leading-relaxed">
            Paste a TikTok, Instagram reel, YouTube link, Google Maps pin, or quick note above. Everything syncs privately to your Master Google Sheet so you can dump links on your phone and review them later on desktop.
          </p>
        </div>
      `;
    }

    if (filtered.length === 0) {
      return `
        <div class="rounded-2xl bg-white border border-stoneLine p-6 text-center space-y-2">
          <div class="text-sm font-semibold text-ink">No matching notes in this view</div>
          <p class="text-xs text-inkSoft">
            ${statusFilter === 'open' && !query && tagFilter === 'All'
              ? 'All saved links have been checked off! Switch to "Checked" or "All" to view past items.'
              : 'Try clearing your search or switching the status or tag filter.'}
          </p>
          <div class="pt-1">
            <button type="button" data-action="reset-notes-filters" class="px-3 py-1.5 rounded-full text-xs font-semibold bg-sand hover:bg-stoneLine/70 text-ink cursor-pointer">
              Show All Saved Items
            </button>
          </div>
        </div>
      `;
    }

    return `
      <div class="space-y-2.5">
        ${filtered.map((item) => {
          const isDone = item.status === 'done';
          const src = C.detectNoteSource(item.url);
          const displayTitle = buildDisplayTitle(item, src);
          const compactUrl = formatCompactUrl(item.url);
          const dateLabel = formatShortDate(item.createdAt);
          const showNoteBody = item.note && item.note !== displayTitle;

          return `
            <article class="rounded-2xl bg-white border ${item.pinned && !isDone ? 'border-amberWarm-border bg-amberWarm-light/20' : (isDone ? 'border-pine-border bg-pine-light/15' : 'border-stoneLine')} p-4 transition-colors">
              <div class="flex items-start justify-between gap-3">
                <div class="flex items-start gap-3 min-w-0 flex-1">
                  <input
                    type="checkbox"
                    data-action="toggle-note-done"
                    data-id="${C.escHtml(item.id)}"
                    ${isDone ? 'checked' : ''}
                    aria-label="Mark checked: ${C.escHtml(displayTitle)}"
                    class="mt-1 w-4 h-4 accent-[#2E5A47] cursor-pointer shrink-0"
                  />
                  <div class="min-w-0 flex-1 space-y-1">
                    <div class="flex flex-wrap items-center gap-1.5 text-[10.5px]">
                      <span class="px-2 py-0.5 rounded-full font-semibold ${src.cls}">${C.escHtml(src.label)}</span>
                      <span class="px-2 py-0.5 rounded-full bg-sand text-inkSoft font-medium border border-stoneLine/80">${C.escHtml(item.tag)}</span>
                      ${item.pinned ? '<span class="px-2 py-0.5 rounded-full bg-amberWarm-light text-amberWarm border border-amberWarm-border font-semibold">Pinned</span>' : ''}
                      ${dateLabel ? `<span class="text-inkMuted">${C.escHtml(dateLabel)}</span>` : ''}
                    </div>

                    <div class="text-sm sm:text-[15px] font-semibold leading-snug ${isDone ? 'line-through text-inkMuted' : 'text-ink'}">
                      ${item.url
                        ? `<a href="${C.escHtml(item.url)}" target="_blank" rel="noopener" class="hover:text-pine hover:underline break-words">${C.escHtml(displayTitle)}</a>`
                        : `<span class="break-words">${C.escHtml(displayTitle)}</span>`}
                    </div>

                    ${showNoteBody ? `
                      <p class="text-xs sm:text-[13px] text-inkSoft leading-relaxed break-words">${linkifySafeText(item.note, C)}</p>
                    ` : ''}

                    ${item.url ? `
                      <div class="flex flex-wrap items-center gap-2 pt-0.5 text-[11px] text-inkMuted">
                        <a href="${C.escHtml(item.url)}" target="_blank" rel="noopener" class="font-mono hover:text-pine truncate max-w-full" title="${C.escHtml(item.url)}">${C.escHtml(compactUrl)}</a>
                        <button type="button" data-action="copy-text" data-text="${C.escHtml(item.url)}" class="text-[10.5px] font-semibold text-inkSoft hover:text-ink px-1.5 py-0.5 rounded bg-sand/70 cursor-pointer shrink-0">Copy URL</button>
                      </div>
                    ` : ''}
                  </div>
                </div>

                <div class="flex flex-wrap sm:flex-nowrap items-center justify-end gap-1.5 shrink-0">
                  ${item.url ? `
                    <a href="${C.escHtml(item.url)}" target="_blank" rel="noopener" class="px-2.5 py-1.5 rounded-xl text-xs font-semibold bg-pine text-white hover:bg-pine-dark whitespace-nowrap">
                      Open ↗
                    </a>
                  ` : ''}
                  <button
                    type="button"
                    data-action="toggle-note-pin"
                    data-id="${C.escHtml(item.id)}"
                    title="${item.pinned ? 'Unpin note' : 'Pin to top'}"
                    class="px-2 py-1.5 rounded-xl text-xs font-medium border cursor-pointer transition-colors ${item.pinned ? 'bg-amberWarm-light text-amberWarm border-amberWarm-border' : 'bg-paper text-inkSoft border-stoneLine hover:bg-sand'}"
                  >
                    ${item.pinned ? 'Pinned' : 'Pin'}
                  </button>
                  <button
                    type="button"
                    data-action="edit-note"
                    data-id="${C.escHtml(item.id)}"
                    class="px-2.5 py-1.5 rounded-xl text-xs font-medium bg-paper border border-stoneLine text-inkSoft hover:text-ink hover:bg-sand cursor-pointer"
                  >
                    Edit
                  </button>
                  <button
                    type="button"
                    data-action="delete-note"
                    data-id="${C.escHtml(item.id)}"
                    title="Delete note"
                    aria-label="Delete note"
                    class="px-2 py-1.5 rounded-xl text-xs font-medium text-inkMuted hover:text-maple hover:bg-maple/10 cursor-pointer"
                  >
                    ✕
                  </button>
                </div>
              </div>
            </article>
          `;
        }).join('')}
      </div>
    `;
  }

  function renderNotesModule(container, app) {
    const C = global.TripDashboardCore;
    const allNotes = C.parseSavedNotes(app.state.settings);
    const openCount = allNotes.filter((n) => n.status !== 'done').length;
    const doneCount = allNotes.length - openCount;
    const statusFilter = app.ui.notesStatusFilter || 'open';
    const tagFilter = app.ui.notesTagFilter || 'All';
    const searchQuery = app.ui.notesSearchQuery || '';
    const draftTag = app.ui.notesDraftTag || 'General';

    const tagCounts = {};
    allNotes.forEach((n) => {
      tagCounts[n.tag] = (tagCounts[n.tag] || 0) + 1;
    });

    container.innerHTML = `
      <div class="space-y-6">
        <!-- Header -->
        <div class="flex flex-col md:flex-row md:items-end justify-between gap-3">
          <div>
            <p class="text-[11px] uppercase tracking-[0.14em] font-semibold text-maple">Module 6 · Private Scratchpad &amp; Link Inbox</p>
            <h2 class="font-serif text-2xl sm:text-3xl font-medium text-ink mt-1">Trip Notes &amp; Saved Links</h2>
            <p class="text-sm text-inkSoft mt-1">
              Dump TikTok, Instagram, YouTube, Google Maps, Tabelog links, or quick reminders to check later. Syncs privately to your Master Google Sheet (never shown on Parents View).
            </p>
          </div>
          <div class="flex flex-wrap items-center gap-2 text-xs shrink-0">
            <span class="px-3 py-1 rounded-full bg-amberWarm-light text-amberWarm border border-amberWarm-border font-semibold tabular-nums">${openCount} to check</span>
            <span class="px-3 py-1 rounded-full bg-pine-light text-pine border border-pine-border font-semibold tabular-nums">${doneCount} checked</span>
          </div>
        </div>

        <!-- Quick Dump Box -->
        <form id="quick-note-form" class="rounded-3xl bg-white border border-stoneLine p-4 sm:p-5 shadow-xs space-y-3">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <div class="text-xs font-semibold text-ink uppercase tracking-wider">Quick Save Link or Note</div>
            <div class="text-[11px] text-inkMuted">Paste a TikTok / reel link directly (or link + caption together)</div>
          </div>

          <div class="flex flex-col sm:flex-row gap-2.5">
            <input
              type="text"
              name="quickInput"
              autocomplete="off"
              placeholder="Paste link (e.g. https://vt.tiktok.com/...) or type a quick note..."
              class="flex-1 px-3.5 py-2.5 rounded-xl bg-paper border border-stoneLine text-sm text-ink placeholder:text-inkMuted focus:outline-none focus:border-pine"
              required
            />
            <button
              type="submit"
              class="px-5 py-2.5 rounded-xl bg-pine hover:bg-pine-dark text-white text-xs sm:text-sm font-semibold whitespace-nowrap cursor-pointer transition-colors"
            >
              + Save Note
            </button>
          </div>

          <div class="grid grid-cols-1 sm:grid-cols-12 gap-2.5 text-xs">
            <div class="sm:col-span-5">
              <input
                type="text"
                name="title"
                autocomplete="off"
                placeholder="Short label (optional, e.g. Uni don spot in Hakodate)"
                class="w-full px-3 py-2 rounded-xl bg-paper border border-stoneLine text-ink placeholder:text-inkMuted focus:outline-none focus:border-pine"
              />
            </div>
            <div class="sm:col-span-3">
              <select
                name="tag"
                aria-label="Category tag"
                class="w-full px-3 py-2 rounded-xl bg-paper border border-stoneLine text-ink font-medium focus:outline-none focus:border-pine"
              >
                ${C.NOTE_TAGS.map((tg) => `<option value="${C.escHtml(tg)}" ${draftTag === tg ? 'selected' : ''}>Tag: ${C.escHtml(tg)}</option>`).join('')}
              </select>
            </div>
            <div class="sm:col-span-4">
              <input
                type="text"
                name="memo"
                autocomplete="off"
                placeholder="Extra memo (optional, e.g. book 1 month ahead)"
                class="w-full px-3 py-2 rounded-xl bg-paper border border-stoneLine text-ink placeholder:text-inkMuted focus:outline-none focus:border-pine"
              />
            </div>
          </div>
        </form>

        <!-- Filter & Search Bar -->
        <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div class="flex flex-wrap items-center gap-1.5">
            ${[
              { id: 'open', label: `To Check (${openCount})` },
              { id: 'all', label: `All (${allNotes.length})` },
              { id: 'done', label: `Checked (${doneCount})` },
            ].map((st) => `
              <button
                type="button"
                data-action="filter-notes-status"
                data-val="${st.id}"
                class="px-3 py-1.5 rounded-full text-xs font-medium cursor-pointer transition-colors ${statusFilter === st.id ? 'bg-ink text-paper font-semibold' : 'bg-white border border-stoneLine text-inkSoft hover:bg-sand'}"
              >
                ${st.label}
              </button>
            `).join('')}
          </div>

          <div class="flex flex-wrap sm:flex-nowrap items-center gap-2">
            <select
              data-action="filter-notes-tag"
              aria-label="Filter by tag"
              class="px-3 py-1.5 rounded-xl bg-white border border-stoneLine text-xs font-medium text-ink"
            >
              <option value="All" ${tagFilter === 'All' ? 'selected' : ''}>All Tags</option>
              ${C.NOTE_TAGS.map((tg) => `
                <option value="${C.escHtml(tg)}" ${tagFilter === tg ? 'selected' : ''}>${C.escHtml(tg)}${tagCounts[tg] ? ` (${tagCounts[tg]})` : ''}</option>
              `).join('')}
            </select>
            <input
              type="search"
              data-action="search-notes"
              value="${C.escHtml(searchQuery)}"
              placeholder="Search links or notes..."
              class="w-full sm:w-56 px-3 py-1.5 rounded-xl bg-white border border-stoneLine text-xs text-ink placeholder:text-inkMuted focus:outline-none focus:border-pine"
            />
          </div>
        </div>

        <!-- Saved Notes List -->
        <div id="notes-list-root">
          ${renderNotesListHtml(app)}
        </div>
      </div>
    `;
  }

  global.DashboardModule7 = {
    renderNotesModule,
    renderNotesListHtml,
  };
})(typeof window !== 'undefined' ? window : globalThis);
