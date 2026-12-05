/**
 * Hokkaido + Tokyo 2027 - Module 6 UI Renderer
 * Trip Notes & Saved Link Inbox (TikTok, Instagram, YouTube, Maps, Tabelog & Quick Memos)
 * Persisted privately in the dedicated "Notes" tab of the Trip Master Google Sheet.
 * Never exposed to Parents View.
 */
(function (global) {
  'use strict';

  function formatShortDate(dateStr) {
    if (!dateStr) return '';
    const s = String(dateStr).trim();
    const m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (m) {
      const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
      const mo = Number(m[2]) - 1;
      const da = Number(m[3]);
      if (mo >= 0 && mo < 12) return `${months[mo]} ${da}`;
    }
    const d = new Date(s);
    if (Number.isNaN(d.getTime())) return s.slice(0, 10);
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
    if (item.Title) return item.Title;
    if (item.URL) {
      if (src.key === 'tiktok') return 'Saved TikTok video';
      if (src.key === 'instagram') return 'Saved Instagram post';
      if (src.key === 'youtube') return 'Saved YouTube video';
      if (src.key === 'maps') return 'Saved Google Maps spot';
      if (src.key === 'tabelog') return 'Saved Tabelog restaurant';
      if (src.key === 'xhs') return 'Saved Xiaohongshu post';
      return src.label ? `Saved link (${src.label})` : 'Saved link';
    }
    if (item.Notes) {
      const firstLine = item.Notes.split('\n')[0].trim();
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

  function isDoneStatus(status) {
    const s = String(status || '').trim().toLowerCase();
    return s === 'done' || s === 'checked';
  }

  function isPinnedFlag(pinned) {
    return pinned === true || String(pinned || '').trim().toUpperCase() === 'TRUE';
  }

  function getNotesArray(app) {
    const C = global.TripDashboardCore;
    const raw = (app && app.state && Array.isArray(app.state.notes)) ? app.state.notes : [];
    return raw.map((n, i) => C.normalizeNoteRow(n, i)).filter(Boolean);
  }

  function getFilteredNotes(app) {
    const C = global.TripDashboardCore;
    const notes = getNotesArray(app);
    const statusFilter = app.ui.notesStatusFilter || 'open';
    const tagFilter = app.ui.notesTagFilter || 'All';
    const query = String(app.ui.notesSearchQuery || '').trim().toLowerCase();

    const filtered = notes.filter((n) => {
      const done = isDoneStatus(n.Status);
      if (statusFilter === 'open' && done) return false;
      if (statusFilter === 'done' && !done) return false;
      if (tagFilter !== 'All' && n.Tag !== tagFilter) return false;
      if (query) {
        const src = C.detectNoteSource(n.URL);
        const hay = `${n.Title} ${n.Notes} ${n.URL} ${n.Tag} ${n.Source} ${src.label}`.toLowerCase();
        if (!hay.includes(query)) return false;
      }
      return true;
    });

    filtered.sort((a, b) => {
      const pinA = isPinnedFlag(a.Pinned);
      const pinB = isPinnedFlag(b.Pinned);
      if (pinA !== pinB) return pinA ? -1 : 1;
      const doneA = isDoneStatus(a.Status);
      const doneB = isDoneStatus(b.Status);
      if (statusFilter === 'all' && doneA !== doneB) return doneA ? 1 : -1;
      const cmp = String(b.CreatedAt || '').localeCompare(String(a.CreatedAt || ''));
      if (cmp !== 0) return cmp;
      return String(b.NoteID || '').localeCompare(String(a.NoteID || ''));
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
            Paste a TikTok, Instagram reel, YouTube link, Google Maps pin, or quick note above. Each item saves as its own row in the dedicated <strong>Notes</strong> tab of your Master Google Sheet.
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
          const isDone = isDoneStatus(item.Status);
          const isPinned = isPinnedFlag(item.Pinned);
          const isUnsynced = Boolean(item._unsynced);
          const src = C.detectNoteSource(item.URL);
          const displayTitle = buildDisplayTitle(item, src);
          const compactUrl = formatCompactUrl(item.URL);
          const dateLabel = formatShortDate(item.CreatedAt);
          const showNoteBody = item.Notes && item.Notes !== displayTitle;

          return `
            <article class="rounded-2xl bg-white border ${isPinned && !isDone ? 'border-amberWarm-border bg-amberWarm-light/20' : (isDone ? 'border-pine-border bg-pine-light/15' : 'border-stoneLine')} p-4 transition-colors">
              <div class="flex items-start justify-between gap-3">
                <div class="flex items-start gap-3 min-w-0 flex-1">
                  <input
                    type="checkbox"
                    data-action="toggle-note-done"
                    data-id="${C.escHtml(item.NoteID)}"
                    ${isDone ? 'checked' : ''}
                    aria-label="Mark checked: ${C.escHtml(displayTitle)}"
                    class="mt-1 w-4 h-4 accent-[#2E5A47] cursor-pointer shrink-0"
                  />
                  <div class="min-w-0 flex-1 space-y-1">
                    <div class="flex flex-wrap items-center gap-1.5 text-[10.5px]">
                      <span class="px-2 py-0.5 rounded-full font-semibold ${src.cls}">${C.escHtml(src.label)}</span>
                      <span class="px-2 py-0.5 rounded-full bg-sand text-inkSoft font-medium border border-stoneLine/80">${C.escHtml(item.Tag)}</span>
                      ${isPinned ? '<span class="px-2 py-0.5 rounded-full bg-amberWarm-light text-amberWarm border border-amberWarm-border font-semibold">Pinned</span>' : ''}
                      ${isUnsynced ? '<span class="px-2 py-0.5 rounded-full bg-maple/10 text-maple border border-maple/25 font-semibold" title="Saved locally in this browser, waiting to sync to the Notes sheet">Local only</span>' : ''}
                      ${dateLabel ? `<span class="text-inkMuted">${C.escHtml(dateLabel)}</span>` : ''}
                    </div>

                    <div class="text-sm sm:text-[15px] font-semibold leading-snug ${isDone ? 'line-through text-inkMuted' : 'text-ink'}">
                      ${item.URL
                        ? `<a href="${C.escHtml(item.URL)}" target="_blank" rel="noopener" class="hover:text-pine hover:underline break-words">${C.escHtml(displayTitle)}</a>`
                        : `<span class="break-words">${C.escHtml(displayTitle)}</span>`}
                    </div>

                    ${showNoteBody ? `
                      <p class="text-xs sm:text-[13px] text-inkSoft leading-relaxed break-words">${linkifySafeText(item.Notes, C)}</p>
                    ` : ''}

                    ${item.URL ? `
                      <div class="flex flex-wrap items-center gap-2 pt-0.5 text-[11px] text-inkMuted">
                        <a href="${C.escHtml(item.URL)}" target="_blank" rel="noopener" class="font-mono hover:text-pine truncate max-w-full" title="${C.escHtml(item.URL)}">${C.escHtml(compactUrl)}</a>
                        <button type="button" data-action="copy-text" data-text="${C.escHtml(item.URL)}" class="text-[10.5px] font-semibold text-inkSoft hover:text-ink px-1.5 py-0.5 rounded bg-sand/70 cursor-pointer shrink-0">Copy URL</button>
                      </div>
                    ` : ''}
                  </div>
                </div>

                <div class="flex flex-wrap sm:flex-nowrap items-center justify-end gap-1.5 shrink-0">
                  ${item.URL ? `
                    <a href="${C.escHtml(item.URL)}" target="_blank" rel="noopener" class="px-2.5 py-1.5 rounded-xl text-xs font-semibold bg-pine text-white hover:bg-pine-dark whitespace-nowrap">
                      Open ↗
                    </a>
                  ` : ''}
                  <button
                    type="button"
                    data-action="toggle-note-pin"
                    data-id="${C.escHtml(item.NoteID)}"
                    title="${isPinned ? 'Unpin note' : 'Pin to top'}"
                    class="px-2 py-1.5 rounded-xl text-xs font-medium border cursor-pointer transition-colors ${isPinned ? 'bg-amberWarm-light text-amberWarm border-amberWarm-border' : 'bg-paper text-inkSoft border-stoneLine hover:bg-sand'}"
                  >
                    ${isPinned ? 'Pinned' : 'Pin'}
                  </button>
                  <button
                    type="button"
                    data-action="edit-note"
                    data-id="${C.escHtml(item.NoteID)}"
                    class="px-2.5 py-1.5 rounded-xl text-xs font-medium bg-paper border border-stoneLine text-inkSoft hover:text-ink hover:bg-sand cursor-pointer"
                  >
                    Edit
                  </button>
                  <button
                    type="button"
                    data-action="delete-note"
                    data-id="${C.escHtml(item.NoteID)}"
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

  function renderSyncBannerHtml(app, unsyncedCount) {
    const C = global.TripDashboardCore;
    const apiUrl = (app.state.settings && app.state.settings.apiUrl) || '';
    const errMsg = (app.ui && app.ui.notesCloudError) || '';
    const needsRedeploy = app.state.notesCloudSupported === false || /Disallowed sheet tab:\s*Notes/i.test(errMsg);

    if (!apiUrl) {
      return `
        <div class="rounded-2xl bg-amberWarm-light border border-amberWarm-border px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs text-amberWarm">
          <div>
            <strong>Local-only mode on this browser:</strong> Paste your deployed Apps Script <code class="px-1 py-0.5 rounded bg-white/70">/exec</code> URL in Settings so saved notes sync to your Google Sheet across devices.
          </div>
          <button type="button" data-action="open-settings" class="px-3 py-1.5 rounded-xl bg-white border border-amberWarm-border text-ink font-semibold cursor-pointer shrink-0">
            ⚙ Open Settings
          </button>
        </div>
      `;
    }

    if (needsRedeploy) {
      return `
        <div class="rounded-2xl bg-amberWarm-light border border-amberWarm-border px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs text-amberWarm">
          <div class="space-y-0.5">
            <div><strong>Apps Script redeploy needed for the new <code>Notes</code> tab:</strong> Your notes are safely kept in this browser, and the <code>Notes</code> sheet is ready in Google Sheets.</div>
            <div class="text-inkSoft">Redeploy your updated <code>Code.gs</code> as a <strong>New version</strong> in Apps Script, then click <strong>Sync Notes Now</strong>.</div>
          </div>
          <button type="button" data-action="retry-sync-notes" class="px-3.5 py-1.5 rounded-xl bg-pine text-white font-semibold hover:bg-pine-dark cursor-pointer shrink-0">
            ↻ Sync Notes Now
          </button>
        </div>
      `;
    }

    if (errMsg || unsyncedCount > 0) {
      return `
        <div class="rounded-2xl bg-maple/10 border border-maple/25 px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs text-maple">
          <div>
            <strong>${unsyncedCount > 0 ? `${unsyncedCount} note${unsyncedCount === 1 ? '' : 's'} saved locally (not in Sheet yet)` : 'Cloud sync warning'}:</strong>
            ${errMsg ? ` ${C.escHtml(errMsg)}` : ' Click retry to push to your Notes sheet.'}
          </div>
          <button type="button" data-action="retry-sync-notes" class="px-3.5 py-1.5 rounded-xl bg-maple text-white font-semibold hover:opacity-90 cursor-pointer shrink-0">
            ↻ Retry Sheet Sync
          </button>
        </div>
      `;
    }

    return '';
  }

  function renderNotesModule(container, app) {
    const C = global.TripDashboardCore;
    const allNotes = getNotesArray(app);
    const openCount = allNotes.filter((n) => !isDoneStatus(n.Status)).length;
    const doneCount = allNotes.length - openCount;
    const unsyncedCount = allNotes.filter((n) => n._unsynced).length;
    const statusFilter = app.ui.notesStatusFilter || 'open';
    const tagFilter = app.ui.notesTagFilter || 'All';
    const searchQuery = app.ui.notesSearchQuery || '';
    const draftTag = app.ui.notesDraftTag || 'General';
    const sheetId = (app.state.settings && app.state.settings.spreadsheetId) || C.DEFAULT_SPREADSHEET_ID;
    const sheetUrl = sheetId ? `https://docs.google.com/spreadsheets/d/${sheetId}/edit` : '';

    const tagCounts = {};
    allNotes.forEach((n) => {
      tagCounts[n.Tag] = (tagCounts[n.Tag] || 0) + 1;
    });

    container.innerHTML = `
      <div class="space-y-6">
        <!-- Header -->
        <div class="flex flex-col md:flex-row md:items-end justify-between gap-3">
          <div>
            <p class="text-[11px] uppercase tracking-[0.14em] font-semibold text-maple">Module 6 · Private Scratchpad &amp; Link Inbox</p>
            <h2 class="font-serif text-2xl sm:text-3xl font-medium text-ink mt-1">Trip Notes &amp; Saved Links</h2>
            <p class="text-sm text-inkSoft mt-1">
              Dump TikTok, Instagram, YouTube, Google Maps, Tabelog links, or quick reminders to check later. Syncs privately to your dedicated <strong>Notes</strong> Google Sheet tab (never shown on Parents View).
            </p>
          </div>
          <div class="flex flex-wrap items-center gap-2 text-xs shrink-0">
            <span class="px-3 py-1 rounded-full bg-amberWarm-light text-amberWarm border border-amberWarm-border font-semibold tabular-nums">${openCount} to check</span>
            <span class="px-3 py-1 rounded-full bg-pine-light text-pine border border-pine-border font-semibold tabular-nums">${doneCount} checked</span>
            ${sheetUrl ? `<a href="${C.escHtml(sheetUrl)}" target="_blank" rel="noopener" class="px-3 py-1 rounded-full bg-white border border-stoneLine hover:bg-sand text-ink font-medium">Notes Sheet ↗</a>` : ''}
          </div>
        </div>

        ${renderSyncBannerHtml(app, unsyncedCount)}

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
