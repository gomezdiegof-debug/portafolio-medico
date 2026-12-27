/**
 * Aplicación React 18 — Planificador y Distribuidor Equitativo de Guardias Médicas (España)
 * Incluye:
 * - Detección automática de festivos nacionales, autonómicos y locales del municipio (con memoria anual).
 * - Nombres reales de los médicos junto a las letras A–Z (persistidos en localStorage).
 * - Bloqueo de días concretos por vacaciones/indisponibilidad por médico (mini-calendario y rangos).
 * - Algoritmo equitativo 17h/24h, intercambio manual con deshacer y exportación PNG/PDF apaisado.
 */
(function (global) {
  'use strict';

  const React = global.React;
  const ReactDOM = global.ReactDOM;
  const html = global.htm.bind(React.createElement);

  const { useState, useEffect, useMemo, useRef, useCallback } = React;
  const SpainData = global.SpainData;
  const SpainHolidays = global.SpainHolidays;
  const Scheduler = global.GuardiasScheduler;
  const Exporter = global.GuardiasExporter;

  const NAMES_STORAGE_KEY = 'guardias_doctor_names_v1';
  const BLOCKED_DAYS_STORAGE_KEY = 'guardias_blocked_days_v1';
  const HISTORY_STORAGE_KEY = 'guardias_monthly_history_v1';
  const PREV_MANUAL_STORAGE_KEY = 'guardias_prev_manual_v1';
  const EMPTY_OBJ = {};
  const EMPTY_ARR = [];

  const DOCTOR_BADGE_COLORS = [
    '#0f766e', '#0369a1', '#4338ca', '#7e22ce', '#be123c', '#b45309',
    '#15803d', '#0e7490', '#1d4ed8', '#6d28d9', '#a21caf', '#c2410c',
    '#047857', '#0284c7', '#4f46e5', '#9333ea', '#e11d48', '#d97706',
    '#16a34a', '#0891b2', '#2563eb', '#7c3aed', '#c026d3', '#ea580c',
    '#059669', '#334155'
  ];

  function getDefaultMonthAndYear() {
    const now = new Date();
    if (now.getDate() >= 20) {
      const next = new Date(now.getFullYear(), now.getMonth() + 1, 1);
      return { month: next.getMonth(), year: next.getFullYear() };
    }
    return { month: now.getMonth(), year: now.getFullYear() };
  }

  function loadJsonStorage(key, fallback) {
    try {
      const raw = global.localStorage && global.localStorage.getItem(key);
      if (!raw) return fallback;
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' ? parsed : fallback;
    } catch (_e) {
      return fallback;
    }
  }

  function saveJsonStorage(key, value) {
    try {
      if (global.localStorage) {
        global.localStorage.setItem(key, JSON.stringify(value));
      }
    } catch (_e) {
      // ignorar cuota
    }
  }

  /**
   * Acorta un nombre para mostrarlo limpiamente debajo de la letra en las celdas del calendario.
   */
  function getCompactName(fullName) {
    const clean = String(fullName || '').trim();
    if (!clean) return '';
    if (clean.length <= 13) return clean;
    const parts = clean.split(/\s+/);
    if (parts.length >= 2) {
      // Si empieza por Dr./Dra., mostrar "Dra. García"
      if (/^dr\.?$|^dra\.?$/i.test(parts[0])) {
        const joined = parts[0] + ' ' + parts[1];
        return joined.length <= 15 ? joined : joined.slice(0, 14) + '…';
      }
      return parts[0].length <= 13 ? parts[0] : parts[0].slice(0, 12) + '…';
    }
    return clean.slice(0, 12) + '…';
  }

  /* --------------------------------------------------------------------------
     Iconos SVG inline
     -------------------------------------------------------------------------- */
  function IconMedicalCalendar(props) {
    return html`
      <svg className=${props.className || 'w-6 h-6'} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <rect x="3" y="4" width="18" height="18" rx="3" />
        <line x1="16" y1="2" x2="16" y2="6" />
        <line x1="8" y1="2" x2="8" y2="6" />
        <line x1="3" y1="10" x2="21" y2="10" />
        <path d="M12 13v6M9 16h6" />
      </svg>
    `;
  }

  function IconArrowLeft(props) {
    return html`
      <svg className=${props.className || 'w-4 h-4'} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <line x1="19" y1="12" x2="5" y2="12" />
        <polyline points="12 19 5 12 12 5" />
      </svg>
    `;
  }

  function IconRefresh(props) {
    return html`
      <svg className=${props.className || 'w-4 h-4'} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M21 12a9 9 0 0 0-9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" />
        <path d="M3 3v5h5" />
        <path d="M3 12a9 9 0 0 0 9 9 9.75 9.75 0 0 0 6.74-2.74L21 16" />
        <path d="M16 16h5v5" />
      </svg>
    `;
  }

  function IconImage(props) {
    return html`
      <svg className=${props.className || 'w-4 h-4'} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <rect x="3" y="3" width="18" height="18" rx="2" ry="2" />
        <circle cx="8.5" cy="8.5" r="1.5" />
        <polyline points="21 15 16 10 5 21" />
      </svg>
    `;
  }

  function IconPdf(props) {
    return html`
      <svg className=${props.className || 'w-4 h-4'} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
        <polyline points="14 2 14 8 20 8" />
        <line x1="12" y1="18" x2="12" y2="12" />
        <polyline points="9 15 12 18 15 15" />
      </svg>
    `;
  }

  function IconSparkleFlag(props) {
    return html`
      <svg className=${props.className || 'w-4 h-4'} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z" />
        <line x1="4" y1="22" x2="4" y2="15" />
      </svg>
    `;
  }

  function IconCalendarX(props) {
    return html`
      <svg className=${props.className || 'w-4 h-4'} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <rect x="3" y="4" width="18" height="18" rx="2" />
        <line x1="16" y1="2" x2="16" y2="6" />
        <line x1="8" y1="2" x2="8" y2="6" />
        <line x1="3" y1="10" x2="21" y2="10" />
        <line x1="10" y1="14" x2="14" y2="18" />
        <line x1="14" y1="14" x2="10" y2="18" />
      </svg>
    `;
  }

  function IconUsers(props) {
    return html`
      <svg className=${props.className || 'w-4 h-4'} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
        <circle cx="9" cy="7" r="4" />
        <path d="M23 21v-2a4 4 0 0 0-3-3.87" />
        <path d="M16 3.13a4 4 0 0 1 0 7.75" />
      </svg>
    `;
  }

  function IconChevron(props) {
    return html`
      <svg className=${(props.className || 'w-4 h-4') + ' transition-transform duration-200 ' + (props.open ? 'rotate-180' : '')} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <polyline points="6 9 12 15 18 9" />
      </svg>
    `;
  }

  function IconUndo(props) {
    return html`
      <svg className=${props.className || 'w-4 h-4'} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <polyline points="9 14 4 9 9 4" />
        <path d="M20 20v-7a4 4 0 0 0-4-4H4" />
      </svg>
    `;
  }

  function IconAlert(props) {
    return html`
      <svg className=${props.className || 'w-5 h-5'} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <circle cx="12" cy="12" r="10" />
        <line x1="12" y1="8" x2="12" y2="12" />
        <line x1="12" y1="16" x2="12.01" y2="16" />
      </svg>
    `;
  }

  function IconCheck(props) {
    return html`
      <svg className=${props.className || 'w-4 h-4'} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
        <polyline points="20 6 9 17 4 12" />
      </svg>
    `;
  }

  function IconScale(props) {
    return html`
      <svg className=${props.className || 'w-4 h-4'} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M12 3v18" />
        <path d="M5 7h14" />
        <path d="M5 7l-2.5 6a3.5 3.5 0 0 0 5 0L5 7z" />
        <path d="M19 7l-2.5 6a3.5 3.5 0 0 0 5 0L19 7z" />
        <path d="M8 21h8" />
      </svg>
    `;
  }

  function IconSave(props) {
    return html`
      <svg className=${props.className || 'w-4 h-4'} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z" />
        <polyline points="17 21 17 13 7 13 7 21" />
        <polyline points="7 3 7 8 15 8" />
      </svg>
    `;
  }

  /* --------------------------------------------------------------------------
     Modal 1: Edición Rápida de Festivos Locales (con guardado anual por municipio)
     -------------------------------------------------------------------------- */
  function LocalHolidaysModal(props) {
    const {
      isOpen, onClose, days, monthName, monthIndex, year, municipality, provinceName,
      overrides, onToggleDay, onUpdateName, onResetOverrides
    } = props;
    const [customLabel, setCustomLabel] = useState('Fiesta Local');
    const [rememberEveryYear, setRememberEveryYear] = useState(true);

    useEffect(function () {
      if (!isOpen) return;
      function onKey(e) {
        if (e.key === 'Escape') onClose();
      }
      window.addEventListener('keydown', onKey);
      return function () { window.removeEventListener('keydown', onKey); };
    }, [isOpen, onClose]);

    if (!isOpen) return null;

    const firstWeekday = days.length > 0 ? days[0].mondayIndex : 0;
    const blanks = Array.from({ length: firstWeekday });
    const activeHolidays = days.filter(function (d) { return d.isFestivo; });
    const overrideCount = Object.keys(overrides || {}).length;

    return html`
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-xs" onClick=${onClose}>
        <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 max-w-2xl w-full max-h-[90vh] flex flex-col overflow-hidden" onClick=${function (e) { e.stopPropagation(); }}>
          <div className="px-6 py-4 border-b border-slate-200 flex items-start justify-between gap-4 bg-gradient-to-r from-pink-50 to-white">
            <div>
              <h3 className="text-lg font-bold text-slate-900 flex items-center gap-2">
                <span className="inline-flex items-center justify-center w-7 h-7 rounded-lg bg-pink-100 text-pink-700">
                  <${IconSparkleFlag} className="w-4 h-4" />
                </span>
                Edición rápida de festivos locales
              </h3>
              <p className="text-xs text-slate-600 mt-1">
                ${monthName} ${year} · <strong>${municipality}</strong> (${provinceName}). Los festivos locales se computan automáticamente como guardias de <strong>24h</strong> y se reparten con equidad.
              </p>
            </div>
            <button type="button" onClick=${onClose} className="text-slate-400 hover:text-slate-700 p-1 rounded-lg hover:bg-slate-100 cursor-pointer" aria-label="Cerrar">✕</button>
          </div>

          <div className="p-6 overflow-y-auto space-y-5">
            <!-- Nombre y opción de recordar cada año -->
            <div className="bg-slate-50 p-3.5 rounded-xl border border-slate-200 space-y-2.5">
              <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                <label className="text-xs font-semibold text-slate-700 whitespace-nowrap">
                  Nombre del nuevo festivo local:
                </label>
                <input
                  type="text"
                  value=${customLabel}
                  onChange=${function (e) { setCustomLabel(e.target.value); }}
                  placeholder="Ej. San Roque, Santa Bárbara, Fiesta Local..."
                  className="flex-1 text-sm px-3 py-1.5 rounded-lg border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-pink-500"
                />
              </div>
              <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked=${rememberEveryYear}
                  onChange=${function (e) { setRememberEveryYear(e.target.checked); }}
                  className="w-4 h-4 rounded border-slate-300 text-pink-600 focus:ring-pink-500"
                />
                <span>
                  <strong>Recordar automáticamente cada año</strong> para <strong>${municipality}</strong> (se detectará en futuras planificaciones).
                </span>
              </label>
            </div>

            <!-- Mini calendario interactivo -->
            <div>
              <div className="grid grid-cols-7 gap-1.5 mb-1.5 text-center">
                ${SpainData.WEEKDAYS_SHORT_ES.map(function (wd, idx) {
                  return html`
                    <div key=${wd} className=${'text-[11px] font-bold uppercase tracking-wider py-1 ' + (idx === 5 ? 'text-blue-700' : idx === 6 ? 'text-pink-700' : 'text-slate-500')}>
                      ${wd}
                    </div>
                  `;
                })}
              </div>
              <div className="grid grid-cols-7 gap-1.5">
                ${blanks.map(function (_, i) {
                  return html`<div key=${'b-' + i} className="h-12 rounded-lg bg-slate-50/70"></div>`;
                })}
                ${days.map(function (d) {
                  const bgClass = d.isFestivo
                    ? (d.isLocalHoliday
                      ? 'bg-pink-200/80 border-pink-500 text-pink-950 ring-1 ring-pink-400'
                      : 'bg-pink-100 border-pink-400 text-pink-950')
                    : d.isSunday
                      ? 'bg-pink-50/60 border-pink-200 text-slate-700 hover:border-pink-400'
                      : d.isSaturday
                        ? 'bg-blue-50 border-blue-200 text-slate-800 hover:border-pink-400'
                        : 'bg-white border-slate-200 text-slate-800 hover:border-pink-400 hover:bg-pink-50/40';
                  return html`
                    <button
                      key=${d.iso}
                      type="button"
                      onClick=${function () { onToggleDay(d, customLabel, rememberEveryYear, monthIndex + 1); }}
                      title=${d.holidayName ? d.holidayName + ' (clic para desmarcar)' : 'Clic para marcar como festivo local (24h)'}
                      className=${'h-12 rounded-lg border p-1.5 flex flex-col items-center justify-center transition-all cursor-pointer ' + bgClass}
                    >
                      <span className="text-sm font-bold leading-none tabular-nums">${d.day}</span>
                      <span className="text-[10px] leading-tight mt-1 truncate max-w-full font-semibold">
                        ${d.isFestivo ? (d.isLocalHoliday ? '★ Local' : d.holidayScope) : (d.hours + 'h')}
                      </span>
                    </button>
                  `;
                })}
              </div>
            </div>

            <!-- Lista de festivos activos -->
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  Festivos activos en ${monthName} ${year} (${activeHolidays.length})
                </h4>
                ${overrideCount > 0 && html`
                  <button type="button" onClick=${onResetOverrides} className="text-xs font-semibold text-pink-700 hover:text-pink-900 underline cursor-pointer">
                    Restaurar festivos del mes
                  </button>
                `}
              </div>

              ${activeHolidays.length === 0 ? html`
                <p className="text-xs text-slate-500 italic bg-slate-50 rounded-lg p-3 border border-slate-200">
                  No hay festivos marcados en ${monthName} ${year}. Pulsa cualquier día arriba para marcar un festivo local (24h).
                </p>
              ` : html`
                <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden">
                  ${activeHolidays.map(function (d) {
                    const scopeBadge = d.holidayScope === 'Nacional'
                      ? 'bg-rose-100 text-rose-800'
                      : d.holidayScope === 'Autonómico'
                        ? 'bg-amber-100 text-amber-800'
                        : 'bg-fuchsia-100 text-fuchsia-900 border border-fuchsia-200';
                    return html`
                      <div key=${d.iso} className="flex items-center justify-between gap-3 px-3.5 py-2.5 bg-white">
                        <div className="flex items-center gap-2.5 min-w-0 flex-1">
                          <span className="inline-flex items-center justify-center w-7 h-7 rounded-lg bg-pink-100 text-pink-900 font-bold text-xs tabular-nums shrink-0">
                            ${d.day}
                          </span>
                          ${d.isManualOverride ? html`
                            <input
                              type="text"
                              value=${d.holidayName || ''}
                              onChange=${function (e) { onUpdateName(d.iso, e.target.value); }}
                              className="text-xs font-medium text-slate-800 border border-slate-200 rounded px-2 py-1 flex-1 min-w-0 focus:outline-none focus:ring-1 focus:ring-pink-500"
                            />
                          ` : html`
                            <span className="text-xs font-semibold text-slate-800 truncate">${d.holidayName}</span>
                          `}
                          <span className=${'text-[10px] font-bold px-2 py-0.5 rounded-full shrink-0 ' + scopeBadge}>
                            ${d.isLocalHoliday ? '★ Local · 24h' : d.holidayScope}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick=${function () { onToggleDay(d, customLabel, rememberEveryYear, monthIndex + 1); }}
                          className="text-xs font-medium text-slate-500 hover:text-red-600 px-2 py-1 rounded hover:bg-red-50 shrink-0 cursor-pointer"
                        >
                          Quitar
                        </button>
                      </div>
                    `;
                  })}
                </div>
              `}
            </div>
          </div>

          <div className="px-6 py-3.5 bg-slate-50 border-t border-slate-200 flex items-center justify-end">
            <button type="button" onClick=${onClose} className="px-4 py-2 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-sm font-semibold shadow-xs transition-colors cursor-pointer">
              Aplicar y recalcular cuadrante
            </button>
          </div>
        </div>
      </div>
    `;
  }

  /* --------------------------------------------------------------------------
     Modal 2: Bloqueo de Días Concretos por Vacaciones / Indisponibilidad
     -------------------------------------------------------------------------- */
  function DoctorVacationModal(props) {
    const {
      isOpen, onClose, doctorLabel, doctorIndex, doctorName, days, monthName, year,
      blockedDays, rule, onSetBlockedDays
    } = props;

    const [rangeStart, setRangeStart] = useState('1');
    const [rangeEnd, setRangeEnd] = useState('7');

    useEffect(function () {
      if (!isOpen) return;
      setRangeStart('1');
      setRangeEnd(String(Math.min(7, days.length || 7)));
    }, [isOpen, doctorLabel, days.length]);

    useEffect(function () {
      if (!isOpen) return;
      function onKey(e) {
        if (e.key === 'Escape') onClose();
      }
      window.addEventListener('keydown', onKey);
      return function () { window.removeEventListener('keydown', onKey); };
    }, [isOpen, onClose]);

    if (!isOpen || !doctorLabel) return null;

    const blockedSet = {};
    (blockedDays || []).forEach(function (d) { blockedSet[d] = true; });
    const firstWeekday = days.length > 0 ? days[0].mondayIndex : 0;
    const blanks = Array.from({ length: firstWeekday });
    const color = DOCTOR_BADGE_COLORS[(doctorIndex || 0) % DOCTOR_BADGE_COLORS.length];

    // Capacidad máxima restante con estos días bloqueados y sus exclusiones
    const tempRule = Object.assign({}, rule || {}, { blockedDaysSet: blockedSet });
    const eligibleFlags = days.map(function (d) { return Scheduler.isDoctorEligibleOnDay(d, tempRule); });
    const maxCap = Scheduler.maxNonAdjacentDays(eligibleFlags);

    function toggleDay(dayNum) {
      const next = Object.assign({}, blockedSet);
      if (next[dayNum]) delete next[dayNum];
      else next[dayNum] = true;
      const arr = Object.keys(next).map(Number).sort(function (a, b) { return a - b; });
      onSetBlockedDays(doctorLabel, arr);
    }

    function applyRange(mode) {
      const s = parseInt(rangeStart, 10);
      const e = parseInt(rangeEnd, 10);
      if (isNaN(s) || isNaN(e)) return;
      const lo = Math.max(1, Math.min(days.length, Math.min(s, e)));
      const hi = Math.max(1, Math.min(days.length, Math.max(s, e)));
      const next = Object.assign({}, blockedSet);
      for (let d = lo; d <= hi; d++) {
        if (mode === 'block') next[d] = true;
        else delete next[d];
      }
      const arr = Object.keys(next).map(Number).sort(function (a, b) { return a - b; });
      onSetBlockedDays(doctorLabel, arr);
    }

    return html`
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-xs" onClick=${onClose}>
        <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 max-w-xl w-full max-h-[90vh] flex flex-col overflow-hidden" onClick=${function (e) { e.stopPropagation(); }}>
          <!-- Cabecera -->
          <div className="px-6 py-4 border-b border-slate-200 flex items-start justify-between gap-4 bg-gradient-to-r from-amber-50 to-white">
            <div className="flex items-center gap-3">
              <span className="w-10 h-10 rounded-xl text-white font-extrabold text-base flex items-center justify-center shadow-xs shrink-0" style=${{ backgroundColor: color }}>
                ${doctorLabel}
              </span>
              <div>
                <h3 className="text-base sm:text-lg font-bold text-slate-900">
                  Vacaciones y días bloqueados · ${doctorName ? doctorName : 'Médico ' + doctorLabel}
                </h3>
                <p className="text-xs text-slate-600">
                  ${monthName} ${year} · Pulsa los días en los que este médico <strong>NO puede</strong> hacer guardia.
                </p>
              </div>
            </div>
            <button type="button" onClick=${onClose} className="text-slate-400 hover:text-slate-700 p-1 rounded-lg hover:bg-slate-100 cursor-pointer" aria-label="Cerrar">✕</button>
          </div>

          <div className="p-6 overflow-y-auto space-y-5">
            <!-- Selector rápido por rango -->
            <div className="bg-slate-50 p-3.5 rounded-xl border border-slate-200 flex flex-wrap items-center gap-2 text-xs">
              <span className="font-semibold text-slate-700">Rango rápido:</span>
              <span className="text-slate-500">Del día</span>
              <select
                aria-label="Día inicial de vacaciones"
                value=${rangeStart}
                onChange=${function (e) { setRangeStart(e.target.value); }}
                className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-semibold text-slate-900 tabular-nums focus:outline-none focus:ring-2 focus:ring-amber-500"
              >
                ${days.map(function (d) {
                  return html`<option key=${'rs-' + d.day} value=${String(d.day)}>${d.day}</option>`;
                })}
              </select>
              <span className="text-slate-500">al</span>
              <select
                aria-label="Día final de vacaciones"
                value=${rangeEnd}
                onChange=${function (e) { setRangeEnd(e.target.value); }}
                className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-semibold text-slate-900 tabular-nums focus:outline-none focus:ring-2 focus:ring-amber-500"
              >
                ${days.map(function (d) {
                  return html`<option key=${'re-' + d.day} value=${String(d.day)}>${d.day}</option>`;
                })}
              </select>
              <button
                type="button"
                onClick=${function () { applyRange('block'); }}
                className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white font-semibold cursor-pointer"
              >
                Bloquear rango
              </button>
              <button
                type="button"
                onClick=${function () { applyRange('unblock'); }}
                className="px-2.5 py-1.5 rounded-lg bg-white border border-slate-300 hover:bg-slate-100 text-slate-700 font-semibold cursor-pointer"
              >
                Liberar
              </button>
            </div>

            <!-- Mini calendario de selección de días bloqueados -->
            <div>
              <div className="grid grid-cols-7 gap-1.5 mb-1.5 text-center">
                ${SpainData.WEEKDAYS_SHORT_ES.map(function (wd, idx) {
                  return html`
                    <div key=${wd} className=${'text-[11px] font-bold uppercase tracking-wider py-1 ' + (idx === 5 ? 'text-blue-700' : idx === 6 ? 'text-pink-700' : 'text-slate-500')}>
                      ${wd}
                    </div>
                  `;
                })}
              </div>
              <div className="grid grid-cols-7 gap-1.5">
                ${blanks.map(function (_, i) {
                  return html`<div key=${'vb-' + i} className="h-12 rounded-lg bg-slate-50/70"></div>`;
                })}
                ${days.map(function (d) {
                  const isBlocked = Boolean(blockedSet[d.day]);
                  const btnClass = isBlocked
                    ? 'bg-rose-600 border-rose-700 text-white shadow-xs ring-2 ring-rose-200'
                    : d.isFestivo
                      ? 'bg-pink-50 border-pink-200 text-slate-800 hover:border-rose-400'
                      : d.isSaturday
                        ? 'bg-blue-50 border-blue-200 text-slate-800 hover:border-rose-400'
                        : d.isSunday
                          ? 'bg-pink-50/50 border-pink-200 text-slate-800 hover:border-rose-400'
                          : 'bg-white border-slate-200 text-slate-800 hover:border-rose-400 hover:bg-rose-50/40';
                  return html`
                    <button
                      key=${d.iso}
                      type="button"
                      onClick=${function () { toggleDay(d.day); }}
                      title=${isBlocked ? 'Día bloqueado (clic para liberar)' : 'Disponible (clic para bloquear por vacaciones)'}
                      className=${'h-12 rounded-lg border p-1 flex flex-col items-center justify-center transition-all cursor-pointer ' + btnClass}
                    >
                      <span className="text-sm font-bold leading-none tabular-nums">${d.day}</span>
                      <span className=${'text-[9px] font-bold mt-1 leading-none ' + (isBlocked ? 'text-rose-100' : 'text-slate-400')}>
                        ${isBlocked ? 'BLOQ.' : d.isFestivo ? 'Fest.' : d.hours + 'h'}
                      </span>
                    </button>
                  `;
                })}
              </div>
            </div>

            <!-- Estado actual y recomendación -->
            <div className="flex flex-wrap items-center justify-between gap-2 bg-amber-50/70 border border-amber-200 rounded-xl px-4 py-3 text-xs text-amber-950">
              <div className="space-y-0.5">
                <p>
                  <strong>${(blockedDays || []).length} ${(blockedDays || []).length === 1 ? 'día bloqueado' : 'días bloqueados'}</strong>
                  ${(blockedDays || []).length > 0 ? ': ' + Scheduler.formatBlockedDaysSummary(blockedDays) : ' (disponible todo el mes)'}
                </p>
                <p className="text-[11px] text-amber-800">
                  Capacidad máxima restante (respetando descansos): <strong>${maxCap} guardias</strong>. Si deseas reducir su total del mes por vacaciones, puedes fijar su cupo en la tabla.
                </p>
              </div>
              ${(blockedDays || []).length > 0 && html`
                <button
                  type="button"
                  onClick=${function () { onSetBlockedDays(doctorLabel, []); }}
                  className="text-xs font-bold text-rose-700 hover:text-rose-900 underline cursor-pointer shrink-0"
                >
                  Limpiar bloqueos
                </button>
              `}
            </div>
          </div>

          <div className="px-6 py-3.5 bg-slate-50 border-t border-slate-200 flex items-center justify-end">
            <button type="button" onClick=${onClose} className="px-4 py-2 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-sm font-semibold shadow-xs transition-colors cursor-pointer">
              Listo
            </button>
          </div>
        </div>
      </div>
    `;
  }

  /* --------------------------------------------------------------------------
     Modal 3: Equilibrio / Compensación con el Mes Anterior e Historial
     -------------------------------------------------------------------------- */
  function PrevMonthBalanceModal(props) {
    const {
      isOpen, onClose, prevMonthName, prevYear, monthName, year,
      doctorLabels, doctorNames, enabled, byDoctor, savedPrevSnapshot,
      monthlyHistoryList, onToggleEnabled, onChangeDoctorPrev,
      onLoadFromHistory, onClearPrevData, onDeleteHistoryEntry
    } = props;

    useEffect(function () {
      if (!isOpen) return;
      function onKey(e) {
        if (e.key === 'Escape') onClose();
      }
      window.addEventListener('keydown', onKey);
      return function () { window.removeEventListener('keydown', onKey); };
    }, [isOpen, onClose]);

    if (!isOpen) return null;

    // Calcular medias actuales de los valores introducidos del mes anterior
    let sumO = 0, sumE = 0, cnt = 0;
    doctorLabels.forEach(function (lbl) {
      const entry = byDoctor && byDoctor[lbl];
      if (entry && (entry.ord !== '' && entry.ord !== undefined || entry.esp !== '' && entry.esp !== undefined)) {
        sumO += Math.max(0, Number(entry.ord) || 0);
        sumE += Math.max(0, Number(entry.esp) || 0);
        cnt++;
      }
    });
    const meanO = cnt > 0 ? sumO / cnt : 0;
    const meanE = cnt > 0 ? sumE / cnt : 0;

    return html`
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-xs" onClick=${onClose}>
        <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 max-w-3xl w-full max-h-[90vh] flex flex-col overflow-hidden" onClick=${function (e) { e.stopPropagation(); }}>
          <!-- Cabecera -->
          <div className="px-6 py-4 border-b border-slate-200 flex items-start justify-between gap-4 bg-gradient-to-r from-indigo-50 to-white">
            <div>
              <h3 className="text-lg font-bold text-slate-900 flex items-center gap-2">
                <span className="inline-flex items-center justify-center w-7 h-7 rounded-lg bg-indigo-100 text-indigo-700">
                  <${IconScale} className="w-4 h-4" />
                </span>
                Equilibrio con el mes anterior (${prevMonthName} ${prevYear})
              </h3>
              <p className="text-xs text-slate-600 mt-1">
                Compensa automáticamente en <strong>${monthName} ${year}</strong> a quienes realizaron menos guardias <strong>ordinarias (17h)</strong> o menos guardias <strong>especiales (24h: sábado, domingo o festivo)</strong> en ${prevMonthName}.
              </p>
            </div>
            <button type="button" onClick=${onClose} className="text-slate-400 hover:text-slate-700 p-1 rounded-lg hover:bg-slate-100 cursor-pointer" aria-label="Cerrar">✕</button>
          </div>

          <div className="p-6 overflow-y-auto space-y-5">
            <!-- Interruptor y acciones rápidas -->
            <div className="flex flex-wrap items-center justify-between gap-3 bg-indigo-50/70 border border-indigo-200 rounded-xl p-3.5">
              <label className="inline-flex items-center gap-2.5 text-xs sm:text-sm font-bold text-indigo-950 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked=${enabled}
                  onChange=${function (e) { onToggleEnabled(e.target.checked); }}
                  className="w-4 h-4 rounded border-indigo-300 text-indigo-600 focus:ring-indigo-500 cursor-pointer"
                />
                <span>Activar compensación con ${prevMonthName} ${prevYear}</span>
              </label>

              <div className="flex flex-wrap items-center gap-2">
                ${savedPrevSnapshot && html`
                  <button
                    type="button"
                    onClick=${onLoadFromHistory}
                    className="px-3 py-1.5 rounded-lg bg-indigo-700 hover:bg-indigo-800 text-white text-xs font-semibold cursor-pointer"
                  >
                    Cargar ${prevMonthName} ${prevYear} del historial
                  </button>
                `}
                <button
                  type="button"
                  onClick=${onClearPrevData}
                  className="px-2.5 py-1.5 rounded-lg bg-white border border-slate-300 hover:bg-slate-100 text-slate-700 text-xs font-semibold cursor-pointer"
                >
                  Limpiar valores
                </button>
              </div>
            </div>

            ${savedPrevSnapshot ? html`
              <div className="text-xs text-emerald-900 bg-emerald-50 border border-emerald-200 rounded-xl px-3.5 py-2.5 flex items-center gap-2">
                <${IconCheck} className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>
                  Cuadrante guardado de <strong>${prevMonthName} ${prevYear}</strong> (${savedPrevSnapshot.municipality}) detectado automáticamente. Puedes ajustar cualquier número manualmente si hubo cambios de última hora.
                </span>
              </div>
            ` : html`
              <div className="text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5">
                No hay cuadrante guardado de <strong>${prevMonthName} ${prevYear}</strong> todavía. Puedes introducir abajo las guardias ordinarias (17h) y especiales (24h) que hizo cada médico en ${prevMonthName}, o usar el botón <strong>«Guardar mes»</strong> al finalizar cada mes para que el siguiente lo cargue automáticamente.
              </div>
            `}

            <!-- Tabla editable del mes anterior -->
            <div className="border border-slate-200 rounded-xl overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs sm:text-sm">
                  <thead>
                    <tr className="bg-slate-100/80 border-b border-slate-200 text-[11px] font-bold uppercase tracking-wider text-slate-600">
                      <th className="py-2.5 px-3">Médico</th>
                      <th className="py-2.5 px-3 text-center">Ordinarias ${prevMonthName.slice(0, 3)} (17h)</th>
                      <th className="py-2.5 px-3 text-center" style=${{ backgroundColor: '#FDF2F8' }}>Especiales ${prevMonthName.slice(0, 3)} (24h)</th>
                      <th className="py-2.5 px-3 text-right">Prioridad en ${monthName}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 tabular-nums">
                    ${doctorLabels.map(function (lbl, idx) {
                      const entry = (byDoctor && byDoctor[lbl]) || { ord: '', esp: '' };
                      const hasVal = entry.ord !== '' && entry.ord !== undefined || entry.esp !== '' && entry.esp !== undefined;
                      const oVal = hasVal ? (Number(entry.ord) || 0) : null;
                      const eVal = hasVal ? (Number(entry.esp) || 0) : null;
                      const defO = hasVal ? (meanO - oVal) : 0;
                      const defE = hasVal ? (meanE - eVal) : 0;
                      const nm = (doctorNames[lbl] || '').trim();

                      return html`
                        <tr key=${lbl} className="hover:bg-slate-50/70">
                          <td className="py-2 px-3">
                            <div className="flex items-center gap-2">
                              <span
                                className="w-6 h-6 rounded-md text-white font-extrabold text-[11px] flex items-center justify-center shrink-0"
                                style=${{ backgroundColor: DOCTOR_BADGE_COLORS[idx % DOCTOR_BADGE_COLORS.length] }}
                              >
                                ${lbl}
                              </span>
                              <span className="font-semibold text-slate-800 truncate max-w-[160px]">
                                ${nm ? nm : 'Médico ' + lbl}
                              </span>
                            </div>
                          </td>
                          <td className="py-2 px-3 text-center">
                            <input
                              type="number"
                              min="0"
                              max="20"
                              placeholder="—"
                              aria-label=${'Ordinarias mes anterior Médico ' + lbl}
                              value=${entry.ord !== undefined ? entry.ord : ''}
                              onChange=${function (e) { onChangeDoctorPrev(lbl, 'ord', e.target.value); }}
                              className="w-20 text-center rounded-lg border border-slate-300 bg-white px-2 py-1 font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                            />
                          </td>
                          <td className="py-2 px-3 text-center" style=${{ backgroundColor: '#FFF9FC' }}>
                            <input
                              type="number"
                              min="0"
                              max="15"
                              placeholder="—"
                              aria-label=${'Especiales mes anterior Médico ' + lbl}
                              value=${entry.esp !== undefined ? entry.esp : ''}
                              onChange=${function (e) { onChangeDoctorPrev(lbl, 'esp', e.target.value); }}
                              className="w-20 text-center rounded-lg border border-pink-300 bg-white px-2 py-1 font-bold text-pink-950 focus:outline-none focus:ring-2 focus:ring-pink-500"
                            />
                          </td>
                          <td className="py-2 px-3 text-right">
                            ${!hasVal ? html`
                              <span className="text-[11px] text-slate-400">Sin datos</span>
                            ` : html`
                              <div className="inline-flex flex-wrap justify-end gap-1">
                                ${defE > 0.15 && html`
                                  <span className="text-[10px] font-bold bg-pink-100 text-pink-900 border border-pink-200 px-2 py-0.5 rounded-full">
                                    ↑ +Especiales 24h
                                  </span>
                                `}
                                ${defO > 0.15 && html`
                                  <span className="text-[10px] font-bold bg-teal-100 text-teal-900 border border-teal-200 px-2 py-0.5 rounded-full">
                                    ↑ +Ordinarias 17h
                                  </span>
                                `}
                                ${defE <= 0.15 && defO <= 0.15 && (defE < -0.15 || defO < -0.15) && html`
                                  <span className="text-[10px] font-semibold bg-slate-100 text-slate-600 px-2 py-0.5 rounded-full">
                                    ↓ Compensa exceso
                                  </span>
                                `}
                                ${Math.abs(defE) <= 0.15 && Math.abs(defO) <= 0.15 && html`
                                  <span className="text-[10px] font-semibold bg-emerald-50 text-emerald-700 px-2 py-0.5 rounded-full">
                                    = En media
                                  </span>
                                `}
                              </div>
                            `}
                          </td>
                        </tr>
                      `;
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            <!-- Historial de meses guardados -->
            ${monthlyHistoryList.length > 0 && html`
              <div className="space-y-2">
                <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  Historial de meses guardados en este navegador (${monthlyHistoryList.length})
                </h4>
                <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden">
                  ${monthlyHistoryList.map(function (item) {
                    return html`
                      <div key=${item.key} className="flex items-center justify-between gap-3 px-3.5 py-2 bg-white text-xs">
                        <div>
                          <strong className="text-slate-900">${item.monthName} ${item.year}</strong>
                          <span className="text-slate-500 ml-2">${item.municipality} · ${item.doctorCount} médicos · ${item.doctorsPerShift || 2}/guardia</span>
                        </div>
                        <button
                          type="button"
                          onClick=${function () { onDeleteHistoryEntry(item.key); }}
                          className="text-xs font-medium text-slate-400 hover:text-red-600 px-2 py-1 rounded hover:bg-red-50 cursor-pointer"
                        >
                          Eliminar
                        </button>
                      </div>
                    `;
                  })}
                </div>
              </div>
            `}
          </div>

          <div className="px-6 py-3.5 bg-slate-50 border-t border-slate-200 flex items-center justify-end">
            <button type="button" onClick=${onClose} className="px-4 py-2 rounded-lg bg-indigo-700 hover:bg-indigo-800 text-white text-sm font-semibold shadow-xs transition-colors cursor-pointer">
              Aplicar equilibrio y recalcular
            </button>
          </div>
        </div>
      </div>
    `;
  }

  /* --------------------------------------------------------------------------
     Componente Principal de la Aplicación
     -------------------------------------------------------------------------- */
  function App() {
    const defaultMY = useMemo(getDefaultMonthAndYear, []);
    const portfolioBackUrl = global.PORTFOLIO_BACK_URL || null;

    // 1. Parámetros de entrada
    const [month, setMonth] = useState(defaultMY.month);
    const [year, setYear] = useState(defaultMY.year);
    const [provinceCode, setProvinceCode] = useState('24'); // León
    const [municipality, setMunicipality] = useState('Villablino');
    const [municipalitySearch, setMunicipalitySearch] = useState('');
    const [customMunicipalityInput, setCustomMunicipalityInput] = useState('');
    const [showCustomMuniBox, setShowCustomMuniBox] = useState(false);
    const [municipalitiesList, setMunicipalitiesList] = useState(function () {
      return SpainData.sortSpanish(SpainData.getProvinceByCode('24').municipalities);
    });
    const [loadingMunicipalities, setLoadingMunicipalities] = useState(false);

    // Equipo médico: número, médicos por guardia/día, nombres reales, reglas y vacaciones por mes
    const [doctorCount, setDoctorCount] = useState(8);
    const [doctorsPerShift, setDoctorsPerShift] = useState(2);
    const [doctorNames, setDoctorNames] = useState(function () {
      return loadJsonStorage(NAMES_STORAGE_KEY, {});
    });
    const [doctorRules, setDoctorRules] = useState({});
    const [blockedDaysByMonth, setBlockedDaysByMonth] = useState(function () {
      return loadJsonStorage(BLOCKED_DAYS_STORAGE_KEY, {});
    });
    const [showSpecialRules, setShowSpecialRules] = useState(false);
    const [vacationModalDoctor, setVacationModalDoctor] = useState(null); // 'A'..'Z' | null

    // 2. Festivos oficiales + locales guardados + ediciones del mes
    const [officialHolidays, setOfficialHolidays] = useState({});
    const [holidaySource, setHolidaySource] = useState('loading');
    const [localOverridesByKey, setLocalOverridesByKey] = useState({});
    const [savedLocalRevision, setSavedLocalRevision] = useState(0);
    const [holidayModalOpen, setHolidayModalOpen] = useState(false);

    // 3. Historial de meses guardados y compensación del mes anterior
    const [monthlyHistory, setMonthlyHistory] = useState(function () {
      return loadJsonStorage(HISTORY_STORAGE_KEY, {});
    });
    const [prevManualByMonth, setPrevManualByMonth] = useState(function () {
      return loadJsonStorage(PREV_MANUAL_STORAGE_KEY, {});
    });
    const [carryoverPrefByMonth, setCarryoverPrefByMonth] = useState({}); // monthKey -> true/false override
    const [prevMonthModalOpen, setPrevMonthModalOpen] = useState(false);
    const [justSavedToast, setJustSavedToast] = useState(false);

    // 4. Estado del cuadrante, regeneración e intercambios manuales
    const [seed, setSeed] = useState(1);
    const [assignments, setAssignments] = useState(null);
    const [solverErrors, setSolverErrors] = useState([]);
    const [solverElapsedMs, setSolverElapsedMs] = useState(0);
    const [selectedSlot, setSelectedSlot] = useState(null);
    const [undoStack, setUndoStack] = useState([]);
    const [isManualEdited, setIsManualEdited] = useState(false);

    // 5. Estado de exportación
    const [exportingType, setExportingType] = useState(null);
    const [exportError, setExportError] = useState(null);

    const exportFullRef = useRef(null);
    const exportCalendarRef = useRef(null);
    const exportStatsRef = useRef(null);

    // Persistir nombres reales, vacaciones, historial y datos manuales del mes anterior
    useEffect(function () {
      saveJsonStorage(NAMES_STORAGE_KEY, doctorNames);
    }, [doctorNames]);

    useEffect(function () {
      saveJsonStorage(BLOCKED_DAYS_STORAGE_KEY, blockedDaysByMonth);
    }, [blockedDaysByMonth]);

    useEffect(function () {
      saveJsonStorage(HISTORY_STORAGE_KEY, monthlyHistory);
    }, [monthlyHistory]);

    useEffect(function () {
      saveJsonStorage(PREV_MANUAL_STORAGE_KEY, prevManualByMonth);
    }, [prevManualByMonth]);

    const province = useMemo(function () {
      return SpainData.getProvinceByCode(provinceCode);
    }, [provinceCode]);

    const monthName = SpainData.MONTHS_ES[month];
    const safeYear = Math.max(2000, Math.min(2099, Number(year) || defaultMY.year));
    const monthKey = safeYear + '-' + month;
    const prevDateObj = useMemo(function () {
      return new Date(safeYear, month - 1, 1);
    }, [safeYear, month]);
    const prevYear = prevDateObj.getFullYear();
    const prevMonthIndex = prevDateObj.getMonth();
    const prevMonthName = SpainData.MONTHS_ES[prevMonthIndex];
    const prevMonthKey = prevYear + '-' + prevMonthIndex;

    const savedPrevSnapshot = monthlyHistory[prevMonthKey] || null;
    const manualPrevForThisMonth = prevManualByMonth[monthKey] || null;
    const activePrevByDoctor = manualPrevForThisMonth || (savedPrevSnapshot ? savedPrevSnapshot.byDoctor : EMPTY_OBJ);

    // Activar compensación automáticamente si hay mes anterior guardado en historial o datos manuales, salvo que el usuario la desactive
    const hasAnyPrevData = useMemo(function () {
      return Object.keys(activePrevByDoctor).some(function (lbl) {
        const e = activePrevByDoctor[lbl];
        return e && (e.ord !== '' && e.ord !== undefined && e.ord !== null || e.esp !== '' && e.esp !== undefined && e.esp !== null);
      });
    }, [activePrevByDoctor]);

    const carryoverEnabled = carryoverPrefByMonth[monthKey] !== undefined
      ? carryoverPrefByMonth[monthKey]
      : hasAnyPrevData;

    const prevMonthCarryover = useMemo(function () {
      if (!carryoverEnabled || !hasAnyPrevData) return null;
      return { enabled: true, byDoctor: activePrevByDoctor };
    }, [carryoverEnabled, hasAnyPrevData, activePrevByDoctor]);

    const isCurrentMonthSaved = Boolean(monthlyHistory[monthKey]);

    const monthlyHistoryList = useMemo(function () {
      return Object.keys(monthlyHistory).map(function (k) {
        return monthlyHistory[k];
      }).sort(function (a, b) {
        return (b.year * 12 + b.month) - (a.year * 12 + a.month);
      });
    }, [monthlyHistory]);
    const overrideContextKey = safeYear + '-' + month + '-' + provinceCode + '-' + municipality;
    const currentLocalOverrides = localOverridesByKey[overrideContextKey] || EMPTY_OBJ;
    const currentMonthBlocked = blockedDaysByMonth[monthKey] || EMPTY_OBJ;

    // Cargar municipios completos de la provincia
    useEffect(function () {
      let active = true;
      const baseList = SpainData.sortSpanish(province.municipalities);
      setMunicipalitiesList(baseList);
      setMunicipalitySearch('');
      setShowCustomMuniBox(false);

      setMunicipality(function (prev) {
        if (baseList.indexOf(prev) !== -1) return prev;
        return baseList[0] || province.name;
      });

      setLoadingMunicipalities(true);
      SpainData.fetchProvinceMunicipalities(provinceCode).then(function (fullList) {
        if (!active) return;
        setMunicipalitiesList(fullList);
        setLoadingMunicipalities(false);
      });

      return function () { active = false; };
    }, [provinceCode, province]);

    // Cargar festivos oficiales (Nager.Date API + fallback BOE/CCAA)
    useEffect(function () {
      let active = true;
      setHolidaySource('loading');

      SpainHolidays.fetchHolidaysForYearAndCcaa(safeYear, province.ccaaCode).then(function (res) {
        if (!active) return;
        setOfficialHolidays(res.holidays || {});
        setHolidaySource(res.source);
      });

      return function () { active = false; };
    }, [safeYear, province.ccaaCode]);

    // Festivos locales anuales del municipio seleccionado (base BOP + guardados por usuario)
    const municipalityAnnualLocals = useMemo(function () {
      return SpainHolidays.getMunicipalityLocalHolidaysForYear(safeYear, municipality);
    }, [safeYear, municipality, savedLocalRevision]);

    // Construir los días del mes (clasificación 17h / 24h incluyendo festivos locales)
    const days = useMemo(function () {
      return SpainHolidays.buildMonthCalendar(safeYear, month, officialHolidays, municipality, currentLocalOverrides);
    }, [safeYear, month, officialHolidays, municipality, currentLocalOverrides, savedLocalRevision]);

    const localHolidaysInMonth = useMemo(function () {
      return days.filter(function (d) { return d.isLocalHoliday; });
    }, [days]);

    const doctorLabels = useMemo(function () {
      return Scheduler.getDoctorLabels(doctorCount);
    }, [doctorCount]);

    // Reglas puras de planificación (sin nombres, para que escribir nombres no regenere el cuadrante)
    const schedulingDoctorRules = useMemo(function () {
      const merged = {};
      doctorLabels.forEach(function (lbl) {
        const base = doctorRules[lbl] || EMPTY_OBJ;
        merged[lbl] = {
          fixedQuota: base.fixedQuota !== undefined ? base.fixedQuota : '',
          noSabados: Boolean(base.noSabados),
          noDomingos: Boolean(base.noDomingos),
          noFestivos: Boolean(base.noFestivos),
          blockedDays: currentMonthBlocked[lbl] || EMPTY_ARR
        };
      });
      return merged;
    }, [doctorLabels, doctorRules, currentMonthBlocked]);

    // Reglas completas con nombres reales para evaluación y visualización
    const combinedDoctorRules = useMemo(function () {
      const merged = {};
      doctorLabels.forEach(function (lbl) {
        merged[lbl] = Object.assign({}, schedulingDoctorRules[lbl], {
          name: doctorNames[lbl] || ''
        });
      });
      return merged;
    }, [doctorLabels, schedulingDoctorRules, doctorNames]);

    // Generar cuadrante automáticamente solo cuando cambian parámetros de planificación
    useEffect(function () {
      const res = Scheduler.generateSchedule(days, doctorCount, schedulingDoctorRules, seed, doctorsPerShift, prevMonthCarryover);
      setSelectedSlot(null);
      setUndoStack([]);
      setIsManualEdited(false);

      if (res.success) {
        setAssignments(res.assignments);
        setSolverErrors([]);
        setSolverElapsedMs(res.elapsedMs || 0);
      } else {
        setAssignments(null);
        setSolverErrors(res.errors || ['No se pudo generar el cuadrante.']);
      }
    }, [days, doctorCount, schedulingDoctorRules, seed, doctorsPerShift, prevMonthCarryover]);

    // Tecla Escape cancela selección de intercambio manual
    useEffect(function () {
      function onKeyDown(e) {
        if (e.key === 'Escape' && selectedSlot) {
          setSelectedSlot(null);
        }
      }
      window.addEventListener('keydown', onKeyDown);
      return function () { window.removeEventListener('keydown', onKeyDown); };
    }, [selectedSlot]);

    const evaluation = useMemo(function () {
      if (!assignments) return null;
      return Scheduler.evaluateSchedule(days, assignments, doctorCount, combinedDoctorRules, doctorsPerShift, prevMonthCarryover);
    }, [days, assignments, doctorCount, combinedDoctorRules, doctorsPerShift, prevMonthCarryover]);

    // Handlers de historial y compensación con el mes anterior
    const handleSaveMonthToHistory = useCallback(function () {
      if (!evaluation) return;
      const byDoc = {};
      evaluation.stats.forEach(function (st) {
        byDoc[st.label] = {
          ord: st.ordinarioCount,
          esp: st.shifts24hCount,
          sab: st.sabadoCount,
          dom: st.domingoCount,
          fest: st.festivoCount,
          totalShifts: st.totalShifts,
          totalHours: st.totalHours
        };
      });
      const snapshot = {
        key: monthKey,
        year: safeYear,
        month: month,
        monthName: monthName,
        municipality: municipality,
        doctorCount: doctorCount,
        doctorsPerShift: doctorsPerShift,
        savedAt: new Date().toISOString(),
        byDoctor: byDoc
      };
      setMonthlyHistory(function (prev) {
        return Object.assign({}, prev, { [monthKey]: snapshot });
      });
      setJustSavedToast(true);
      setTimeout(function () { setJustSavedToast(false); }, 2500);
    }, [evaluation, monthKey, safeYear, month, monthName, municipality, doctorCount, doctorsPerShift]);

    const handleToggleCarryover = useCallback(function (nextBool) {
      setCarryoverPrefByMonth(function (prev) {
        return Object.assign({}, prev, { [monthKey]: Boolean(nextBool) });
      });
    }, [monthKey]);

    const handleChangeDoctorPrev = useCallback(function (lbl, field, val) {
      const cleaned = val === '' ? '' : Math.max(0, parseInt(val, 10) || 0);
      setPrevManualByMonth(function (prev) {
        const baseMap = prev[monthKey]
          ? Object.assign({}, prev[monthKey])
          : (savedPrevSnapshot ? Object.assign({}, savedPrevSnapshot.byDoctor) : {});
        const curDoc = baseMap[lbl] ? Object.assign({}, baseMap[lbl]) : { ord: '', esp: '' };
        curDoc[field] = cleaned;
        baseMap[lbl] = curDoc;
        return Object.assign({}, prev, { [monthKey]: baseMap });
      });
      setCarryoverPrefByMonth(function (prev) {
        return Object.assign({}, prev, { [monthKey]: true });
      });
    }, [monthKey, savedPrevSnapshot]);

    const handleLoadPrevFromHistory = useCallback(function () {
      if (!savedPrevSnapshot) return;
      setPrevManualByMonth(function (prev) {
        const next = Object.assign({}, prev);
        delete next[monthKey];
        return next;
      });
      setCarryoverPrefByMonth(function (prev) {
        return Object.assign({}, prev, { [monthKey]: true });
      });
    }, [monthKey, savedPrevSnapshot]);

    const handleClearPrevData = useCallback(function () {
      setPrevManualByMonth(function (prev) {
        return Object.assign({}, prev, { [monthKey]: {} });
      });
      setCarryoverPrefByMonth(function (prev) {
        return Object.assign({}, prev, { [monthKey]: false });
      });
    }, [monthKey]);

    const handleDeleteHistoryEntry = useCallback(function (histKey) {
      setMonthlyHistory(function (prev) {
        const next = Object.assign({}, prev);
        delete next[histKey];
        return next;
      });
    }, []);

    const hasAnyDoctorName = useMemo(function () {
      return doctorLabels.some(function (lbl) { return Boolean(doctorNames[lbl] && doctorNames[lbl].trim()); });
    }, [doctorLabels, doctorNames]);

    const filteredMunicipalities = useMemo(function () {
      const q = municipalitySearch.trim().toLowerCase();
      if (!q) return municipalitiesList;
      return municipalitiesList.filter(function (m) {
        return m.toLowerCase().indexOf(q) !== -1;
      });
    }, [municipalitiesList, municipalitySearch]);

    const dayCounts = useMemo(function () {
      const c = { ordinario: 0, sabado: 0, domingo: 0, festivo: 0 };
      days.forEach(function (d) { c[d.type]++; });
      return c;
    }, [days]);

    const rulesSummary = useMemo(function () {
      let activeDoctors = 0;
      let fixedTotal = 0;
      let fixedDoctors = 0;
      let totalBlockedDays = 0;
      doctorLabels.forEach(function (lbl) {
        const r = combinedDoctorRules[lbl];
        if (!r) return;
        const hasQuota = r.fixedQuota !== '' && r.fixedQuota !== null && r.fixedQuota !== undefined && !isNaN(Number(r.fixedQuota));
        if (hasQuota) {
          fixedTotal += Math.max(0, Math.floor(Number(r.fixedQuota)));
          fixedDoctors++;
        }
        const blkCount = (r.blockedDays || []).length;
        totalBlockedDays += blkCount;
        if (hasQuota || r.noSabados || r.noDomingos || r.noFestivos || blkCount > 0) {
          activeDoctors++;
        }
      });
      return {
        activeDoctors: activeDoctors,
        fixedTotal: fixedTotal,
        fixedDoctors: fixedDoctors,
        freeDoctors: doctorCount - fixedDoctors,
        remainingSlots: days.length * doctorsPerShift - fixedTotal,
        totalBlockedDays: totalBlockedDays
      };
    }, [doctorLabels, combinedDoctorRules, doctorCount, days.length, doctorsPerShift]);

    const minRequiredDoctors = doctorsPerShift * 2;

    const handleDoctorsPerShiftChange = useCallback(function (nextVal) {
      const nextK = Math.max(1, Math.min(10, parseInt(nextVal, 10) || 1));
      setDoctorsPerShift(nextK);
      // Ajustar automáticamente el total de participantes si es menor al mínimo matemático (2 * K)
      setDoctorCount(function (prev) {
        const minNeeded = Math.min(26, nextK * 2);
        return prev < minNeeded ? minNeeded : prev;
      });
    }, []);

    // Handlers de nombres, reglas y vacaciones
    const updateDoctorName = useCallback(function (label, nameValue) {
      setDoctorNames(function (prev) {
        return Object.assign({}, prev, { [label]: nameValue });
      });
    }, []);

    const updateDoctorRule = useCallback(function (label, field, value) {
      setDoctorRules(function (prev) {
        const current = prev[label] || { fixedQuota: '', noSabados: false, noDomingos: false, noFestivos: false };
        return Object.assign({}, prev, {
          [label]: Object.assign({}, current, { [field]: value })
        });
      });
    }, []);

    const handleSetBlockedDays = useCallback(function (label, daysArr) {
      setBlockedDaysByMonth(function (prev) {
        const monthMap = Object.assign({}, prev[monthKey] || {});
        if (daysArr.length === 0) {
          delete monthMap[label];
        } else {
          monthMap[label] = daysArr;
        }
        return Object.assign({}, prev, { [monthKey]: monthMap });
      });
    }, [monthKey]);

    const clearAllDoctorRules = useCallback(function () {
      setDoctorRules({});
      setBlockedDaysByMonth(function (prev) {
        const next = Object.assign({}, prev);
        delete next[monthKey];
        return next;
      });
    }, [monthKey]);

    // Handlers de edición rápida de festivos locales (con guardado anual opcional)
    const handleToggleLocalHoliday = useCallback(function (dayObj, defaultLabel, rememberAnnual, month1Based) {
      if (dayObj.isFestivo) {
        // Desmarcar festivo (y quitar de guardados anuales si existía allí)
        SpainHolidays.removeRecurringLocalHoliday(municipality, month1Based, dayObj.day);
        setSavedLocalRevision(function (v) { return v + 1; });

        setLocalOverridesByKey(function (prev) {
          const currentMap = Object.assign({}, prev[overrideContextKey] || {});
          if (dayObj.autoHoliday && dayObj.autoHoliday.localSource !== 'guardado') {
            currentMap[dayObj.iso] = { enabled: false };
          } else {
            delete currentMap[dayObj.iso];
          }
          return Object.assign({}, prev, { [overrideContextKey]: currentMap });
        });
      } else {
        const labelText = (defaultLabel && defaultLabel.trim()) ? defaultLabel.trim() : 'Fiesta Local';
        if (rememberAnnual) {
          SpainHolidays.saveRecurringLocalHoliday(municipality, month1Based, dayObj.day, labelText);
          setSavedLocalRevision(function (v) { return v + 1; });
          // Limpiar override negativo si existía
          setLocalOverridesByKey(function (prev) {
            const currentMap = Object.assign({}, prev[overrideContextKey] || {});
            delete currentMap[dayObj.iso];
            return Object.assign({}, prev, { [overrideContextKey]: currentMap });
          });
        } else {
          setLocalOverridesByKey(function (prev) {
            const currentMap = Object.assign({}, prev[overrideContextKey] || {});
            currentMap[dayObj.iso] = { enabled: true, name: labelText };
            return Object.assign({}, prev, { [overrideContextKey]: currentMap });
          });
        }
      }
    }, [overrideContextKey, municipality]);

    const handleUpdateHolidayName = useCallback(function (iso, newName) {
      setLocalOverridesByKey(function (prev) {
        const currentMap = Object.assign({}, prev[overrideContextKey] || {});
        if (currentMap[iso]) {
          currentMap[iso] = Object.assign({}, currentMap[iso], { name: newName });
        }
        return Object.assign({}, prev, { [overrideContextKey]: currentMap });
      });
    }, [overrideContextKey]);

    const handleResetLocalOverrides = useCallback(function () {
      setLocalOverridesByKey(function (prev) {
        const next = Object.assign({}, prev);
        delete next[overrideContextKey];
        return next;
      });
    }, [overrideContextKey]);

    // Intercambio manual por clic
    const handleSlotClick = useCallback(function (dayIndex, slotIndex) {
      if (!assignments) return;
      if (!selectedSlot) {
        setSelectedSlot({ dayIndex: dayIndex, slotIndex: slotIndex });
        return;
      }

      if (selectedSlot.dayIndex === dayIndex && selectedSlot.slotIndex === slotIndex) {
        setSelectedSlot(null);
        return;
      }

      const d1 = selectedSlot.dayIndex;
      const s1 = selectedSlot.slotIndex;
      const d2 = dayIndex;
      const s2 = slotIndex;

      const nextAssignments = assignments.map(function (arr) { return arr.slice(); });
      const doc1 = nextAssignments[d1][s1];
      const doc2 = nextAssignments[d2][s2];

      nextAssignments[d1][s1] = doc2;
      nextAssignments[d2][s2] = doc1;

      setUndoStack(function (prev) { return prev.concat([assignments]); });
      setAssignments(nextAssignments);
      setIsManualEdited(true);
      setSelectedSlot(null);
    }, [assignments, selectedSlot]);

    const handleUndoSwap = useCallback(function () {
      setUndoStack(function (prev) {
        if (prev.length === 0) return prev;
        const previous = prev[prev.length - 1];
        setAssignments(previous);
        const rest = prev.slice(0, -1);
        if (rest.length === 0) setIsManualEdited(false);
        setSelectedSlot(null);
        return rest;
      });
    }, []);

    const handleRegenerate = useCallback(function () {
      setSeed(function (s) { return s + 1; });
    }, []);

    const handleAddCustomMunicipality = useCallback(function (e) {
      e.preventDefault();
      const val = customMunicipalityInput.trim();
      if (!val) return;
      setMunicipalitiesList(function (prev) {
        return SpainData.mergeUniqueMunicipalities(prev, [val]);
      });
      setMunicipality(val);
      setCustomMunicipalityInput('');
      setShowCustomMuniBox(false);
      setMunicipalitySearch('');
    }, [customMunicipalityInput]);

    const handleExport = useCallback(async function (format) {
      if (!assignments || exportingType) return;
      setSelectedSlot(null);
      setExportError(null);
      setExportingType(format);

      const meta = {
        monthName: monthName,
        year: safeYear,
        municipality: municipality,
        province: province.name
      };

      try {
        if (format === 'png') {
          await Exporter.exportAsPNG(exportFullRef.current, meta);
        } else {
          await Exporter.exportAsPDF(exportFullRef.current, exportCalendarRef.current, exportStatsRef.current, meta);
        }
      } catch (err) {
        setExportError(err && err.message ? err.message : 'Error al exportar el cuadrante.');
      } finally {
        setExportingType(null);
      }
    }, [assignments, exportingType, monthName, safeYear, municipality, province.name]);

    const leadingBlanks = days.length > 0 ? days[0].mondayIndex : 0;
    const totalCells = leadingBlanks + days.length;
    const trailingBlanks = (7 - (totalCells % 7)) % 7;

    const selectedDoctorLabel = selectedSlot && assignments
      ? doctorLabels[assignments[selectedSlot.dayIndex][selectedSlot.slotIndex]]
      : null;
    const selectedDoctorName = selectedDoctorLabel ? (doctorNames[selectedDoctorLabel] || '').trim() : '';

    return html`
      <div className="min-h-screen flex flex-col bg-slate-50">
        <!-- Barra Superior Institucional -->
        <header className="bg-white border-b border-slate-200 sticky top-0 z-30 no-print">
          <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              ${portfolioBackUrl && html`
                <a
                  href=${portfolioBackUrl}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-semibold text-slate-700 transition-colors"
                  title="Volver al portafolio y blog médico"
                >
                  <${IconArrowLeft} className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Portafolio</span>
                </a>
              `}
              <div className="w-10 h-10 rounded-xl bg-teal-700 text-white flex items-center justify-center shadow-xs shrink-0">
                <${IconMedicalCalendar} className="w-5 h-5" />
              </div>
              <div>
                <h1 className="font-display text-lg sm:text-xl font-extrabold text-slate-900 tracking-tight leading-tight">
                  Guardias Médicas <span className="text-teal-700">España</span>
                </h1>
                <p className="text-xs text-slate-500 font-medium">
                  Distribución equitativa con festivos nacionales, autonómicos y locales (17h / 24h)
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <span className=${'hidden lg:inline-flex items-center gap-1.5 text-xs font-medium px-2.5 py-1.5 rounded-full border ' + (
                holidaySource === 'nager'
                  ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                  : holidaySource === 'loading'
                    ? 'bg-slate-50 text-slate-600 border-slate-200'
                    : 'bg-sky-50 text-sky-800 border-sky-200'
              )}>
                <span className=${'w-2 h-2 rounded-full ' + (
                  holidaySource === 'nager' ? 'bg-emerald-500' : holidaySource === 'loading' ? 'bg-slate-400 animate-pulse' : 'bg-sky-500'
                )}></span>
                ${holidaySource === 'nager'
                  ? 'Nager.Date + Festivos Locales'
                  : holidaySource === 'loading'
                    ? 'Consultando calendario...'
                    : 'Calendario BOE + Locales'}
              </span>

              <button
                type="button"
                disabled=${!assignments || exportingType !== null}
                onClick=${function () { handleExport('png'); }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs sm:text-sm font-semibold border border-slate-300 bg-white text-slate-800 hover:bg-slate-50 hover:border-slate-400 disabled:opacity-50 disabled:cursor-not-allowed transition-colors cursor-pointer"
              >
                <${IconImage} className="w-4 h-4 text-teal-700" />
                <span>${exportingType === 'png' ? 'Generando PNG...' : 'Descargar PNG'}</span>
              </button>

              <button
                type="button"
                disabled=${!assignments || exportingType !== null}
                onClick=${function () { handleExport('pdf'); }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs sm:text-sm font-semibold bg-teal-700 hover:bg-teal-800 text-white shadow-xs disabled:opacity-50 disabled:cursor-not-allowed transition-colors cursor-pointer"
              >
                <${IconPdf} className="w-4 h-4" />
                <span>${exportingType === 'pdf' ? 'Generando PDF...' : 'Descargar PDF'}</span>
              </button>
            </div>
          </div>
        </header>

        <!-- Contenido Principal -->
        <main className="flex-1 max-w-[1440px] w-full mx-auto px-4 sm:px-6 py-6 grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">

          <!-- PANEL LATERAL: Configuración y Parámetros de Entrada -->
          <aside className="xl:col-span-3 space-y-5 xl:sticky xl:top-20 no-print">
            <section className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
              <div className="px-5 py-4 border-b border-slate-100 bg-slate-50/70">
                <h2 className="text-sm font-bold text-slate-900 uppercase tracking-wider flex items-center gap-2">
                  <span className="w-2 h-2 rounded-full bg-teal-600"></span>
                  Configuración del Cuadrante
                </h2>
              </div>

              <div className="p-5 space-y-4">
                <!-- Mes y Año -->
                <div className="grid grid-cols-5 gap-3">
                  <div className="col-span-3">
                    <label htmlFor="select-month" className="block text-xs font-semibold text-slate-700 mb-1.5">
                      Mes
                    </label>
                    <select
                      id="select-month"
                      value=${month}
                      onChange=${function (e) { setMonth(Number(e.target.value)); }}
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-600 focus:border-teal-600"
                    >
                      ${SpainData.MONTHS_ES.map(function (mName, idx) {
                        return html`<option key=${mName} value=${idx}>${mName}</option>`;
                      })}
                    </select>
                  </div>

                  <div className="col-span-2">
                    <label htmlFor="input-year" className="block text-xs font-semibold text-slate-700 mb-1.5">
                      Año
                    </label>
                    <input
                      id="input-year"
                      type="number"
                      min="2020"
                      max="2050"
                      value=${year}
                      onChange=${function (e) {
                        const v = parseInt(e.target.value, 10);
                        if (!isNaN(v)) setYear(v);
                      }}
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-900 tabular-nums focus:outline-none focus:ring-2 focus:ring-teal-600 focus:border-teal-600"
                    />
                  </div>
                </div>

                <!-- Provincia -->
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label htmlFor="select-province" className="block text-xs font-semibold text-slate-700">
                      Provincia (España)
                    </label>
                    <span className="text-[11px] font-medium text-teal-700 bg-teal-50 px-2 py-0.5 rounded-full">
                      ${province.ccaa}
                    </span>
                  </div>
                  <select
                    id="select-province"
                    value=${provinceCode}
                    onChange=${function (e) { setProvinceCode(e.target.value); }}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-600 focus:border-teal-600"
                  >
                    ${SpainData.SPAIN_PROVINCES.map(function (p) {
                      return html`<option key=${p.code} value=${p.code}>${p.name}</option>`;
                    })}
                  </select>
                </div>

                <!-- Localidad / Municipio dependiente -->
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <label htmlFor="select-municipality" className="block text-xs font-semibold text-slate-700">
                      Localidad / Municipio
                    </label>
                    <span className="text-[11px] text-slate-400 tabular-nums">
                      ${loadingMunicipalities ? 'Cargando INE...' : municipalitiesList.length + ' municipios'}
                    </span>
                  </div>

                  <input
                    id="search-municipality"
                    type="text"
                    value=${municipalitySearch}
                    onChange=${function (e) {
                      const q = e.target.value;
                      setMunicipalitySearch(q);
                      const matches = municipalitiesList.filter(function (m) {
                        return m.toLowerCase().indexOf(q.trim().toLowerCase()) !== -1;
                      });
                      if (matches.length === 1) {
                        setMunicipality(matches[0]);
                      }
                    }}
                    placeholder="Buscar municipio (ej. Villablino)..."
                    className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs text-slate-800 placeholder:text-slate-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-teal-600"
                  />

                  <select
                    id="select-municipality"
                    value=${municipality}
                    onChange=${function (e) { setMunicipality(e.target.value); }}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-600 focus:border-teal-600"
                  >
                    ${filteredMunicipalities.length === 0 ? html`
                      <option value=${municipality}>Sin coincidencias para "${municipalitySearch}"</option>
                    ` : filteredMunicipalities.map(function (mName) {
                      return html`<option key=${mName} value=${mName}>${mName}</option>`;
                    })}
                  </select>

                  <div className="flex items-center justify-between pt-0.5">
                    <button
                      type="button"
                      onClick=${function () { setShowCustomMuniBox(function (v) { return !v; }); }}
                      className="text-[11px] font-semibold text-teal-700 hover:text-teal-900 cursor-pointer"
                    >
                      ${showCustomMuniBox ? 'Cancelar municipio personalizado' : '+ Añadir otro municipio manualmente'}
                    </button>
                  </div>

                  ${showCustomMuniBox && html`
                    <form onSubmit=${handleAddCustomMunicipality} className="flex gap-1.5 pt-1">
                      <input
                        type="text"
                        value=${customMunicipalityInput}
                        onChange=${function (e) { setCustomMunicipalityInput(e.target.value); }}
                        placeholder="Nombre del municipio..."
                        className="flex-1 rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-teal-600"
                      />
                      <button type="submit" className="px-3 py-1.5 rounded-lg bg-teal-700 text-white text-xs font-semibold hover:bg-teal-800 cursor-pointer">
                        Añadir
                      </button>
                    </form>
                  `}
                </div>

                <!-- Médicos por guardia (día) -->
                <div className="pt-2 border-t border-slate-100">
                  <div className="flex items-center justify-between mb-1.5">
                    <label htmlFor="input-doctors-per-shift" className="block text-xs font-semibold text-slate-700">
                      Médicos por guardia (día)
                    </label>
                    <span className="text-[11px] font-bold text-sky-800 bg-sky-50 border border-sky-200 px-2 py-0.5 rounded-md tabular-nums">
                      ${doctorsPerShift === 1 ? '1 / día' : doctorsPerShift + ' / día'}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick=${function () { handleDoctorsPerShiftChange(doctorsPerShift - 1); }}
                      disabled=${doctorsPerShift <= 1}
                      className="w-10 h-10 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 font-bold text-lg text-slate-700 disabled:opacity-40 cursor-pointer"
                      aria-label="Reducir médicos por guardia"
                    >
                      −
                    </button>
                    <input
                      id="input-doctors-per-shift"
                      type="number"
                      min="1"
                      max="10"
                      value=${doctorsPerShift}
                      onChange=${function (e) {
                        const v = parseInt(e.target.value, 10);
                        if (!isNaN(v)) handleDoctorsPerShiftChange(v);
                      }}
                      className="flex-1 text-center rounded-lg border border-slate-300 bg-white px-3 py-2 text-base font-bold text-slate-900 tabular-nums focus:outline-none focus:ring-2 focus:ring-teal-600"
                    />
                    <button
                      type="button"
                      onClick=${function () { handleDoctorsPerShiftChange(doctorsPerShift + 1); }}
                      disabled=${doctorsPerShift >= 10}
                      className="w-10 h-10 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 font-bold text-lg text-slate-700 disabled:opacity-40 cursor-pointer"
                      aria-label="Aumentar médicos por guardia"
                    >
                      +
                    </button>
                  </div>
                  <p className="text-[11px] text-slate-500 mt-1">
                    Por defecto 2 (parejas). Admite de 1 hasta 10 médicos por guardia (ej. 6–7 en urgencias).
                  </p>
                </div>

                <!-- Participantes (Médicos) -->
                <div className="pt-2 border-t border-slate-100">
                  <div className="flex items-center justify-between mb-1.5">
                    <label htmlFor="input-doctors" className="block text-xs font-semibold text-slate-700">
                      Total médicos participantes
                    </label>
                    <span className="text-xs font-bold text-teal-800 bg-teal-50 px-2 py-0.5 rounded-md tabular-nums">
                      ${doctorLabels[0]} – ${doctorLabels[doctorLabels.length - 1]}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick=${function () { setDoctorCount(function (c) { return Math.max(minRequiredDoctors, c - 1); }); }}
                      disabled=${doctorCount <= minRequiredDoctors}
                      className="w-10 h-10 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 font-bold text-lg text-slate-700 disabled:opacity-40 cursor-pointer"
                      aria-label="Reducir médicos"
                    >
                      −
                    </button>
                    <input
                      id="input-doctors"
                      type="number"
                      min=${minRequiredDoctors}
                      max="26"
                      value=${doctorCount}
                      onChange=${function (e) {
                        const v = parseInt(e.target.value, 10);
                        if (!isNaN(v)) setDoctorCount(Math.max(2, Math.min(26, v)));
                      }}
                      className="flex-1 text-center rounded-lg border border-slate-300 bg-white px-3 py-2 text-base font-bold text-slate-900 tabular-nums focus:outline-none focus:ring-2 focus:ring-teal-600"
                    />
                    <button
                      type="button"
                      onClick=${function () { setDoctorCount(function (c) { return Math.min(26, c + 1); }); }}
                      disabled=${doctorCount >= 26}
                      className="w-10 h-10 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 font-bold text-lg text-slate-700 disabled:opacity-40 cursor-pointer"
                      aria-label="Aumentar médicos"
                    >
                      +
                    </button>
                  </div>
                  <p className="text-[11px] text-slate-500 mt-1 tabular-nums">
                    Mínimo ${minRequiredDoctors} médicos para cubrir ${doctorsPerShift} por día con descanso (máx. 26: A–Z).
                  </p>
                </div>

                <!-- Accesos rápidos -->
                <div className="pt-2 border-t border-slate-100 space-y-2.5">
                  <button
                    type="button"
                    onClick=${function () { setHolidayModalOpen(true); }}
                    className="w-full flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl bg-pink-50 hover:bg-pink-100 border border-pink-200 text-pink-900 text-xs font-bold transition-colors cursor-pointer"
                  >
                    <span className="flex items-center gap-2">
                      <${IconSparkleFlag} className="w-4 h-4 text-pink-600 shrink-0" />
                      <span>Edición rápida de festivos locales</span>
                    </span>
                    <span className="bg-white text-pink-800 border border-pink-200 px-2 py-0.5 rounded-full text-[11px] tabular-nums">
                      ${dayCounts.festivo}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick=${function () { setShowSpecialRules(function (v) { return !v; }); }}
                    className="w-full flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl bg-teal-50/70 hover:bg-teal-100/70 border border-teal-200 text-teal-950 text-xs font-bold transition-colors cursor-pointer"
                  >
                    <span className="flex items-center gap-2">
                      <${IconUsers} className="w-4 h-4 text-teal-700 shrink-0" />
                      <span>Nombres, vacaciones y reglas</span>
                    </span>
                    <span className=${'px-2 py-0.5 rounded-full text-[11px] tabular-nums ' + (rulesSummary.activeDoctors > 0 ? 'bg-teal-700 text-white' : 'bg-white text-teal-800 border border-teal-200')}>
                      ${rulesSummary.activeDoctors > 0 ? rulesSummary.activeDoctors + ' act.' : 'Editar'}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick=${function () { setPrevMonthModalOpen(true); }}
                    className=${'w-full flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl border text-xs font-bold transition-colors cursor-pointer ' + (
                      prevMonthCarryover
                        ? 'bg-indigo-50 hover:bg-indigo-100 border-indigo-300 text-indigo-950'
                        : 'bg-slate-50 hover:bg-slate-100 border-slate-200 text-slate-800'
                    )}
                  >
                    <span className="flex items-center gap-2">
                      <${IconScale} className=${'w-4 h-4 shrink-0 ' + (prevMonthCarryover ? 'text-indigo-600' : 'text-slate-500')} />
                      <span>Equilibrio mes anterior</span>
                    </span>
                    <span className=${'px-2 py-0.5 rounded-full text-[11px] ' + (prevMonthCarryover ? 'bg-indigo-700 text-white' : 'bg-white text-slate-600 border border-slate-200')}>
                      ${prevMonthCarryover ? 'Activo' : prevMonthName.slice(0, 3)}
                    </span>
                  </button>
                </div>
              </div>
            </section>

            <!-- Tarjeta de Festivos del Mes y Festivos Locales Detectados en el Municipio -->
            <section className="bg-white rounded-2xl border border-slate-200 shadow-xs p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  Festivos en ${monthName} ${safeYear}
                </h3>
                <span className="text-[11px] font-semibold text-pink-700">24h</span>
              </div>

              ${days.filter(function (d) { return d.isFestivo; }).length === 0 ? html`
                <p className="text-xs text-slate-500">
                  Sin festivos detectados en ${monthName}. Puedes añadir festivos locales en 1 clic.
                </p>
              ` : html`
                <ul className="space-y-1.5">
                  ${days.filter(function (d) { return d.isFestivo; }).map(function (d) {
                    return html`
                      <li key=${d.iso} className=${'flex items-center justify-between gap-2 text-xs rounded-lg px-2.5 py-1.5 border ' + (d.isLocalHoliday ? 'bg-fuchsia-50 border-fuchsia-200' : 'bg-pink-50/70 border-pink-100')}>
                        <span className="font-bold text-pink-950 tabular-nums shrink-0">${d.day} ${monthName.slice(0, 3)}</span>
                        <span className="text-slate-800 truncate flex-1 font-medium">${d.holidayName}</span>
                        <span className=${'text-[10px] font-bold shrink-0 px-1.5 py-0.5 rounded-full ' + (d.isLocalHoliday ? 'bg-fuchsia-200 text-fuchsia-950' : 'text-pink-700')}>
                          ${d.isLocalHoliday ? '★ Local' : d.holidayScope}
                        </span>
                      </li>
                    `;
                  })}
                </ul>
              `}

              <!-- Festivos locales anuales detectados para el municipio seleccionado -->
              <div className="pt-2.5 border-t border-slate-100 space-y-2">
                <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 flex items-center justify-between">
                  <span>Festivos locales · ${municipality}</span>
                  <span className="text-fuchsia-700">${safeYear}</span>
                </p>

                ${municipalityAnnualLocals.annualList.length > 0 ? html`
                  <div className="space-y-1">
                    ${municipalityAnnualLocals.annualList.map(function (lh) {
                      const mShort = SpainData.MONTHS_ES[lh.month - 1].slice(0, 3);
                      const isThisMonth = (lh.month - 1) === month;
                      return html`
                        <button
                          key=${lh.date}
                          type="button"
                          onClick=${function () { setMonth(lh.month - 1); }}
                          title="Ir a este mes para ver el festivo local en el cuadrante"
                          className=${'w-full flex items-center justify-between gap-2 text-left text-[11px] px-2.5 py-1.5 rounded-lg border transition-colors cursor-pointer ' + (
                            isThisMonth
                              ? 'bg-fuchsia-100/80 border-fuchsia-300 text-fuchsia-950 font-bold'
                              : 'bg-slate-50 hover:bg-pink-50 border-slate-200 text-slate-700'
                          )}
                        >
                          <span className="tabular-nums font-bold shrink-0">★ ${lh.day} ${mShort}</span>
                          <span className="truncate flex-1">${lh.name}</span>
                          ${isThisMonth && html`<span className="text-[10px] bg-fuchsia-700 text-white px-1.5 py-0.2 rounded-full shrink-0">Este mes</span>`}
                        </button>
                      `;
                    })}
                  </div>
                ` : html`
                  <div className="bg-slate-50 border border-dashed border-slate-300 rounded-lg p-2.5 text-[11px] text-slate-600 space-y-1.5">
                    <p>No constan festivos locales preconfigurados para <strong>${municipality}</strong>.</p>
                    <button
                      type="button"
                      onClick=${function () { setHolidayModalOpen(true); }}
                      className="text-pink-700 hover:text-pink-900 font-bold underline cursor-pointer"
                    >
                      + Añadir sus 2 festivos locales (se recordarán cada año)
                    </button>
                  </div>
                `}
              </div>
            </section>
          </aside>

          <!-- COLUMNA PRINCIPAL -->
          <div className="xl:col-span-9 space-y-5 min-w-0">

            <!-- Banner Destacado cuando el mes contiene Festivo(s) Local(es) del municipio -->
            ${localHolidaysInMonth.length > 0 && html`
              <div className="bg-gradient-to-r from-fuchsia-50 via-pink-50 to-white border border-fuchsia-200 rounded-2xl px-4 py-3 flex flex-wrap items-center justify-between gap-3 shadow-2xs no-print">
                <div className="flex items-start sm:items-center gap-3">
                  <span className="inline-flex items-center justify-center w-8 h-8 rounded-xl bg-fuchsia-600 text-white shrink-0 shadow-2xs">
                    <${IconSparkleFlag} className="w-4 h-4" />
                  </span>
                  <div className="text-xs sm:text-sm text-fuchsia-950">
                    <p className="font-bold">
                      ${localHolidaysInMonth.length === 1
                        ? 'Festivo local detectado en ' + municipality + ':'
                        : localHolidaysInMonth.length + ' festivos locales detectados en ' + municipality + ':'}
                    </p>
                    <p className="text-xs text-fuchsia-900 mt-0.5">
                      ${localHolidaysInMonth.map(function (lh) {
                        return lh.day + ' ' + monthName + ' (' + lh.holidayName + ' · 24h)';
                      }).join(' · ')} — Aplicado automáticamente como guardia festiva de 24h en la distribución equitativa.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick=${function () { setHolidayModalOpen(true); }}
                  className="text-xs font-bold text-fuchsia-800 hover:text-fuchsia-950 bg-white border border-fuchsia-200 px-3 py-1.5 rounded-lg cursor-pointer shrink-0"
                >
                  Editar festivos
                </button>
              </div>
            `}

            <!-- Sección Desplegable: Equipo Médico, Nombres, Vacaciones y Condiciones Especiales -->
            <section className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden no-print">
              <button
                type="button"
                onClick=${function () { setShowSpecialRules(function (v) { return !v; }); }}
                className="w-full px-5 py-3.5 flex items-center justify-between gap-4 hover:bg-slate-50/80 transition-colors cursor-pointer text-left"
              >
                <div className="flex items-center gap-3">
                  <div className="w-8 h-8 rounded-lg bg-teal-50 text-teal-700 flex items-center justify-center shrink-0">
                    <${IconUsers} className="w-4 h-4" />
                  </div>
                  <div>
                    <h2 className="text-sm font-bold text-slate-900 flex flex-wrap items-center gap-2">
                      <span>Equipo Médico, Nombres y Condiciones Especiales (A–${doctorLabels[doctorLabels.length - 1]})</span>
                      ${rulesSummary.activeDoctors > 0 && html`
                        <span className="text-[11px] font-bold bg-teal-100 text-teal-800 px-2 py-0.5 rounded-full">
                          ${rulesSummary.activeDoctors} con reglas
                        </span>
                      `}
                      ${rulesSummary.totalBlockedDays > 0 && html`
                        <span className="text-[11px] font-bold bg-rose-100 text-rose-800 px-2 py-0.5 rounded-full">
                          ${rulesSummary.totalBlockedDays}d vacaciones
                        </span>
                      `}
                    </h2>
                    <p className="text-xs text-slate-500">
                      Escribe los nombres reales junto a cada letra, bloquea días de vacaciones, fija cupos o excluye sábados, domingos y festivos.
                    </p>
                  </div>
                </div>
                <${IconChevron} open=${showSpecialRules} className="w-5 h-5 text-slate-400 shrink-0" />
              </button>

              ${showSpecialRules && html`
                <div className="border-t border-slate-200 p-5 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3 bg-slate-50 px-4 py-2.5 rounded-xl border border-slate-200 text-xs">
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-slate-700 tabular-nums">
                      <span>Turnos del mes: <strong>${days.length * doctorsPerShift}</strong> (${days.length} días × ${doctorsPerShift})</span>
                      <span>Cupos fijos: <strong>${rulesSummary.fixedTotal}</strong> (${rulesSummary.fixedDoctors} méd.)</span>
                      <span>Resto equitativo: <strong>${rulesSummary.remainingSlots}</strong> turnos entre <strong>${rulesSummary.freeDoctors}</strong> médicos</span>
                    </div>
                    ${rulesSummary.activeDoctors > 0 && html`
                      <button
                        type="button"
                        onClick=${clearAllDoctorRules}
                        className="text-xs font-semibold text-rose-700 hover:text-rose-900 underline cursor-pointer"
                      >
                        Limpiar restricciones y vacaciones del mes
                      </button>
                    `}
                  </div>

                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="border-b border-slate-200 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                          <th className="py-2 px-2.5">Médico / Nombre real</th>
                          <th className="py-2 px-2.5">Vacaciones (${monthName.slice(0, 3)})</th>
                          <th className="py-2 px-2.5">Cupo fijo</th>
                          <th className="py-2 px-2 text-center">No Sáb</th>
                          <th className="py-2 px-2 text-center">No Dom</th>
                          <th className="py-2 px-2 text-center">No Fest</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 text-sm">
                        ${doctorLabels.map(function (label, idx) {
                          const r = combinedDoctorRules[label];
                          const blocked = r.blockedDays || [];
                          const blockedSummary = Scheduler.formatBlockedDaysSummary(blocked);
                          return html`
                            <tr key=${label} className="hover:bg-slate-50/70">
                              <!-- Letra + input de nombre real -->
                              <td className="py-2 px-2.5">
                                <div className="flex items-center gap-2">
                                  <span
                                    className="w-7 h-7 rounded-lg text-white font-extrabold text-xs flex items-center justify-center shadow-2xs shrink-0"
                                    style=${{ backgroundColor: DOCTOR_BADGE_COLORS[idx % DOCTOR_BADGE_COLORS.length] }}
                                  >
                                    ${label}
                                  </span>
                                  <input
                                    type="text"
                                    value=${doctorNames[label] || ''}
                                    onChange=${function (e) { updateDoctorName(label, e.target.value); }}
                                    placeholder=${'Nombre (Médico ' + label + ')'}
                                    className="w-40 sm:w-44 rounded-lg border border-slate-200 bg-slate-50 focus:bg-white px-2.5 py-1 text-xs font-medium text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-600"
                                  />
                                </div>
                              </td>

                              <!-- Vacaciones / Días concretos bloqueados -->
                              <td className="py-2 px-2.5">
                                <button
                                  type="button"
                                  onClick=${function () { setVacationModalDoctor(label); }}
                                  className=${'inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-xs font-semibold transition-colors cursor-pointer ' + (
                                    blocked.length > 0
                                      ? 'bg-rose-50 border-rose-300 text-rose-900 hover:bg-rose-100'
                                      : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
                                  )}
                                >
                                  <${IconCalendarX} className=${'w-3.5 h-3.5 shrink-0 ' + (blocked.length > 0 ? 'text-rose-600' : 'text-slate-400')} />
                                  <span className="truncate max-w-[130px] tabular-nums">
                                    ${blocked.length > 0 ? blockedSummary + ' (' + blocked.length + 'd)' : 'Bloquear días'}
                                  </span>
                                </button>
                              </td>

                              <!-- Cupo fijo -->
                              <td className="py-2 px-2.5">
                                <div className="flex items-center gap-1.5">
                                  <input
                                    type="number"
                                    min="0"
                                    max=${Math.ceil(days.length / 2)}
                                    placeholder="Auto"
                                    value=${r.fixedQuota}
                                    onChange=${function (e) {
                                      const val = e.target.value;
                                      updateDoctorRule(label, 'fixedQuota', val === '' ? '' : Math.max(0, parseInt(val, 10) || 0));
                                    }}
                                    className="w-20 rounded-lg border border-slate-300 px-2 py-1 text-xs font-semibold text-slate-900 tabular-nums focus:outline-none focus:ring-2 focus:ring-teal-600"
                                  />
                                  ${r.fixedQuota !== '' && r.fixedQuota !== null && r.fixedQuota !== undefined && html`
                                    <button
                                      type="button"
                                      onClick=${function () { updateDoctorRule(label, 'fixedQuota', ''); }}
                                      className="text-[11px] text-slate-400 hover:text-slate-700 cursor-pointer"
                                      title="Volver a reparto automático"
                                    >
                                      ✕
                                    </button>
                                  `}
                                </div>
                              </td>

                              <!-- Exclusiones -->
                              <td className="py-2 px-2 text-center">
                                <input
                                  type="checkbox"
                                  checked=${Boolean(r.noSabados)}
                                  onChange=${function (e) { updateDoctorRule(label, 'noSabados', e.target.checked); }}
                                  className="w-4 h-4 rounded border-slate-300 text-teal-700 focus:ring-teal-600 cursor-pointer"
                                />
                              </td>
                              <td className="py-2 px-2 text-center">
                                <input
                                  type="checkbox"
                                  checked=${Boolean(r.noDomingos)}
                                  onChange=${function (e) { updateDoctorRule(label, 'noDomingos', e.target.checked); }}
                                  className="w-4 h-4 rounded border-slate-300 text-teal-700 focus:ring-teal-600 cursor-pointer"
                                />
                              </td>
                              <td className="py-2 px-2 text-center">
                                <input
                                  type="checkbox"
                                  checked=${Boolean(r.noFestivos)}
                                  onChange=${function (e) { updateDoctorRule(label, 'noFestivos', e.target.checked); }}
                                  className="w-4 h-4 rounded border-slate-300 text-teal-700 focus:ring-teal-600 cursor-pointer"
                                />
                              </td>
                            </tr>
                          `;
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              `}
            </section>

            <!-- Barra de Herramientas del Cuadrante -->
            <div className="flex flex-wrap items-center justify-between gap-3 bg-white px-4 py-3 rounded-2xl border border-slate-200 shadow-xs no-print">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick=${handleRegenerate}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs sm:text-sm font-semibold shadow-xs transition-colors cursor-pointer"
                >
                  <${IconRefresh} className="w-4 h-4" />
                  <span>Regenerar combinación</span>
                </button>

                <button
                  type="button"
                  onClick=${function () { setHolidayModalOpen(true); }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-pink-50 hover:bg-pink-100 border border-pink-200 text-pink-900 text-xs sm:text-sm font-semibold transition-colors cursor-pointer"
                >
                  <${IconSparkleFlag} className="w-4 h-4 text-pink-600" />
                  <span>Festivos locales</span>
                </button>

                <button
                  type="button"
                  onClick=${function () { setPrevMonthModalOpen(true); }}
                  className=${'inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border text-xs sm:text-sm font-semibold transition-colors cursor-pointer ' + (
                    prevMonthCarryover
                      ? 'bg-indigo-50 hover:bg-indigo-100 border-indigo-300 text-indigo-950'
                      : 'bg-slate-50 hover:bg-slate-100 border-slate-200 text-slate-800'
                  )}
                >
                  <${IconScale} className=${'w-4 h-4 ' + (prevMonthCarryover ? 'text-indigo-600' : 'text-slate-500')} />
                  <span>${prevMonthCarryover ? 'Compensando ' + prevMonthName.slice(0, 3) : 'Mes anterior'}</span>
                </button>

                <button
                  type="button"
                  disabled=${!evaluation}
                  onClick=${handleSaveMonthToHistory}
                  title="Guarda el reparto de este mes en el navegador para equilibrar automáticamente el mes siguiente"
                  className=${'inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border text-xs sm:text-sm font-semibold transition-colors disabled:opacity-50 cursor-pointer ' + (
                    justSavedToast || isCurrentMonthSaved
                      ? 'bg-emerald-50 hover:bg-emerald-100 border-emerald-300 text-emerald-900'
                      : 'bg-white hover:bg-slate-50 border-slate-300 text-slate-800'
                  )}
                >
                  <${justSavedToast ? IconCheck : IconSave} className="w-4 h-4 text-emerald-700" />
                  <span>${justSavedToast ? monthName + ' guardado' : isCurrentMonthSaved ? 'Actualizar ' + monthName.slice(0, 3) : 'Guardar mes'}</span>
                </button>

                ${undoStack.length > 0 && html`
                  <button
                    type="button"
                    onClick=${handleUndoSwap}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-amber-50 hover:bg-amber-100 border border-amber-200 text-amber-900 text-xs font-semibold transition-colors cursor-pointer"
                  >
                    <${IconUndo} className="w-3.5 h-3.5" />
                    <span>Deshacer intercambio (${undoStack.length})</span>
                  </button>
                `}
              </div>

              <div className="flex items-center gap-2 text-xs text-slate-500">
                ${isManualEdited ? html`
                  <span className="inline-flex items-center gap-1 bg-amber-50 text-amber-800 border border-amber-200 px-2.5 py-1 rounded-full font-semibold">
                    Editado manualmente
                  </span>
                ` : assignments && html`
                  <span className="hidden sm:inline-flex items-center gap-1 text-emerald-700 bg-emerald-50 border border-emerald-200 px-2.5 py-1 rounded-full font-semibold">
                    <${IconCheck} className="w-3.5 h-3.5" />
                    Optimizado en ${solverElapsedMs} ms
                  </span>
                `}
                <span className="hidden md:inline text-slate-400">
                  Clic en dos médicos para intercambiarlos
                </span>
              </div>
            </div>

            <!-- Banner de compensación activa con el mes anterior -->
            ${prevMonthCarryover && evaluation && html`
              <div className="bg-gradient-to-r from-indigo-50 via-sky-50 to-white border border-indigo-200 rounded-2xl px-4 py-3 flex flex-wrap items-center justify-between gap-3 shadow-2xs no-print">
                <div className="flex items-start sm:items-center gap-3">
                  <span className="inline-flex items-center justify-center w-8 h-8 rounded-xl bg-indigo-600 text-white shrink-0">
                    <${IconScale} className="w-4 h-4" />
                  </span>
                  <div className="text-xs sm:text-sm text-indigo-950">
                    <p className="font-bold">
                      Compensación activa con ${prevMonthName} ${prevYear}
                    </p>
                    <p className="text-xs text-indigo-900 mt-0.5 tabular-nums">
                      Equilibrando guardias ordinarias (17h) y especiales (24h) acumuladas · Acumulado 2 meses → Especiales (24h): <strong>${evaluation.cumEspMin}–${evaluation.cumEspMax}</strong> · Ordinarias (17h): <strong>${evaluation.cumOrdMin}–${evaluation.cumOrdMax}</strong>.
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick=${function () { setPrevMonthModalOpen(true); }}
                    className="text-xs font-bold text-indigo-800 hover:text-indigo-950 bg-white border border-indigo-200 px-3 py-1.5 rounded-lg cursor-pointer"
                  >
                    Ver / editar
                  </button>
                  <button
                    type="button"
                    onClick=${function () { handleToggleCarryover(false); }}
                    className="text-xs font-semibold text-slate-600 hover:text-slate-900 px-2 py-1.5 cursor-pointer"
                  >
                    Desactivar
                  </button>
                </div>
              </div>
            `}

            <!-- Banner de intercambio manual activo -->
            ${selectedSlot && html`
              <div className="bg-teal-700 text-white px-4 py-3 rounded-xl shadow-md flex flex-wrap items-center justify-between gap-3 no-print">
                <div className="text-xs sm:text-sm font-medium flex items-center gap-2">
                  <span className="inline-flex items-center justify-center w-6 h-6 rounded-md bg-white text-teal-800 font-extrabold text-xs">
                    ${selectedDoctorLabel}
                  </span>
                  <span>
                    <strong>Médico ${selectedDoctorLabel}${selectedDoctorName ? ' (' + selectedDoctorName + ')' : ''}</strong> (día ${days[selectedSlot.dayIndex].day}) seleccionado. Haz clic en otro médico del calendario para intercambiarlos.
                  </span>
                </div>
                <button
                  type="button"
                  onClick=${function () { setSelectedSlot(null); }}
                  className="text-xs font-bold bg-white/15 hover:bg-white/25 px-3 py-1.5 rounded-lg cursor-pointer"
                >
                  Cancelar (Esc)
                </button>
              </div>
            `}

            ${exportError && html`
              <div className="bg-red-50 border border-red-200 text-red-800 px-4 py-3 rounded-xl text-xs font-medium flex items-center justify-between gap-3 no-print">
                <span>${exportError}</span>
                <button type="button" onClick=${function () { setExportError(null); }} className="font-bold cursor-pointer">✕</button>
              </div>
            `}

            ${evaluation && evaluation.conflicts.length > 0 && html`
              <div className="bg-amber-50 border border-amber-300 rounded-2xl p-4 space-y-2 no-print">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-bold text-amber-900 flex items-center gap-2">
                    <${IconAlert} className="w-4 h-4 text-amber-600" />
                    Aviso: el ajuste manual incumple ${evaluation.conflicts.length} ${evaluation.conflicts.length === 1 ? 'regla' : 'reglas'}
                  </h3>
                  ${undoStack.length > 0 && html`
                    <button
                      type="button"
                      onClick=${handleUndoSwap}
                      className="text-xs font-bold text-amber-900 bg-amber-200/70 hover:bg-amber-200 px-3 py-1 rounded-lg cursor-pointer"
                    >
                      Deshacer último intercambio
                    </button>
                  `}
                </div>
                <ul className="list-disc list-inside text-xs text-amber-900 space-y-0.5">
                  ${evaluation.conflicts.slice(0, 6).map(function (c, i) {
                    return html`<li key=${i}>${c.message}</li>`;
                  })}
                </ul>
              </div>
            `}

            ${solverErrors.length > 0 && html`
              <div className="bg-red-50 border border-red-200 rounded-2xl p-6 space-y-3">
                <h3 className="text-base font-bold text-red-900 flex items-center gap-2">
                  <${IconAlert} className="w-5 h-5 text-red-600" />
                  No es posible generar el cuadrante con las restricciones actuales
                </h3>
                <ul className="list-disc list-inside text-sm text-red-800 space-y-1">
                  ${solverErrors.map(function (err, idx) {
                    return html`<li key=${idx}>${err}</li>`;
                  })}
                </ul>
                <div className="pt-2 flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick=${function () { setShowSpecialRules(true); }}
                    className="px-3.5 py-2 rounded-lg bg-red-700 hover:bg-red-800 text-white text-xs font-semibold cursor-pointer"
                  >
                    Revisar vacaciones y condiciones especiales
                  </button>
                  <button
                    type="button"
                    onClick=${clearAllDoctorRules}
                    className="px-3.5 py-2 rounded-lg bg-white border border-red-300 text-red-800 hover:bg-red-100 text-xs font-semibold cursor-pointer"
                  >
                    Limpiar restricciones del mes
                  </button>
                </div>
              </div>
            `}

            <!-- ==============================================================
                 ÁREA EXPORTABLE (PNG y PDF): Cabecera + Calendario + Estadísticas
                 ============================================================== -->
            ${assignments && evaluation && html`
              <div ref=${exportFullRef} className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">

                <!-- SECCIÓN 1 EXPORTABLE: Cabecera + Leyenda de Nombres + Calendario -->
                <div ref=${exportCalendarRef} className="p-5 sm:p-6 bg-white">
                  <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-4 mb-4 border-b border-slate-200">
                    <div>
                      <p className="text-[11px] font-bold uppercase tracking-widest text-teal-700 mb-1">
                        Cuadrante Mensual de Guardias Médicas
                      </p>
                      <h2 className="font-display text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight leading-none">
                        ${monthName} ${safeYear}
                      </h2>
                      <p className="text-sm font-medium text-slate-600 mt-1.5 flex flex-wrap items-center gap-2">
                        <span>${municipality} · ${province.name} <span className="text-slate-400">(${province.ccaa})</span></span>
                        <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-bold bg-teal-50 text-teal-800 border border-teal-200 tabular-nums">
                          ${doctorsPerShift} ${doctorsPerShift === 1 ? 'médico / guardia' : 'médicos / guardia'}
                        </span>
                      </p>
                    </div>

                    <!-- Leyenda obligatoria de colores -->
                    <div className="flex flex-wrap items-center gap-2">
                      <div className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-700">
                        <span className="w-3.5 h-3.5 rounded-xs border border-slate-400" style=${{ backgroundColor: '#FFFFFF' }}></span>
                        <span>Ordinario · 17h</span>
                      </div>
                      <div className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-blue-300 text-xs font-semibold text-blue-950" style=${{ backgroundColor: '#DBEAFE' }}>
                        <span className="w-3.5 h-3.5 rounded-xs border border-blue-400" style=${{ backgroundColor: '#DBEAFE' }}></span>
                        <span>Sábado · 24h</span>
                      </div>
                      <div className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-pink-300 text-xs font-semibold text-pink-950" style=${{ backgroundColor: '#FCE7F3' }}>
                        <span className="w-3.5 h-3.5 rounded-xs border border-pink-400" style=${{ backgroundColor: '#FCE7F3' }}></span>
                        <span>Domingo / Festivo · 24h</span>
                      </div>
                    </div>
                  </div>

                  <!-- Leyenda del equipo médico (visible cuando hay nombres reales configurados) -->
                  ${hasAnyDoctorName && html`
                    <div className="flex flex-wrap items-center gap-2 mb-4 px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs">
                      <span className="font-bold text-slate-500 uppercase tracking-wider text-[10px] mr-1">Equipo:</span>
                      ${doctorLabels.map(function (lbl, idx) {
                        const nm = (doctorNames[lbl] || '').trim();
                        return html`
                          <span key=${lbl} className="inline-flex items-center gap-1.5 bg-white border border-slate-200 rounded-md px-2 py-0.5">
                            <span
                              className="w-4 h-4 rounded text-[10px] font-extrabold text-white inline-flex items-center justify-center"
                              style=${{ backgroundColor: DOCTOR_BADGE_COLORS[idx % DOCTOR_BADGE_COLORS.length] }}
                            >
                              ${lbl}
                            </span>
                            <span className="font-semibold text-slate-800">${nm || 'Médico ' + lbl}</span>
                          </span>
                        `;
                      })}
                    </div>
                  `}

                  <!-- Cuadrícula del calendario (Lunes a Domingo) -->
                  <div className="overflow-x-auto">
                    <div className="min-w-[540px]">
                      <div className="calendar-grid gap-1 sm:gap-1.5 mb-1.5">
                        ${SpainData.WEEKDAYS_FULL_ES.map(function (wd, idx) {
                          const headerClass = idx === 5
                            ? 'bg-blue-100/90 text-blue-900 border-blue-200'
                            : idx === 6
                              ? 'bg-pink-100/90 text-pink-900 border-pink-200'
                              : 'bg-slate-100 text-slate-700 border-slate-200';
                          return html`
                            <div key=${wd} className=${'text-center text-[11px] sm:text-xs font-bold uppercase tracking-wider py-2 rounded-lg border ' + headerClass}>
                              <span className="hidden sm:inline">${wd}</span>
                              <span className="sm:hidden">${SpainData.WEEKDAYS_SHORT_ES[idx]}</span>
                            </div>
                          `;
                        })}
                      </div>

                      <div className="calendar-grid gap-1 sm:gap-1.5">
                        ${Array.from({ length: leadingBlanks }).map(function (_, i) {
                          return html`<div key=${'lead-' + i} className="calendar-cell cell-empty rounded-xl border"></div>`;
                        })}

                        ${days.map(function (dayObj, dayIdx) {
                          const daySlots = assignments[dayIdx] || [];
                          const slotCount = daySlots.length;

                          const cellBgStyle = dayObj.type === 'ordinario'
                            ? { backgroundColor: '#FFFFFF' }
                            : dayObj.type === 'sabado'
                              ? { backgroundColor: '#DBEAFE' }
                              : { backgroundColor: '#FCE7F3' };

                          const cellClass = dayObj.type === 'ordinario'
                            ? 'cell-ordinario'
                            : dayObj.type === 'sabado'
                              ? 'cell-sabado'
                              : 'cell-domingo';

                          const badgeClass = dayObj.type === 'ordinario'
                            ? 'bg-slate-100 text-slate-600'
                            : dayObj.type === 'sabado'
                              ? 'bg-blue-200/80 text-blue-950'
                              : dayObj.isLocalHoliday
                                ? 'bg-fuchsia-200 text-fuchsia-950'
                                : 'bg-pink-200/80 text-pink-950';

                          const docA = slotCount >= 1 ? doctorLabels[daySlots[0]] : '';
                          const docB = slotCount >= 2 ? doctorLabels[daySlots[1]] : '';
                          const nameA = docA ? (doctorNames[docA] || '').trim() : '';
                          const nameB = docB ? (doctorNames[docB] || '').trim() : '';

                          return html`
                            <div
                              key=${dayObj.iso}
                              style=${cellBgStyle}
                              className=${'calendar-cell rounded-xl border p-1.5 sm:p-2 flex flex-col justify-between relative ' + cellClass}
                            >
                              <!-- Fila superior -->
                              <div className="flex items-start justify-between gap-1">
                                <span className="text-xs sm:text-sm font-extrabold text-slate-900 leading-none tabular-nums">
                                  ${dayObj.day}
                                </span>
                                <span className=${'text-[9px] sm:text-[10px] font-bold px-1.5 py-0.5 rounded-md leading-none tabular-nums shrink-0 ' + badgeClass}>
                                  ${dayObj.isLocalHoliday ? '★ Local · 24h' : dayObj.isFestivo ? 'Fest · 24h' : dayObj.hours + 'h'}
                                </span>
                              </div>

                              <!-- Nombre del festivo si aplica -->
                              ${dayObj.holidayName ? html`
                                <div
                                  title=${dayObj.holidayName + ' (' + dayObj.holidayScope + ')'}
                                  className="text-[9px] sm:text-[10px] font-semibold text-pink-900 leading-[1.15] mt-1 text-center break-words line-clamp-2"
                                >
                                  ${dayObj.holidayName}
                                </div>
                              ` : html`<div className="h-1"></div>`}

                              <!-- Centro: Médicos asignados (diseño adaptable de 1 a 10 médicos por guardia) -->
                              <div className="my-auto py-0.5">
                                ${slotCount === 1 ? html`
                                  <div className="flex flex-col items-center justify-center">
                                    <button
                                      type="button"
                                      onClick=${function () { handleSlotClick(dayIdx, 0); }}
                                      title=${(nameA ? 'Médico ' + docA + ' (' + nameA + ')' : 'Médico ' + docA) + ' · Clic para intercambiar'}
                                      className=${'doctor-slot-btn min-w-[38px] h-10 px-2 rounded-lg flex items-center justify-center font-display text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-950 ' + (
                                        (selectedSlot && selectedSlot.dayIndex === dayIdx && selectedSlot.slotIndex === 0)
                                          ? 'doctor-slot-selected'
                                          : evaluation.conflictDaySlots[dayIdx + '-0']
                                            ? 'doctor-slot-conflict'
                                            : 'hover:bg-slate-900/10'
                                      )}
                                    >
                                      ${docA}
                                    </button>
                                    ${nameA && html`
                                      <div title=${nameA} className="text-[9px] font-semibold text-slate-700 text-center leading-tight truncate max-w-full mt-0.5 px-0.5">
                                        ${getCompactName(nameA)}
                                      </div>
                                    `}
                                  </div>
                                ` : slotCount === 2 ? html`
                                  <div>
                                    <div className="flex items-center justify-center gap-0.5 sm:gap-1">
                                      <button
                                        type="button"
                                        onClick=${function () { handleSlotClick(dayIdx, 0); }}
                                        title=${(nameA ? 'Médico ' + docA + ' (' + nameA + ')' : 'Médico ' + docA) + ' · Clic para intercambiar'}
                                        className=${'doctor-slot-btn min-w-[26px] sm:min-w-[34px] h-9 sm:h-10 px-1 rounded-lg flex items-center justify-center font-display text-xl sm:text-2xl font-extrabold tracking-tight text-slate-950 ' + (
                                          (selectedSlot && selectedSlot.dayIndex === dayIdx && selectedSlot.slotIndex === 0)
                                            ? 'doctor-slot-selected'
                                            : evaluation.conflictDaySlots[dayIdx + '-0']
                                              ? 'doctor-slot-conflict'
                                              : 'hover:bg-slate-900/10'
                                        )}
                                      >
                                        ${docA}
                                      </button>

                                      <span className="text-base sm:text-lg font-extrabold text-slate-400 select-none">-</span>

                                      <button
                                        type="button"
                                        onClick=${function () { handleSlotClick(dayIdx, 1); }}
                                        title=${(nameB ? 'Médico ' + docB + ' (' + nameB + ')' : 'Médico ' + docB) + ' · Clic para intercambiar'}
                                        className=${'doctor-slot-btn min-w-[26px] sm:min-w-[34px] h-9 sm:h-10 px-1 rounded-lg flex items-center justify-center font-display text-xl sm:text-2xl font-extrabold tracking-tight text-slate-950 ' + (
                                          (selectedSlot && selectedSlot.dayIndex === dayIdx && selectedSlot.slotIndex === 1)
                                            ? 'doctor-slot-selected'
                                            : evaluation.conflictDaySlots[dayIdx + '-1']
                                              ? 'doctor-slot-conflict'
                                              : 'hover:bg-slate-900/10'
                                        )}
                                      >
                                        ${docB}
                                      </button>
                                    </div>

                                    ${(nameA || nameB) && html`
                                      <div
                                        title=${(nameA || 'Médico ' + docA) + ' — ' + (nameB || 'Médico ' + docB)}
                                        className="text-[9px] font-semibold text-slate-700 text-center leading-tight truncate mt-0.5 px-0.5"
                                      >
                                        ${getCompactName(nameA) || docA} · ${getCompactName(nameB) || docB}
                                      </div>
                                    `}
                                  </div>
                                ` : html`
                                  <div className=${'flex flex-wrap items-center justify-center ' + (slotCount <= 4 ? 'gap-1' : 'gap-0.5 sm:gap-1')}>
                                    ${daySlots.map(function (docIdx, slotIdx) {
                                      const lbl = doctorLabels[docIdx];
                                      const nm = (doctorNames[lbl] || '').trim();
                                      const isSel = selectedSlot && selectedSlot.dayIndex === dayIdx && selectedSlot.slotIndex === slotIdx;
                                      const isConf = Boolean(evaluation.conflictDaySlots[dayIdx + '-' + slotIdx]);
                                      const sizeClass = slotCount <= 4
                                        ? 'min-w-[26px] sm:min-w-[30px] h-7 sm:h-8 px-1 text-base sm:text-lg'
                                        : 'min-w-[22px] sm:min-w-[25px] h-6 sm:h-7 px-1 text-xs sm:text-sm';
                                      return html`
                                        <button
                                          key=${dayObj.iso + '-' + slotIdx}
                                          type="button"
                                          onClick=${function () { handleSlotClick(dayIdx, slotIdx); }}
                                          title=${(nm ? 'Médico ' + lbl + ' (' + nm + ')' : 'Médico ' + lbl) + ' · Clic para intercambiar'}
                                          className=${'doctor-slot-btn rounded-md border flex items-center justify-center font-display font-extrabold tracking-tight ' + sizeClass + ' ' + (
                                            isSel
                                              ? 'doctor-slot-selected border-teal-700'
                                              : isConf
                                                ? 'doctor-slot-conflict border-red-400'
                                                : 'bg-white/80 border-slate-300/80 text-slate-950 hover:bg-slate-900/10'
                                          )}
                                        >
                                          ${lbl}
                                        </button>
                                      `;
                                    })}
                                  </div>
                                `}
                              </div>

                              <!-- Pie discreto -->
                              <div className="text-[9px] sm:text-[10px] text-center font-medium text-slate-500 leading-none">
                                ${dayObj.type === 'ordinario'
                                  ? 'Ordinario'
                                  : dayObj.type === 'sabado'
                                    ? 'Sábado'
                                    : dayObj.type === 'domingo'
                                      ? 'Domingo'
                                      : dayObj.isLocalHoliday
                                        ? 'Festivo Local'
                                        : dayObj.holidayScope}
                              </div>
                            </div>
                          `;
                        })}

                        ${Array.from({ length: trailingBlanks }).map(function (_, i) {
                          return html`<div key=${'trail-' + i} className="calendar-cell cell-empty rounded-xl border"></div>`;
                        })}
                      </div>
                    </div>
                  </div>
                </div>

                <!-- SECCIÓN 2 EXPORTABLE: Panel de Estadísticas y Resumen Final -->
                <div ref=${exportStatsRef} className="p-5 sm:p-6 bg-slate-50/70 border-t border-slate-200 space-y-5">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h3 className="font-display text-lg font-extrabold text-slate-900">
                        Resumen y Estadísticas del Mes
                      </h3>
                      <p className="text-xs text-slate-600">
                        Total de médicos participantes: <strong className="text-slate-900">${doctorCount} médicos (${doctorLabels[0]}–${doctorLabels[doctorLabels.length - 1]})</strong> · ${days.length} días × ${doctorsPerShift} por guardia (${days.length * doctorsPerShift} turnos individuales)
                      </p>
                    </div>
                  </div>

                  <!-- Tarjetas KPI -->
                  <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                    <div className="bg-white rounded-xl border border-slate-200 p-3.5">
                      <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Participantes</p>
                      <p className="text-xl font-extrabold text-slate-900 tabular-nums mt-1">${doctorCount} médicos</p>
                      <p className="text-[11px] text-slate-500 mt-0.5">Identificados ${doctorLabels[0]}–${doctorLabels[doctorLabels.length - 1]}</p>
                    </div>

                    <div className="bg-white rounded-xl border border-slate-200 p-3.5">
                      <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Tipos de día</p>
                      <p className="text-sm font-bold text-slate-900 tabular-nums mt-1.5">
                        ${dayCounts.ordinario} Ord · ${dayCounts.sabado} Sáb · ${dayCounts.domingo} Dom · ${dayCounts.festivo} Fest
                      </p>
                      <p className="text-[11px] text-slate-500 mt-1 tabular-nums">
                        ${localHolidaysInMonth.length > 0 ? 'Incluye ' + localHolidaysInMonth.length + ' fest. local · ' : ''}Total: ${evaluation.totalHoursMonth} h
                      </p>
                    </div>

                    <div className="bg-white rounded-xl border border-slate-200 p-3.5">
                      <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Equidad por tipo de hora</p>
                      <p className="text-sm font-extrabold text-pink-900 tabular-nums mt-1">
                        Esp. 24h: ${evaluation.freeEspMin}–${evaluation.freeEspMax} <span className="font-semibold text-slate-500 text-xs">(${evaluation.freeEspMin * 24}–${evaluation.freeEspMax * 24}h)</span>
                      </p>
                      <p className="text-xs font-bold text-teal-800 tabular-nums mt-0.5">
                        Ord. 17h: ${evaluation.freeOrdMin}–${evaluation.freeOrdMax} · Total: ${evaluation.freeHoursMin}–${evaluation.freeHoursMax}h
                      </p>
                    </div>

                    <div className="bg-white rounded-xl border border-slate-200 p-3.5">
                      <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                        ${doctorsPerShift === 1 ? 'Modalidad' : doctorsPerShift === 2 ? 'Variedad de parejas' : 'Mezcla de equipo'}
                      </p>
                      ${doctorsPerShift === 1 ? html`
                        <p className="text-xl font-extrabold text-teal-800 mt-1">Individual</p>
                        <p className="text-[11px] text-slate-500 mt-0.5">1 médico de guardia cada día</p>
                      ` : doctorsPerShift === 2 ? html`
                        <p className=${'text-xl font-extrabold tabular-nums mt-1 ' + (evaluation.repeatedPairs.length === 0 ? 'text-emerald-700' : 'text-slate-900')}>
                          ${evaluation.repeatedPairs.length === 0 ? '100% únicas' : evaluation.repeatedPairTotalExcess + ' repet.'}
                        </p>
                        <p className="text-[11px] text-slate-500 mt-0.5 truncate" title=${evaluation.repeatedPairs.map(function (p) { return p.pair + ' (' + p.count + '×)'; }).join(', ')}>
                          ${evaluation.repeatedPairs.length === 0
                            ? 'Ninguna pareja coincide 2 veces'
                            : evaluation.repeatedPairs.slice(0, 3).map(function (p) { return p.pair + ' (' + p.count + '×)'; }).join(', ')}
                        </p>
                      ` : html`
                        <p className="text-xl font-extrabold text-teal-800 tabular-nums mt-1">
                          ${evaluation.maxPairCooccurrence <= 1 ? '100% únicas' : 'Máx. ' + evaluation.maxPairCooccurrence + '× juntas'}
                        </p>
                        <p className="text-[11px] text-slate-500 mt-0.5">
                          ${doctorsPerShift} médicos/día · rotación equilibrada
                        </p>
                      `}
                    </div>
                  </div>

                  <!-- Tabla Estadística Detallada -->
                  <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
                    <div className="overflow-x-auto">
                      <table className="w-full text-left border-collapse">
                        <thead>
                          <tr className="bg-slate-100/80 border-b border-slate-200 text-[11px] font-bold uppercase tracking-wider text-slate-600">
                            <th className="py-3 px-3.5">Médico</th>
                            <th className="py-3 px-2 text-center">Guardias</th>
                            <th className="py-3 px-2 text-center">Ordinarias (17h)</th>
                            <th className="py-3 px-2 text-center" style=${{ backgroundColor: '#EFF6FF' }}>Sáb (24h)</th>
                            <th className="py-3 px-2 text-center" style=${{ backgroundColor: '#FDF2F8' }}>Dom (24h)</th>
                            <th className="py-3 px-2 text-center" style=${{ backgroundColor: '#FDF2F8' }}>Fest (24h)</th>
                            <th className="py-3 px-2.5 text-center text-fuchsia-950" style=${{ backgroundColor: '#FAE8FF' }}>Especiales (24h)</th>
                            <th className="py-3 px-3 text-right">Total Horas</th>
                            ${evaluation.carryoverActive && html`
                              <th className="py-3 px-2.5 text-right text-indigo-950" style=${{ backgroundColor: '#EEF2FF' }}>Acum. 2 meses</th>
                            `}
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 text-xs sm:text-sm tabular-nums">
                          ${evaluation.stats.map(function (st, idx) {
                            const maxH = Math.max.apply(null, evaluation.stats.map(function (x) { return x.totalHours; })) || 1;
                            const barPct = Math.round((st.totalHours / maxH) * 100);
                            const tags = [];
                            if (st.fixedQuota !== null) tags.push({ text: 'Cupo: ' + st.fixedQuota, cls: 'bg-slate-100 text-slate-700' });
                            if (st.blockedDays && st.blockedDays.length > 0) tags.push({ text: 'Vac: ' + Scheduler.formatBlockedDaysSummary(st.blockedDays), cls: 'bg-rose-50 text-rose-800 border border-rose-200' });
                            if (st.noSabados) tags.push({ text: 'No Sáb', cls: 'bg-slate-100 text-slate-600' });
                            if (st.noDomingos) tags.push({ text: 'No Dom', cls: 'bg-slate-100 text-slate-600' });
                            if (st.noFestivos) tags.push({ text: 'No Fest', cls: 'bg-slate-100 text-slate-600' });

                            return html`
                              <tr key=${st.label} className="hover:bg-slate-50/70">
                                <td className="py-2.5 px-3.5">
                                  <div className="flex items-center gap-2.5">
                                    <span
                                      className="w-7 h-7 rounded-lg text-white font-extrabold text-xs flex items-center justify-center shrink-0"
                                      style=${{ backgroundColor: DOCTOR_BADGE_COLORS[idx % DOCTOR_BADGE_COLORS.length] }}
                                    >
                                      ${st.label}
                                    </span>
                                    <div>
                                      <span className="font-bold text-slate-900">
                                        ${st.name ? st.name : 'Médico ' + st.label}
                                      </span>
                                      ${st.name && html`<span className="text-[11px] text-slate-400 font-semibold ml-1.5">(${st.label})</span>`}
                                      ${tags.length > 0 && html`
                                        <div className="flex flex-wrap gap-1 mt-0.5">
                                          ${tags.map(function (t) {
                                            return html`
                                              <span key=${t.text} className=${'text-[10px] font-semibold px-1.5 py-0.2 rounded ' + t.cls}>
                                                ${t.text}
                                              </span>
                                            `;
                                          })}
                                        </div>
                                      `}
                                    </div>
                                  </div>
                                </td>

                                <td className="py-2.5 px-2.5 text-center font-extrabold text-slate-900">
                                  ${st.totalShifts}
                                </td>

                                <td className="py-2.5 px-2.5 text-center">
                                  <span className="font-bold text-slate-900">${st.ordinarioCount}</span>
                                  <span className="text-slate-500 text-xs ml-1">(${st.ordinarioHours}h)</span>
                                </td>

                                <td className="py-2.5 px-2.5 text-center" style=${{ backgroundColor: '#F8FAFF' }}>
                                  <span className="font-bold text-blue-950">${st.sabadoCount}</span>
                                  <span className="text-blue-700/80 text-xs ml-1">(${st.sabadoHours}h)</span>
                                </td>

                                <td className="py-2.5 px-2.5 text-center" style=${{ backgroundColor: '#FFF9FC' }}>
                                  <span className="font-bold text-pink-950">${st.domingoCount}</span>
                                  <span className="text-pink-700/80 text-xs ml-1">(${st.domingoHours}h)</span>
                                </td>

                                <td className="py-2.5 px-2 text-center" style=${{ backgroundColor: '#FFF9FC' }}>
                                  <span className="font-bold text-pink-950">${st.festivoCount}</span>
                                  <span className="text-pink-700/80 text-xs ml-1">(${st.festivoHours}h)</span>
                                </td>

                                <td className="py-2.5 px-2.5 text-center" style=${{ backgroundColor: '#FDF4FF' }}>
                                  <span className="font-extrabold text-fuchsia-950">${st.shifts24hCount}</span>
                                  <span className="text-fuchsia-800/90 text-xs ml-1">(${st.specialHours}h)</span>
                                </td>

                                <td className="py-2.5 px-3 text-right">
                                  <div className="inline-flex flex-col items-end min-w-[70px]">
                                    <span className="font-extrabold text-teal-900 text-sm">${st.totalHours} h</span>
                                    <div className="w-16 h-1.5 bg-slate-100 rounded-full overflow-hidden mt-1">
                                      <div className="h-full bg-teal-600 rounded-full" style=${{ width: barPct + '%' }}></div>
                                    </div>
                                  </div>
                                </td>

                                ${evaluation.carryoverActive && html`
                                  <td className="py-2.5 px-2.5 text-right text-xs" style=${{ backgroundColor: '#F5F7FF' }}>
                                    <div className="font-extrabold text-indigo-950">${st.cumEsp} esp · ${st.cumOrd} ord</div>
                                    <div className="text-[11px] text-indigo-700">${st.cumHours} h total</div>
                                  </td>
                                `}
                              </tr>
                            `;
                          })}
                        </tbody>
                        <tfoot>
                          <tr className="bg-slate-100/90 border-t-2 border-slate-200 font-bold text-xs sm:text-sm text-slate-900 tabular-nums">
                            <td className="py-3 px-3.5">TOTAL MES (${doctorCount} médicos · ${doctorsPerShift}/día)</td>
                            <td className="py-3 px-2 text-center">${evaluation.totalShiftsMonth}</td>
                            <td className="py-3 px-2 text-center">${dayCounts.ordinario * doctorsPerShift} (${dayCounts.ordinario * doctorsPerShift * 17}h)</td>
                            <td className="py-3 px-2 text-center">${dayCounts.sabado * doctorsPerShift} (${dayCounts.sabado * doctorsPerShift * 24}h)</td>
                            <td className="py-3 px-2 text-center">${dayCounts.domingo * doctorsPerShift} (${dayCounts.domingo * doctorsPerShift * 24}h)</td>
                            <td className="py-3 px-2 text-center">${dayCounts.festivo * doctorsPerShift} (${dayCounts.festivo * doctorsPerShift * 24}h)</td>
                            <td className="py-3 px-2.5 text-center text-fuchsia-950" style=${{ backgroundColor: '#FAE8FF' }}>
                              ${(dayCounts.sabado + dayCounts.domingo + dayCounts.festivo) * doctorsPerShift} (${(dayCounts.sabado + dayCounts.domingo + dayCounts.festivo) * doctorsPerShift * 24}h)
                            </td>
                            <td className="py-3 px-3 text-right text-teal-900 font-extrabold">${evaluation.totalHoursMonth} h</td>
                            ${evaluation.carryoverActive && html`
                              <td className="py-3 px-2.5 text-right text-xs text-indigo-950" style=${{ backgroundColor: '#EEF2FF' }}>
                                Esp: ${evaluation.cumEspMin}–${evaluation.cumEspMax} · Ord: ${evaluation.cumOrdMin}–${evaluation.cumOrdMax}
                              </td>
                            `}
                          </tr>
                        </tfoot>
                      </table>
                    </div>
                  </div>
                </div>
              </div>
            `}

            <!-- Botones inferiores de descarga -->
            ${assignments && html`
              <div className="flex flex-wrap items-center justify-end gap-3 pt-1 no-print">
                <button
                  type="button"
                  disabled=${exportingType !== null}
                  onClick=${function () { handleExport('png'); }}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold border border-slate-300 bg-white text-slate-800 hover:bg-slate-50 shadow-2xs disabled:opacity-50 cursor-pointer"
                >
                  <${IconImage} className="w-4 h-4 text-teal-700" />
                  <span>${exportingType === 'png' ? 'Generando imagen PNG...' : 'Descargar como Imagen (PNG)'}</span>
                </button>
                <button
                  type="button"
                  disabled=${exportingType !== null}
                  onClick=${function () { handleExport('pdf'); }}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold bg-teal-700 hover:bg-teal-800 text-white shadow-xs disabled:opacity-50 cursor-pointer"
                >
                  <${IconPdf} className="w-4 h-4" />
                  <span>${exportingType === 'pdf' ? 'Generando PDF apaisado...' : 'Descargar como PDF (A4 Horizontal)'}</span>
                </button>
              </div>
            `}
          </div>
        </main>

        <!-- Modal: Edición rápida de festivos locales -->
        <${LocalHolidaysModal}
          isOpen=${holidayModalOpen}
          onClose=${function () { setHolidayModalOpen(false); }}
          days=${days}
          monthName=${monthName}
          monthIndex=${month}
          year=${safeYear}
          municipality=${municipality}
          provinceName=${province.name}
          overrides=${currentLocalOverrides}
          onToggleDay=${handleToggleLocalHoliday}
          onUpdateName=${handleUpdateHolidayName}
          onResetOverrides=${handleResetLocalOverrides}
        />

        <!-- Modal: Bloqueo de días por vacaciones por médico -->
        <${DoctorVacationModal}
          isOpen=${Boolean(vacationModalDoctor)}
          onClose=${function () { setVacationModalDoctor(null); }}
          doctorLabel=${vacationModalDoctor}
          doctorIndex=${vacationModalDoctor ? doctorLabels.indexOf(vacationModalDoctor) : 0}
          doctorName=${vacationModalDoctor ? (doctorNames[vacationModalDoctor] || '') : ''}
          days=${days}
          monthName=${monthName}
          year=${safeYear}
          blockedDays=${vacationModalDoctor ? (currentMonthBlocked[vacationModalDoctor] || EMPTY_ARR) : EMPTY_ARR}
          rule=${vacationModalDoctor ? combinedDoctorRules[vacationModalDoctor] : null}
          onSetBlockedDays=${handleSetBlockedDays}
        />

        <!-- Modal: Equilibrio y compensación con el mes anterior -->
        <${PrevMonthBalanceModal}
          isOpen=${prevMonthModalOpen}
          onClose=${function () { setPrevMonthModalOpen(false); }}
          prevMonthName=${prevMonthName}
          prevYear=${prevYear}
          monthName=${monthName}
          year=${safeYear}
          doctorLabels=${doctorLabels}
          doctorNames=${doctorNames}
          enabled=${carryoverEnabled}
          byDoctor=${activePrevByDoctor}
          savedPrevSnapshot=${savedPrevSnapshot}
          monthlyHistoryList=${monthlyHistoryList}
          onToggleEnabled=${handleToggleCarryover}
          onChangeDoctorPrev=${handleChangeDoctorPrev}
          onLoadFromHistory=${handleLoadPrevFromHistory}
          onClearPrevData=${handleClearPrevData}
          onDeleteHistoryEntry=${handleDeleteHistoryEntry}
        />
      </div>
    `;
  }

  const rootEl = document.getElementById('root');
  if (rootEl && ReactDOM && ReactDOM.createRoot) {
    ReactDOM.createRoot(rootEl).render(React.createElement(App));
  }
})(window);
