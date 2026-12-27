/**
 * Algoritmo de Asignación Equitativa de Guardias Médicas (España)
 * Soporta un número configurable de médicos por guardia/día (por defecto 2, de 1 hasta 10).
 *
 * Prioridades estrictas:
 *  1. Cobertura obligatoria: exactamente K médicos distintos cada día del calendario.
 *  2. Descanso obligatorio: sin guardias en días consecutivos.
 *  3. Respeto absoluto a restricciones (vacaciones/días bloqueados, exclusiones Sáb/Dom/Fest y cupos fijos exactos).
 *  4. Doble equidad obligatoria por tipo de "hora guardia":
 *     - Equidad estricta en guardias y horas ESPECIALES de mayor valor (Sábado, Domingo y Festivo: 24h).
 *     - Equidad estricta en guardias y horas ORDINARIAS (Lunes a Viernes: 17h).
 *     - Equidad en total de guardias, horas totales y subtipos (Sábados, Domingos, Festivos).
 *  5. Compensación intermensual (opcional): equilibra automáticamente el acumulado de 2 meses
 *     cuando algún médico hizo menos guardias ordinarias (17h) o especiales (24h) el mes anterior.
 *  6. Variedad y mezcla equilibrada de equipos/parejas a lo largo del mes.
 */
(function (global) {
  'use strict';

  const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';

  function getDoctorLabels(count) {
    const n = Math.max(1, Math.min(26, Number(count) || 1));
    return ALPHABET.slice(0, n).split('');
  }

  function clampDoctorsPerShift(val) {
    const k = Math.floor(Number(val));
    if (isNaN(k) || k < 1) return 2;
    return Math.min(10, k);
  }

  function createPRNG(seed) {
    let a = (seed >>> 0) || 1337;
    return function () {
      a |= 0;
      a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function formatBlockedDaysSummary(daysArray) {
    if (!Array.isArray(daysArray) || daysArray.length === 0) return '';
    const sorted = Array.from(new Set(daysArray.map(Number).filter(function (n) { return n >= 1 && n <= 31; })))
      .sort(function (a, b) { return a - b; });
    if (sorted.length === 0) return '';

    const parts = [];
    let start = sorted[0];
    let prev = sorted[0];
    for (let i = 1; i < sorted.length; i++) {
      if (sorted[i] === prev + 1) {
        prev = sorted[i];
      } else {
        parts.push(start === prev ? String(start) : start + '–' + prev);
        start = sorted[i];
        prev = sorted[i];
      }
    }
    parts.push(start === prev ? String(start) : start + '–' + prev);
    return parts.join(', ');
  }

  function formatDoctorDisplay(label, name) {
    const clean = name ? String(name).trim() : '';
    return clean ? 'Médico ' + label + ' (' + clean + ')' : 'Médico ' + label;
  }

  function isDoctorEligibleOnDay(dayObj, rule) {
    if (!rule) return true;
    if (rule.blockedDaysSet && rule.blockedDaysSet[dayObj.day]) return false;
    if (dayObj.isFestivo && rule.noFestivos) return false;
    if (dayObj.isSaturday && rule.noSabados) return false;
    if (dayObj.isSunday && rule.noDomingos) return false;
    return true;
  }

  function maxNonAdjacentDays(eligibleFlags) {
    let prev2 = 0;
    let prev1 = 0;
    for (let i = 0; i < eligibleFlags.length; i++) {
      const take = eligibleFlags[i] ? prev2 + 1 : prev2;
      const best = Math.max(prev1, take);
      prev2 = prev1;
      prev1 = best;
    }
    return prev1;
  }

  function normalizeDoctorRules(doctorCount, doctorRulesMap) {
    const labels = getDoctorLabels(doctorCount);
    return labels.map(function (label, idx) {
      const raw = (doctorRulesMap && doctorRulesMap[label]) || {};
      const hasQuota = raw.fixedQuota !== '' && raw.fixedQuota !== null && raw.fixedQuota !== undefined && !isNaN(Number(raw.fixedQuota));
      const fixedQuota = hasQuota ? Math.max(0, Math.floor(Number(raw.fixedQuota))) : null;
      const blockedList = Array.isArray(raw.blockedDays)
        ? Array.from(new Set(raw.blockedDays.map(Number).filter(function (n) { return n >= 1 && n <= 31; }))).sort(function (a, b) { return a - b; })
        : [];
      const blockedSet = {};
      blockedList.forEach(function (d) { blockedSet[d] = true; });

      return {
        index: idx,
        label: label,
        name: raw.name ? String(raw.name).trim() : '',
        fixedQuota: fixedQuota,
        noSabados: Boolean(raw.noSabados),
        noDomingos: Boolean(raw.noDomingos),
        noFestivos: Boolean(raw.noFestivos),
        blockedDays: blockedList,
        blockedDaysSet: blockedSet
      };
    });
  }

  /**
   * Normaliza el historial del mes anterior por médico:
   * prevMonthCarryover = { enabled: boolean, byDoctor: { A: { ord: number, esp: number }, ... } }
   */
  function normalizeCarryover(doctorCount, prevMonthCarryover) {
    const labels = getDoctorLabels(doctorCount);
    const active = Boolean(prevMonthCarryover && prevMonthCarryover.enabled && prevMonthCarryover.byDoctor);
    const prevOrd = new Float64Array(doctorCount);
    const prevEsp = new Float64Array(doctorCount);
    const hasEntry = new Uint8Array(doctorCount);
    let anyData = false;

    if (active) {
      const byDoc = prevMonthCarryover.byDoctor || {};
      for (let i = 0; i < doctorCount; i++) {
        const entry = byDoc[labels[i]];
        if (entry && (entry.ord !== '' && entry.ord !== null && entry.ord !== undefined || entry.esp !== '' && entry.esp !== null && entry.esp !== undefined)) {
          const o = Math.max(0, Number(entry.ord) || 0);
          const e = Math.max(0, Number(entry.esp) || 0);
          prevOrd[i] = o;
          prevEsp[i] = e;
          hasEntry[i] = 1;
          anyData = true;
        }
      }
      // Si algún médico nuevo no tenía entrada explícita, inicializarlo en la media para no distorsionar
      if (anyData) {
        let sumO = 0;
        let sumE = 0;
        let cnt = 0;
        for (let i = 0; i < doctorCount; i++) {
          if (hasEntry[i]) {
            sumO += prevOrd[i];
            sumE += prevEsp[i];
            cnt++;
          }
        }
        const meanO = cnt > 0 ? sumO / cnt : 0;
        const meanE = cnt > 0 ? sumE / cnt : 0;
        for (let i = 0; i < doctorCount; i++) {
          if (!hasEntry[i]) {
            prevOrd[i] = meanO;
            prevEsp[i] = meanE;
          }
        }
      }
    }

    return {
      active: active && anyData,
      prevOrd: prevOrd,
      prevEsp: prevEsp,
      hasEntry: hasEntry
    };
  }

  /**
   * Pre-validación matemática de factibilidad para K médicos por guardia.
   */
  function validateFeasibility(days, doctorCount, doctorRulesMap, doctorsPerShift) {
    const K = clampDoctorsPerShift(doctorsPerShift);
    const D = days.length;
    const totalSlots = D * K;
    const minDoctors = 2 * K;
    const errors = [];

    if (doctorCount < minDoctors) {
      errors.push(
        'Se necesitan al menos ' + minDoctors + ' médicos participantes para asignar ' + K +
        (K === 1 ? ' médico por día' : ' médicos por guardia cada día') +
        ' sin repetir días consecutivos.'
      );
      return { feasible: false, errors: errors, doctorsPerShift: K };
    }

    const rules = normalizeDoctorRules(doctorCount, doctorRulesMap);
    const eligibleMatrix = [];

    for (let i = 0; i < doctorCount; i++) {
      const row = days.map(function (d) { return isDoctorEligibleOnDay(d, rules[i]); });
      eligibleMatrix.push(row);
    }

    const impossibleDays = [];
    for (let d = 0; d < D; d++) {
      let avail = 0;
      for (let i = 0; i < doctorCount; i++) {
        if (eligibleMatrix[i][d]) avail++;
      }
      if (avail < K) {
        impossibleDays.push('día ' + days[d].day + ' (' + avail + '/' + K + ' disp.)');
      }
    }
    if (impossibleDays.length > 0) {
      errors.push(
        'Hay días con menos de ' + K + ' médicos disponibles por las exclusiones o vacaciones bloqueadas: ' +
        impossibleDays.slice(0, 5).join(', ') + (impossibleDays.length > 5 ? '...' : '') + '.'
      );
    }

    for (let d = 0; d < D - 1; d++) {
      let unionAvail = 0;
      for (let i = 0; i < doctorCount; i++) {
        if (eligibleMatrix[i][d] || eligibleMatrix[i][d + 1]) unionAvail++;
      }
      if (unionAvail < minDoctors) {
        errors.push(
          'Entre los días ' + days[d].day + ' y ' + days[d + 1].day +
          ' no hay al menos ' + minDoctors + ' médicos disponibles en conjunto para cubrir ' +
          K + ' por día respetando el descanso.'
        );
        break;
      }
    }

    let sumFixed = 0;
    let fixedCount = 0;
    let sumMaxCapacityAll = 0;
    const maxCapByDoctor = new Array(doctorCount);

    for (let i = 0; i < doctorCount; i++) {
      const maxCap = maxNonAdjacentDays(eligibleMatrix[i]);
      maxCapByDoctor[i] = maxCap;
      if (rules[i].fixedQuota !== null) {
        fixedCount++;
        sumFixed += rules[i].fixedQuota;
        sumMaxCapacityAll += rules[i].fixedQuota;
        if (rules[i].fixedQuota > maxCap) {
          errors.push(
            formatDoctorDisplay(rules[i].label, rules[i].name) +
            ' tiene un cupo fijo de ' + rules[i].fixedQuota +
            ' guardias, pero por sus vacaciones/exclusiones y la regla de descanso solo puede realizar como máximo ' + maxCap + ' este mes.'
          );
        }
      } else {
        sumMaxCapacityAll += maxCap;
      }
    }

    if (sumFixed > totalSlots) {
      errors.push('La suma de cupos fijos (' + sumFixed + ') supera el total de turnos del mes (' + totalSlots + ' turnos para ' + D + ' días × ' + K + ' médicos).');
    }

    if (fixedCount === doctorCount && sumFixed !== totalSlots) {
      errors.push('Todos los médicos tienen cupo fijo, pero la suma (' + sumFixed + ') debe ser exactamente igual a ' + totalSlots + ' turnos (' + K + ' por cada día del mes).');
    }

    if (sumMaxCapacityAll < totalSlots) {
      errors.push('La capacidad máxima combinada de todos los médicos (' + sumMaxCapacityAll + ') es insuficiente para cubrir los ' + totalSlots + ' turnos del mes respetando descanso, vacaciones y exclusiones.');
    }

    return {
      feasible: errors.length === 0,
      errors: errors,
      rules: rules,
      eligibleMatrix: eligibleMatrix,
      maxCapByDoctor: maxCapByDoctor,
      doctorsPerShift: K
    };
  }

  /**
   * Re-normaliza un array de objetivos no negativos dentro de [0, caps[i]] para que sume totalTarget.
   */
  function normalizeTargetsWithCaps(rawTargets, caps, indices, totalTarget) {
    const res = rawTargets.slice();
    if (indices.length === 0 || totalTarget <= 0) {
      indices.forEach(function (i) { res[i] = 0; });
      return res;
    }

    // Asegurar >= 0 y <= cap
    indices.forEach(function (i) {
      res[i] = Math.max(0, Math.min(caps[i], res[i]));
    });

    // Ajuste iterativo aditivo para que la suma iguale totalTarget sin salir de [0, cap]
    for (let iter = 0; iter < 8; iter++) {
      let currentSum = 0;
      indices.forEach(function (i) { currentSum += res[i]; });
      const diff = totalTarget - currentSum;
      if (Math.abs(diff) < 1e-6) break;

      const adjustable = indices.filter(function (i) {
        return diff > 0 ? (res[i] < caps[i] - 1e-6) : (res[i] > 1e-6);
      });
      if (adjustable.length === 0) break;

      const step = diff / adjustable.length;
      adjustable.forEach(function (i) {
        res[i] = Math.max(0, Math.min(caps[i], res[i] + step));
      });
    }

    return res;
  }

  /**
   * Calcula objetivos proporcionales ideales separados por tipo de hora:
   * - Guardias Especiales (24h: Sábado + Domingo + Festivo)
   * - Guardias Ordinarias (17h: Lunes a Viernes)
   * Incorpora la compensación intermensual cuando está activa.
   */
  function computeFairTargets(days, rules, eligibleMatrix, maxCapByDoctor, K, carryover) {
    const N = rules.length;
    const D = days.length;
    const totalSlots = D * K;

    let sumFixed = 0;
    const freeIndices = [];
    const unrestrictedFreeIndices = [];
    for (let i = 0; i < N; i++) {
      if (rules[i].fixedQuota !== null) {
        sumFixed += rules[i].fixedQuota;
      } else {
        freeIndices.push(i);
        if (!rules[i].noSabados && !rules[i].noDomingos && !rules[i].noFestivos && rules[i].blockedDays.length === 0) {
          unrestrictedFreeIndices.push(i);
        }
      }
    }

    const remainingSlots = totalSlots - sumFixed;
    const expectedShifts = new Array(N).fill(0);
    for (let i = 0; i < N; i++) {
      if (rules[i].fixedQuota !== null) {
        expectedShifts[i] = rules[i].fixedQuota;
      }
    }

    if (freeIndices.length > 0) {
      let uncapped = freeIndices.slice();
      let left = remainingSlots;
      let changed = true;

      while (changed && uncapped.length > 0) {
        changed = false;
        const share = left / uncapped.length;
        const nextUncapped = [];
        for (let idx = 0; idx < uncapped.length; idx++) {
          const i = uncapped[idx];
          if (maxCapByDoctor[i] < share) {
            expectedShifts[i] = maxCapByDoctor[i];
            left -= maxCapByDoctor[i];
            changed = true;
          } else {
            nextUncapped.push(i);
          }
        }
        uncapped = nextUncapped;
      }

      if (uncapped.length > 0) {
        const finalShare = left / uncapped.length;
        for (let idx = 0; idx < uncapped.length; idx++) {
          expectedShifts[uncapped[idx]] = finalShare;
        }
      }
    }

    const typeSlots = { ordinario: 0, sabado: 0, domingo: 0, festivo: 0 };
    const typeDays = { ordinario: [], sabado: [], domingo: [], festivo: [] };
    for (let d = 0; d < D; d++) {
      typeSlots[days[d].type] += K;
      typeDays[days[d].type].push(d);
    }

    // Capacidad máxima no adyacente por médico dentro de días especiales (24h) y ordinarios (17h)
    const maxCap24 = new Array(N).fill(0);
    const maxCapOrd = new Array(N).fill(0);
    for (let i = 0; i < N; i++) {
      const flags24 = days.map(function (d, idx) { return d.hours === 24 && eligibleMatrix[i][idx]; });
      const flagsOrd = days.map(function (d, idx) { return d.hours === 17 && eligibleMatrix[i][idx]; });
      maxCap24[i] = Math.min(maxCapByDoctor[i], maxNonAdjacentDays(flags24));
      maxCapOrd[i] = Math.min(maxCapByDoctor[i], maxNonAdjacentDays(flagsOrd));
      if (rules[i].fixedQuota !== null) {
        maxCap24[i] = Math.min(maxCap24[i], rules[i].fixedQuota);
        maxCapOrd[i] = Math.min(maxCapOrd[i], rules[i].fixedQuota);
      }
    }

    const types = ['ordinario', 'sabado', 'domingo', 'festivo'];
    const targetByType = {
      ordinario: new Array(N).fill(0),
      sabado: new Array(N).fill(0),
      domingo: new Array(N).fill(0),
      festivo: new Array(N).fill(0)
    };

    types.forEach(function (t) {
      const slots = typeSlots[t];
      if (slots === 0) return;

      let weightSum = 0;
      const weights = new Array(N).fill(0);
      for (let i = 0; i < N; i++) {
        let eligibleCountInType = 0;
        for (let idx = 0; idx < typeDays[t].length; idx++) {
          if (eligibleMatrix[i][typeDays[t][idx]]) {
            eligibleCountInType++;
          }
        }
        if (eligibleCountInType > 0 && expectedShifts[i] > 0) {
          const availabilityRatio = eligibleCountInType / typeDays[t].length;
          weights[i] = expectedShifts[i] * Math.sqrt(availabilityRatio);
          weightSum += weights[i];
        }
      }
      if (weightSum > 0) {
        for (let i = 0; i < N; i++) {
          targetByType[t][i] = (slots * weights[i]) / weightSum;
        }
      }
    });

    const total24hSlots = typeSlots.sabado + typeSlots.domingo + typeSlots.festivo;
    const totalOrdSlots = typeSlots.ordinario;

    let target24h = new Array(N);
    let targetOrd = new Array(N);
    for (let i = 0; i < N; i++) {
      target24h[i] = Math.min(maxCap24[i], targetByType.sabado[i] + targetByType.domingo[i] + targetByType.festivo[i]);
      targetOrd[i] = Math.min(maxCapOrd[i], targetByType.ordinario[i]);
    }

    // Aplicar compensación del mes anterior sobre médicos libres (equilibrando el acumulado de 2 meses)
    if (carryover && carryover.active && freeIndices.length > 1) {
      // 1. Compensar Especiales (24h: Sábado + Domingo + Festivo)
      const eligibleFree24 = freeIndices.filter(function (i) { return maxCap24[i] > 0; });
      if (eligibleFree24.length > 1 && total24hSlots > 0) {
        let sumPrevEsp = 0;
        let sumBase24Free = 0;
        eligibleFree24.forEach(function (i) {
          sumPrevEsp += carryover.prevEsp[i];
          sumBase24Free += target24h[i];
        });
        const meanPrevEsp = sumPrevEsp / eligibleFree24.length;
        const rawComp24 = target24h.slice();
        eligibleFree24.forEach(function (i) {
          const deficit = meanPrevEsp - carryover.prevEsp[i];
          rawComp24[i] = target24h[i] + deficit;
        });
        target24h = normalizeTargetsWithCaps(rawComp24, maxCap24, eligibleFree24, sumBase24Free);

        // Escalar subtipos (Sáb/Dom/Fest) proporcionalmente al nuevo objetivo 24h compensado
        eligibleFree24.forEach(function (i) {
          const old24 = targetByType.sabado[i] + targetByType.domingo[i] + targetByType.festivo[i];
          if (old24 > 1e-6) {
            const factor = target24h[i] / old24;
            targetByType.sabado[i] *= factor;
            targetByType.domingo[i] *= factor;
            targetByType.festivo[i] *= factor;
          }
        });
      }

      // 2. Compensar Ordinarias (17h: Lunes a Viernes)
      const eligibleFreeOrd = freeIndices.filter(function (i) { return maxCapOrd[i] > 0; });
      if (eligibleFreeOrd.length > 1 && totalOrdSlots > 0) {
        let sumPrevOrd = 0;
        let sumBaseOrdFree = 0;
        eligibleFreeOrd.forEach(function (i) {
          sumPrevOrd += carryover.prevOrd[i];
          sumBaseOrdFree += targetOrd[i];
        });
        const meanPrevOrd = sumPrevOrd / eligibleFreeOrd.length;
        const rawCompOrd = targetOrd.slice();
        eligibleFreeOrd.forEach(function (i) {
          const deficit = meanPrevOrd - carryover.prevOrd[i];
          rawCompOrd[i] = targetOrd[i] + deficit;
        });
        targetOrd = normalizeTargetsWithCaps(rawCompOrd, maxCapOrd, eligibleFreeOrd, sumBaseOrdFree);
        eligibleFreeOrd.forEach(function (i) {
          targetByType.ordinario[i] = targetOrd[i];
        });
      }

      // 3. Actualizar expectedShifts de médicos libres como suma compensada (Ord + Esp) dentro de maxCap
      const rawCompTotal = expectedShifts.slice();
      freeIndices.forEach(function (i) {
        rawCompTotal[i] = targetOrd[i] + target24h[i];
      });
      const compTotal = normalizeTargetsWithCaps(rawCompTotal, maxCapByDoctor, freeIndices, remainingSlots);
      freeIndices.forEach(function (i) {
        expectedShifts[i] = compTotal[i];
      });
    }

    const possiblePairs = (N * (N - 1)) / 2;
    const pairsPerDay = (K * (K - 1)) / 2;
    const avgPairCooccurrence = possiblePairs > 0 ? (D * pairsPerDay) / possiblePairs : 0;

    return {
      K: K,
      freeIndices: freeIndices,
      unrestrictedFreeIndices: unrestrictedFreeIndices,
      expectedShifts: expectedShifts,
      targetByType: targetByType,
      target24h: target24h,
      targetOrd: targetOrd,
      avgPairCooccurrence: avgPairCooccurrence,
      carryover: carryover
    };
  }

  /**
   * Evalúa un cuadrante completo (estadísticas por médico, equidad 24h vs 17h, acumulado bimestral y conflictos).
   */
  function evaluateSchedule(days, assignments, doctorCount, doctorRulesMap, doctorsPerShift, prevMonthCarryover) {
    const D = days.length;
    const N = doctorCount;
    const K = clampDoctorsPerShift(doctorsPerShift || (assignments && assignments[0] ? assignments[0].length : 2));
    const rules = normalizeDoctorRules(N, doctorRulesMap);
    const carryover = normalizeCarryover(N, prevMonthCarryover);
    const labels = getDoctorLabels(N);

    const stats = labels.map(function (label, idx) {
      return {
        index: idx,
        label: label,
        name: rules[idx].name,
        fixedQuota: rules[idx].fixedQuota,
        noSabados: rules[idx].noSabados,
        noDomingos: rules[idx].noDomingos,
        noFestivos: rules[idx].noFestivos,
        blockedDays: rules[idx].blockedDays,
        totalShifts: 0,
        ordinarioCount: 0,
        ordinarioHours: 0,
        sabadoCount: 0,
        sabadoHours: 0,
        domingoCount: 0,
        domingoHours: 0,
        festivoCount: 0,
        festivoHours: 0,
        localFestivoCount: 0,
        shifts24hCount: 0,
        specialHours: 0,
        totalHours: 0,
        prevOrd: carryover.active ? carryover.prevOrd[idx] : 0,
        prevEsp: carryover.active ? carryover.prevEsp[idx] : 0,
        cumOrd: 0,
        cumEsp: 0,
        cumHours: 0,
        daysWorked: []
      };
    });

    const conflicts = [];
    const conflictDaySlots = {};
    const pairMap = {};

    for (let d = 0; d < D; d++) {
      const shiftDocs = assignments[d];
      if (!Array.isArray(shiftDocs) || shiftDocs.length === 0) continue;
      const dayObj = days[d];

      const seenSlotsByDoc = {};
      for (let s = 0; s < shiftDocs.length; s++) {
        const docIdx = shiftDocs[s];
        if (seenSlotsByDoc[docIdx] !== undefined) {
          conflicts.push({
            type: 'duplicate',
            day: dayObj.day,
            message: 'Día ' + dayObj.day + ': ' + formatDoctorDisplay(labels[docIdx], rules[docIdx].name) + ' está duplicado en la misma guardia.'
          });
          conflictDaySlots[d + '-' + seenSlotsByDoc[docIdx]] = true;
          conflictDaySlots[d + '-' + s] = true;
        } else {
          seenSlotsByDoc[docIdx] = s;
        }
      }

      for (let s = 0; s < shiftDocs.length; s++) {
        const docIdx = shiftDocs[s];
        const st = stats[docIdx];
        if (!st) continue;

        if (rules[docIdx].blockedDaysSet[dayObj.day]) {
          conflicts.push({
            type: 'vacation',
            day: dayObj.day,
            doctor: labels[docIdx],
            message: 'Día ' + dayObj.day + ': ' + formatDoctorDisplay(labels[docIdx], rules[docIdx].name) + ' tiene ese día bloqueado por vacaciones.'
          });
          conflictDaySlots[d + '-' + s] = true;
        } else if (!isDoctorEligibleOnDay(dayObj, rules[docIdx])) {
          conflicts.push({
            type: 'exclusion',
            day: dayObj.day,
            doctor: labels[docIdx],
            message: 'Día ' + dayObj.day + ': ' + formatDoctorDisplay(labels[docIdx], rules[docIdx].name) + ' tiene restricción para ' + (dayObj.isLocalHoliday ? 'festivo local' : dayObj.type) + '.'
          });
          conflictDaySlots[d + '-' + s] = true;
        }

        if (st.daysWorked.length > 0 && st.daysWorked[st.daysWorked.length - 1] === d - 1) {
          conflicts.push({
            type: 'consecutive',
            day: dayObj.day,
            doctor: labels[docIdx],
            message: 'Días ' + days[d - 1].day + ' y ' + dayObj.day + ': ' + formatDoctorDisplay(labels[docIdx], rules[docIdx].name) + ' hace guardias consecutivas.'
          });
          conflictDaySlots[d + '-' + s] = true;
          const prevDayDocs = assignments[d - 1] || [];
          for (let ps = 0; ps < prevDayDocs.length; ps++) {
            if (prevDayDocs[ps] === docIdx) conflictDaySlots[(d - 1) + '-' + ps] = true;
          }
        }

        if (st.daysWorked.length === 0 || st.daysWorked[st.daysWorked.length - 1] !== d) {
          st.daysWorked.push(d);
        }

        st.totalShifts += 1;
        st.totalHours += dayObj.hours;

        if (dayObj.type === 'ordinario') {
          st.ordinarioCount += 1;
          st.ordinarioHours += 17;
        } else if (dayObj.type === 'sabado') {
          st.sabadoCount += 1;
          st.sabadoHours += 24;
          st.shifts24hCount += 1;
          st.specialHours += 24;
        } else if (dayObj.type === 'domingo') {
          st.domingoCount += 1;
          st.domingoHours += 24;
          st.shifts24hCount += 1;
          st.specialHours += 24;
        } else if (dayObj.type === 'festivo') {
          st.festivoCount += 1;
          st.festivoHours += 24;
          st.shifts24hCount += 1;
          st.specialHours += 24;
          if (dayObj.isLocalHoliday) st.localFestivoCount += 1;
        }
      }

      for (let i = 0; i < shiftDocs.length; i++) {
        for (let j = i + 1; j < shiftDocs.length; j++) {
          const a = shiftDocs[i];
          const b = shiftDocs[j];
          if (a === b) continue;
          const p1 = a < b ? a : b;
          const p2 = a < b ? b : a;
          const key = labels[p1] + '-' + labels[p2];
          if (!pairMap[key]) pairMap[key] = [];
          pairMap[key].push(dayObj.day);
        }
      }
    }

    for (let i = 0; i < N; i++) {
      stats[i].cumOrd = stats[i].prevOrd + stats[i].ordinarioCount;
      stats[i].cumEsp = stats[i].prevEsp + stats[i].shifts24hCount;
      stats[i].cumHours = Math.round(stats[i].prevOrd * 17 + stats[i].prevEsp * 24 + stats[i].totalHours);

      if (rules[i].fixedQuota !== null && stats[i].totalShifts !== rules[i].fixedQuota) {
        conflicts.push({
          type: 'quota',
          doctor: labels[i],
          message: formatDoctorDisplay(labels[i], rules[i].name) + ': tiene ' + stats[i].totalShifts + ' guardias asignadas pero su cupo fijo es ' + rules[i].fixedQuota + '.'
        });
      }
    }

    const repeatedPairs = [];
    let maxPairCooccurrence = 0;
    Object.keys(pairMap).forEach(function (k) {
      const cnt = pairMap[k].length;
      if (cnt > maxPairCooccurrence) maxPairCooccurrence = cnt;
      if (cnt > 1) {
        repeatedPairs.push({ pair: k, count: cnt, days: pairMap[k] });
      }
    });
    repeatedPairs.sort(function (x, y) { return y.count - x.count; });

    const freeStats = stats.filter(function (s) { return s.fixedQuota === null; });
    const refStats = freeStats.length > 0 ? freeStats : stats;

    let minH = Infinity, maxH = -Infinity, sumH = 0;
    let minEsp = Infinity, maxEsp = -Infinity;
    let minOrd = Infinity, maxOrd = -Infinity;
    let minCumEsp = Infinity, maxCumEsp = -Infinity;
    let minCumOrd = Infinity, maxCumOrd = -Infinity;
    let minCumH = Infinity, maxCumH = -Infinity;

    refStats.forEach(function (s) {
      if (s.totalHours < minH) minH = s.totalHours;
      if (s.totalHours > maxH) maxH = s.totalHours;
      sumH += s.totalHours;

      if (s.shifts24hCount < minEsp) minEsp = s.shifts24hCount;
      if (s.shifts24hCount > maxEsp) maxEsp = s.shifts24hCount;

      if (s.ordinarioCount < minOrd) minOrd = s.ordinarioCount;
      if (s.ordinarioCount > maxOrd) maxOrd = s.ordinarioCount;

      if (s.cumEsp < minCumEsp) minCumEsp = s.cumEsp;
      if (s.cumEsp > maxCumEsp) maxCumEsp = s.cumEsp;
      if (s.cumOrd < minCumOrd) minCumOrd = s.cumOrd;
      if (s.cumOrd > maxCumOrd) maxCumOrd = s.cumOrd;
      if (s.cumHours < minCumH) minCumH = s.cumHours;
      if (s.cumHours > maxCumH) maxCumH = s.cumHours;
    });

    const totalHoursMonth = stats.reduce(function (acc, s) { return acc + s.totalHours; }, 0);
    const totalShiftsMonth = stats.reduce(function (acc, s) { return acc + s.totalShifts; }, 0);

    return {
      doctorsPerShift: K,
      carryoverActive: carryover.active,
      stats: stats,
      conflicts: conflicts,
      conflictDaySlots: conflictDaySlots,
      repeatedPairs: repeatedPairs,
      maxPairCooccurrence: maxPairCooccurrence,
      repeatedPairTotalExcess: repeatedPairs.reduce(function (acc, p) { return acc + (p.count - 1); }, 0),
      freeHoursMin: isFinite(minH) ? minH : 0,
      freeHoursMax: isFinite(maxH) ? maxH : 0,
      freeHoursDiff: isFinite(minH) && isFinite(maxH) ? (maxH - minH) : 0,
      freeEspMin: isFinite(minEsp) ? minEsp : 0,
      freeEspMax: isFinite(maxEsp) ? maxEsp : 0,
      freeOrdMin: isFinite(minOrd) ? minOrd : 0,
      freeOrdMax: isFinite(maxOrd) ? maxOrd : 0,
      cumEspMin: isFinite(minCumEsp) ? minCumEsp : 0,
      cumEspMax: isFinite(maxCumEsp) ? maxCumEsp : 0,
      cumOrdMin: isFinite(minCumOrd) ? minCumOrd : 0,
      cumOrdMax: isFinite(maxCumOrd) ? maxCumOrd : 0,
      cumHoursMin: isFinite(minCumH) ? minCumH : 0,
      cumHoursMax: isFinite(maxCumH) ? maxCumH : 0,
      avgHoursRef: refStats.length > 0 ? sumH / refStats.length : 0,
      totalHoursMonth: totalHoursMonth,
      totalShiftsMonth: totalShiftsMonth
    };
  }

  /**
   * Función de coste blanda (menor es mejor):
   * Garantiza equidad ESTRICTA y SEPARADA tanto en horas/guardias Especiales (24h: Sáb/Dom/Fest)
   * como en Ordinarias (17h: L-V) y en total de horas, además de equilibrar el acumulado de 2 meses
   * cuando hay compensación del mes anterior activa.
   */
  function computeSoftEnergy(days, assignments, N, K, rules, targets) {
    const D = days.length;
    const totalShifts = new Int16Array(N);
    const hours = new Int16Array(N);
    const ord = new Int16Array(N);
    const sab = new Int16Array(N);
    const dom = new Int16Array(N);
    const fest = new Int16Array(N);
    const s24 = new Int16Array(N);
    const lastDay = new Int16Array(N);
    lastDay.fill(-10);

    const trackPairs = K >= 2;
    const pairCounts = trackPairs ? new Int16Array(N * N) : null;
    let twoDayGaps = 0;

    for (let d = 0; d < D; d++) {
      const shiftDocs = assignments[d];
      const dayObj = days[d];
      const h = dayObj.hours;
      const t = dayObj.type;

      for (let s = 0; s < K; s++) {
        const doc = shiftDocs[s];
        totalShifts[doc]++;
        hours[doc] += h;

        if (d - lastDay[doc] === 2) twoDayGaps++;
        lastDay[doc] = d;

        if (t === 'ordinario') {
          ord[doc]++;
        } else if (t === 'sabado') {
          sab[doc]++;
          s24[doc]++;
        } else if (t === 'domingo') {
          dom[doc]++;
          s24[doc]++;
        } else {
          fest[doc]++;
          s24[doc]++;
        }
      }

      if (trackPairs) {
        for (let i = 0; i < K; i++) {
          const a = shiftDocs[i];
          for (let j = i + 1; j < K; j++) {
            const b = shiftDocs[j];
            const lo = a < b ? a : b;
            const hi = a < b ? b : a;
            pairCounts[lo * N + hi]++;
          }
        }
      }
    }

    let energy = 0;
    const freeIdx = targets.freeIndices;
    const unresIdx = targets.unrestrictedFreeIndices;
    const carry = targets.carryover;
    const carryOn = Boolean(carry && carry.active);

    // 1. Equidad de ESPECIALES (24h: Sábado/Domingo/Festivo) y ORDINARIAS (17h) por separado
    //    Evita que "total horas" enmascare que un médico haga 4 especiales y otro solo 1.
    const eqGroup = unresIdx.length > 1 ? unresIdx : freeIdx;
    if (eqGroup.length > 1) {
      if (carryOn) {
        // Modo compensación intermensual: minimizar la dispersión del ACUMULADO (mes anterior + este mes)
        let minCum24 = 1e9, maxCum24 = -1e9;
        let minCumOrd = 1e9, maxCumOrd = -1e9;
        let minCumH = 1e9, maxCumH = -1e9, sumCumH = 0;
        let minCumC = 1e9, maxCumC = -1e9;

        for (let idx = 0; idx < eqGroup.length; idx++) {
          const i = eqGroup[idx];
          const c24 = carry.prevEsp[i] + s24[i];
          const cOrd = carry.prevOrd[i] + ord[i];
          const cH = carry.prevOrd[i] * 17 + carry.prevEsp[i] * 24 + hours[i];
          const cTot = c24 + cOrd;

          if (c24 < minCum24) minCum24 = c24;
          if (c24 > maxCum24) maxCum24 = c24;
          if (cOrd < minCumOrd) minCumOrd = cOrd;
          if (cOrd > maxCumOrd) maxCumOrd = cOrd;
          if (cH < minCumH) minCumH = cH;
          if (cH > maxCumH) maxCumH = cH;
          sumCumH += cH;
          if (cTot < minCumC) minCumC = cTot;
          if (cTot > maxCumC) maxCumC = cTot;
        }

        const spCum24 = maxCum24 - minCum24;
        const spCumOrd = maxCumOrd - minCumOrd;
        const spCumH = maxCumH - minCumH;
        const spCumC = maxCumC - minCumC;
        const meanCumH = sumCumH / eqGroup.length;

        // Máxima prioridad: igualar guardias especiales 24h acumuladas y ordinarias 17h acumuladas
        energy += spCum24 * spCum24 * 3200;
        if (spCum24 > 1) energy += (spCum24 - 1) * (spCum24 - 1) * 14000;

        energy += spCumOrd * spCumOrd * 1800;
        if (spCumOrd > 1) energy += (spCumOrd - 1) * (spCumOrd - 1) * 8500;

        energy += spCumH * spCumH * 140;
        if (spCumC > 1) energy += (spCumC - 1) * (spCumC - 1) * 6000;

        for (let idx = 0; idx < eqGroup.length; idx++) {
          const i = eqGroup[idx];
          const cH = carry.prevOrd[i] * 17 + carry.prevEsp[i] * 24 + hours[i];
          const dh = cH - meanCumH;
          energy += dh * dh * 45;
        }
      } else {
        // Modo mes actual estándar: dispersión estricta <= 1 tanto en Especiales (24h) como en Ordinarias (17h)
        let min24 = 1e9, max24 = -1e9;
        let minOrd = 1e9, maxOrd = -1e9;
        let minH = 1e9, maxH = -1e9, sumH = 0;
        let minC = 1e9, maxC = -1e9;

        for (let idx = 0; idx < eqGroup.length; idx++) {
          const i = eqGroup[idx];
          if (s24[i] < min24) min24 = s24[i];
          if (s24[i] > max24) max24 = s24[i];
          if (ord[i] < minOrd) minOrd = ord[i];
          if (ord[i] > maxOrd) maxOrd = ord[i];
          if (hours[i] < minH) minH = hours[i];
          if (hours[i] > maxH) maxH = hours[i];
          sumH += hours[i];
          if (totalShifts[i] < minC) minC = totalShifts[i];
          if (totalShifts[i] > maxC) maxC = totalShifts[i];
        }

        const sp24 = max24 - min24;
        const spOrd = maxOrd - minOrd;
        const spH = maxH - minH;
        const spC = maxC - minC;
        const meanH = sumH / eqGroup.length;

        // Barrera dura blanda: ningún médico sin restricciones debe diferir en > 1 guardia especial (24h)
        energy += sp24 * sp24 * 2600;
        if (sp24 > 1) energy += (sp24 - 1) * (sp24 - 1) * 14000;

        // Barrera para ordinarias (17h)
        energy += spOrd * spOrd * 1500;
        if (spOrd > 1) energy += (spOrd - 1) * (spOrd - 1) * 8500;

        // Equidad de horas totales y número total de guardias
        energy += spH * spH * 140;
        if (spC > 1) energy += (spC - 1) * (spC - 1) * 6500;

        for (let idx = 0; idx < eqGroup.length; idx++) {
          const i = eqGroup[idx];
          const dh = hours[i] - meanH;
          energy += dh * dh * 50;
        }
      }
    }

    // 2. Ajuste contra objetivos individuales proporcionales/compensados para TODOS (incluye cupos fijos y restringidos)
    let maxDev24 = 0;
    for (let i = 0; i < N; i++) {
      const d24 = s24[i] - targets.target24h[i];
      const abs24 = Math.abs(d24);
      if (abs24 > maxDev24) maxDev24 = abs24;
      energy += d24 * d24 * 2200;

      const dOrd = ord[i] - targets.targetOrd[i];
      const dTot = totalShifts[i] - targets.expectedShifts[i];
      const dSab = sab[i] - targets.targetByType.sabado[i];
      const dDom = dom[i] - targets.targetByType.domingo[i];
      const dFest = fest[i] - targets.targetByType.festivo[i];

      energy += dOrd * dOrd * 950;
      energy += dTot * dTot * 480;
      energy += dSab * dSab * 900;
      energy += dDom * dDom * 900;
      energy += dFest * dFest * 950;
    }
    energy += maxDev24 * maxDev24 * 1600;

    // 3. Variedad y mezcla equilibrada de parejas/equipos
    if (trackPairs) {
      const avgP = targets.avgPairCooccurrence;
      if (K === 2) {
        for (let i = 0; i < N; i++) {
          const base = i * N;
          for (let j = i + 1; j < N; j++) {
            const cnt = pairCounts[base + j];
            if (cnt > 1) {
              const excess = cnt - 1;
              energy += excess * excess * 900 + excess * 320;
            }
          }
        }
      } else {
        const pairWeight = Math.max(40, Math.round(420 / K));
        for (let i = 0; i < N; i++) {
          const base = i * N;
          for (let j = i + 1; j < N; j++) {
            const diff = pairCounts[base + j] - avgP;
            energy += diff * diff * pairWeight;
          }
        }
      }
    }

    // 4. Desempate de confort en descanso
    energy += twoDayGaps * 16;
    return energy;
  }

  function worksOnDay(assignments, D, d, doc) {
    if (d < 0 || d >= D) return false;
    const arr = assignments[d];
    for (let s = 0; s < arr.length; s++) {
      if (arr[s] === doc) return true;
    }
    return false;
  }

  function worksOnDayExceptSlot(dayArr, excludeSlot, doc) {
    for (let s = 0; s < dayArr.length; s++) {
      if (s !== excludeSlot && dayArr[s] === doc) return true;
    }
    return false;
  }

  function findFeasibleAssignment(days, N, K, rules, eligibleMatrix, rng) {
    const D = days.length;
    const eligibleByDay = new Array(D);
    for (let d = 0; d < D; d++) {
      const list = [];
      for (let i = 0; i < N; i++) {
        if (eligibleMatrix[i][d]) list.push(i);
      }
      eligibleByDay[d] = list;
    }

    const fixedDoctors = [];
    for (let i = 0; i < N; i++) {
      if (rules[i].fixedQuota !== null) fixedDoctors.push(i);
    }

    const assignments = new Array(D);
    const counts = new Int16Array(N);

    for (let d = 0; d < D; d++) {
      const prevDaySet = d > 0 ? assignments[d - 1] : null;
      const cands = eligibleByDay[d].slice();

      cands.sort(function (a, b) {
        const prevA = prevDaySet && prevDaySet.indexOf(a) !== -1 ? 1 : 0;
        const prevB = prevDaySet && prevDaySet.indexOf(b) !== -1 ? 1 : 0;
        if (prevA !== prevB) return prevA - prevB;

        const needA = rules[a].fixedQuota !== null ? (rules[a].fixedQuota - counts[a]) : 0;
        const needB = rules[b].fixedQuota !== null ? (rules[b].fixedQuota - counts[b]) : 0;
        const overA = rules[a].fixedQuota !== null && counts[a] >= rules[a].fixedQuota ? 1 : 0;
        const overB = rules[b].fixedQuota !== null && counts[b] >= rules[b].fixedQuota ? 1 : 0;
        if (overA !== overB) return overA - overB;
        if ((needA > 0) !== (needB > 0)) return needB - needA;

        return (counts[a] + rng() * 1.6) - (counts[b] + rng() * 1.6);
      });

      const chosen = new Array(K);
      for (let s = 0; s < K; s++) {
        const doc = cands[s];
        chosen[s] = doc;
        counts[doc]++;
      }
      assignments[d] = chosen;
    }

    function computeHardPenalty() {
      let pen = 0;
      for (let d = 0; d < D; d++) {
        const cur = assignments[d];
        for (let i = 0; i < K; i++) {
          const doc = cur[i];
          for (let j = i + 1; j < K; j++) {
            if (cur[j] === doc) pen += 1000;
          }
          if (d > 0) {
            const prev = assignments[d - 1];
            for (let p = 0; p < K; p++) {
              if (prev[p] === doc) {
                pen += 50;
                break;
              }
            }
          }
        }
      }
      for (let idx = 0; idx < fixedDoctors.length; idx++) {
        const i = fixedDoctors[idx];
        const diff = Math.abs(counts[i] - rules[i].fixedQuota);
        if (diff > 0) pen += diff * 40;
      }
      return pen;
    }

    let currentPen = computeHardPenalty();
    if (currentPen === 0) return assignments;

    const maxSteps = 24000 + K * 3500;
    let temp = 120;
    const cooling = Math.pow(0.2 / 120, 1 / maxSteps);

    for (let step = 0; step < maxSteps && currentPen > 0; step++) {
      if (rng() < 0.58) {
        const d = Math.floor(rng() * D);
        const s = Math.floor(rng() * K);
        const oldDoc = assignments[d][s];
        const cands = eligibleByDay[d];
        if (cands.length <= K) continue;

        const newDoc = cands[Math.floor(rng() * cands.length)];
        if (newDoc === oldDoc || worksOnDayExceptSlot(assignments[d], s, newDoc)) continue;

        assignments[d][s] = newDoc;
        counts[oldDoc]--;
        counts[newDoc]++;

        const nextPen = computeHardPenalty();
        const delta = nextPen - currentPen;
        if (delta <= 0 || rng() < Math.exp(-delta / temp)) {
          currentPen = nextPen;
        } else {
          assignments[d][s] = oldDoc;
          counts[oldDoc]++;
          counts[newDoc]--;
        }
      } else {
        const d1 = Math.floor(rng() * D);
        let d2 = Math.floor(rng() * (D - 1));
        if (d2 >= d1) d2++;
        const s1 = Math.floor(rng() * K);
        const s2 = Math.floor(rng() * K);
        const u = assignments[d1][s1];
        const v = assignments[d2][s2];
        if (u === v) continue;
        if (!eligibleMatrix[u][d2] || !eligibleMatrix[v][d1]) continue;
        if (worksOnDayExceptSlot(assignments[d1], s1, v) || worksOnDayExceptSlot(assignments[d2], s2, u)) continue;

        assignments[d1][s1] = v;
        assignments[d2][s2] = u;

        const nextPen = computeHardPenalty();
        const delta = nextPen - currentPen;
        if (delta <= 0 || rng() < Math.exp(-delta / temp)) {
          currentPen = nextPen;
        } else {
          assignments[d1][s1] = u;
          assignments[d2][s2] = v;
        }
      }
      temp *= cooling;
    }

    return currentPen === 0 ? assignments : null;
  }

  function canSwapFeasibly(assignments, D, eligibleMatrix, d1, s1, d2, s2) {
    if (d1 === d2) return false;
    const u = assignments[d1][s1];
    const v = assignments[d2][s2];
    if (u === v) return false;

    if (!eligibleMatrix[u][d2] || !eligibleMatrix[v][d1]) return false;
    if (worksOnDayExceptSlot(assignments[d1], s1, v) || worksOnDayExceptSlot(assignments[d2], s2, u)) return false;

    if (d1 - 1 >= 0 && d1 - 1 !== d2 && worksOnDay(assignments, D, d1 - 1, v)) return false;
    if (d1 + 1 < D && d1 + 1 !== d2 && worksOnDay(assignments, D, d1 + 1, v)) return false;

    if (d2 - 1 >= 0 && d2 - 1 !== d1 && worksOnDay(assignments, D, d2 - 1, u)) return false;
    if (d2 + 1 < D && d2 + 1 !== d1 && worksOnDay(assignments, D, d2 + 1, u)) return false;

    return true;
  }

  function optimizeFeasibleSchedule(days, startAssignments, N, K, rules, eligibleMatrix, targets, rng) {
    const D = days.length;
    const current = startAssignments.map(function (arr) { return arr.slice(); });
    const freeIdx = targets.freeIndices;

    const freeEligibleByDay = new Array(D);
    for (let d = 0; d < D; d++) {
      const list = [];
      for (let idx = 0; idx < freeIdx.length; idx++) {
        const doc = freeIdx[idx];
        if (eligibleMatrix[doc][d]) list.push(doc);
      }
      freeEligibleByDay[d] = list;
    }

    let currentE = computeSoftEnergy(days, current, N, K, rules, targets);
    let best = current.map(function (arr) { return arr.slice(); });
    let bestE = currentE;

    const iterations = K <= 3 ? 13000 : K <= 6 ? 9500 : 7500;
    let temp = 2200;
    const cooling = Math.pow(0.5 / 2200, 1 / iterations);

    for (let iter = 0; iter < iterations; iter++) {
      const doReplace = freeIdx.length >= 2 && rng() < 0.45;

      if (doReplace) {
        const d = Math.floor(rng() * D);
        const s = Math.floor(rng() * K);
        const oldDoc = current[d][s];
        if (rules[oldDoc].fixedQuota !== null) continue;

        const cands = freeEligibleByDay[d];
        if (cands.length < 2) continue;

        const newDoc = cands[Math.floor(rng() * cands.length)];
        if (newDoc === oldDoc || worksOnDayExceptSlot(current[d], s, newDoc)) continue;
        if (worksOnDay(current, D, d - 1, newDoc) || worksOnDay(current, D, d + 1, newDoc)) continue;

        current[d][s] = newDoc;
        const nextE = computeSoftEnergy(days, current, N, K, rules, targets);
        const delta = nextE - currentE;

        if (delta <= 0 || rng() < Math.exp(-delta / temp)) {
          currentE = nextE;
          if (currentE < bestE) {
            bestE = currentE;
            best = current.map(function (arr) { return arr.slice(); });
          }
        } else {
          current[d][s] = oldDoc;
        }
      } else {
        const d1 = Math.floor(rng() * D);
        let d2 = Math.floor(rng() * (D - 1));
        if (d2 >= d1) d2++;
        const s1 = Math.floor(rng() * K);
        const s2 = Math.floor(rng() * K);

        if (!canSwapFeasibly(current, D, eligibleMatrix, d1, s1, d2, s2)) continue;

        const u = current[d1][s1];
        const v = current[d2][s2];
        current[d1][s1] = v;
        current[d2][s2] = u;

        const nextE = computeSoftEnergy(days, current, N, K, rules, targets);
        const delta = nextE - currentE;

        if (delta <= 0 || rng() < Math.exp(-delta / temp)) {
          currentE = nextE;
          if (currentE < bestE) {
            bestE = currentE;
            best = current.map(function (arr) { return arr.slice(); });
          }
        } else {
          current[d1][s1] = u;
          current[d2][s2] = v;
        }
      }

      temp *= cooling;
    }

    let improved = true;
    let polishRounds = 0;
    const maxRounds = K <= 3 ? 5 : 2;
    let evalBudget = K <= 3 ? 12000 : 4500;

    while (improved && polishRounds < maxRounds && evalBudget > 0) {
      improved = false;
      polishRounds++;

      if (freeIdx.length >= 2) {
        for (let d = 0; d < D && evalBudget > 0; d++) {
          const cands = freeEligibleByDay[d];
          for (let s = 0; s < K && evalBudget > 0; s++) {
            const oldDoc = best[d][s];
            if (rules[oldDoc].fixedQuota !== null) continue;
            for (let c = 0; c < cands.length && evalBudget > 0; c++) {
              const newDoc = cands[c];
              if (newDoc === oldDoc || worksOnDayExceptSlot(best[d], s, newDoc)) continue;
              if (worksOnDay(best, D, d - 1, newDoc) || worksOnDay(best, D, d + 1, newDoc)) continue;

              best[d][s] = newDoc;
              evalBudget--;
              const candE = computeSoftEnergy(days, best, N, K, rules, targets);
              if (candE + 1e-6 < bestE) {
                bestE = candE;
                improved = true;
                break;
              } else {
                best[d][s] = oldDoc;
              }
            }
          }
        }
      }

      if (K <= 3) {
        for (let d1 = 0; d1 < D && evalBudget > 0; d1++) {
          for (let d2 = d1 + 1; d2 < D && evalBudget > 0; d2++) {
            for (let s1 = 0; s1 < K && evalBudget > 0; s1++) {
              for (let s2 = 0; s2 < K && evalBudget > 0; s2++) {
                if (!canSwapFeasibly(best, D, eligibleMatrix, d1, s1, d2, s2)) continue;
                const u = best[d1][s1];
                const v = best[d2][s2];
                best[d1][s1] = v;
                best[d2][s2] = u;
                evalBudget--;

                const candE = computeSoftEnergy(days, best, N, K, rules, targets);
                if (candE + 1e-6 < bestE) {
                  bestE = candE;
                  improved = true;
                } else {
                  best[d1][s1] = u;
                  best[d2][s2] = v;
                }
              }
            }
          }
        }
      } else {
        for (let tries = 0; tries < 1800 && evalBudget > 0; tries++) {
          const d1 = Math.floor(rng() * D);
          let d2 = Math.floor(rng() * (D - 1));
          if (d2 >= d1) d2++;
          const s1 = Math.floor(rng() * K);
          const s2 = Math.floor(rng() * K);
          if (!canSwapFeasibly(best, D, eligibleMatrix, d1, s1, d2, s2)) continue;
          const u = best[d1][s1];
          const v = best[d2][s2];
          best[d1][s1] = v;
          best[d2][s2] = u;
          evalBudget--;

          const candE = computeSoftEnergy(days, best, N, K, rules, targets);
          if (candE + 1e-6 < bestE) {
            bestE = candE;
            improved = true;
          } else {
            best[d1][s1] = u;
            best[d2][s2] = v;
          }
        }
      }
    }

    best.forEach(function (arr) {
      arr.sort(function (a, b) { return a - b; });
    });

    return { assignments: best, energy: bestE };
  }

  /**
   * Punto de entrada principal del planificador.
   * prevMonthCarryover: { enabled: boolean, byDoctor: { A: { ord, esp }, ... } }
   */
  function generateSchedule(days, doctorCount, doctorRulesMap, seed, doctorsPerShift, prevMonthCarryover) {
    const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const K = clampDoctorsPerShift(doctorsPerShift);
    const validation = validateFeasibility(days, doctorCount, doctorRulesMap, K);

    if (!validation.feasible) {
      return {
        success: false,
        errors: validation.errors,
        assignments: null,
        evaluation: null,
        doctorsPerShift: K
      };
    }

    const rules = validation.rules;
    const eligibleMatrix = validation.eligibleMatrix;
    const carryover = normalizeCarryover(doctorCount, prevMonthCarryover);
    const targets = computeFairTargets(days, rules, eligibleMatrix, validation.maxCapByDoctor, K, carryover);
    const baseSeed = (Number(seed) || 1) * 7919 + days.length * 97 + doctorCount * 31 + K * 13;

    let bestSolution = null;
    const trials = K <= 4 ? 3 : 2;

    for (let trial = 0; trial < trials; trial++) {
      let feasible = null;
      for (let attempt = 0; attempt < 16 && !feasible; attempt++) {
        const rngInit = createPRNG(baseSeed + trial * 10007 + attempt * 503);
        feasible = findFeasibleAssignment(days, doctorCount, K, rules, eligibleMatrix, rngInit);
      }

      if (!feasible) continue;

      const rngOpt = createPRNG(baseSeed + trial * 20011 + 991);
      const opt = optimizeFeasibleSchedule(days, feasible, doctorCount, K, rules, eligibleMatrix, targets, rngOpt);

      if (!bestSolution || opt.energy < bestSolution.energy) {
        bestSolution = opt;
      }
    }

    if (!bestSolution) {
      return {
        success: false,
        errors: [
          'No se encontró una combinación válida con las restricciones actuales para ' + K + ' médicos por guardia. Revise los días bloqueados por vacaciones, los cupos fijos y las exclusiones.'
        ],
        assignments: null,
        evaluation: null,
        doctorsPerShift: K
      };
    }

    const evaluation = evaluateSchedule(days, bestSolution.assignments, doctorCount, doctorRulesMap, K, prevMonthCarryover);
    const elapsedMs = Math.round((typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0);

    return {
      success: true,
      errors: [],
      assignments: bestSolution.assignments,
      energy: bestSolution.energy,
      evaluation: evaluation,
      doctorsPerShift: K,
      elapsedMs: elapsedMs
    };
  }

  global.GuardiasScheduler = {
    ALPHABET: ALPHABET,
    getDoctorLabels: getDoctorLabels,
    clampDoctorsPerShift: clampDoctorsPerShift,
    formatBlockedDaysSummary: formatBlockedDaysSummary,
    formatDoctorDisplay: formatDoctorDisplay,
    isDoctorEligibleOnDay: isDoctorEligibleOnDay,
    maxNonAdjacentDays: maxNonAdjacentDays,
    validateFeasibility: validateFeasibility,
    evaluateSchedule: evaluateSchedule,
    generateSchedule: generateSchedule
  };
})(window);
