/**
 * Algoritmo de Asignación Equitativa de Guardias Médicas (España)
 * Prioridades estrictas:
 *  1. Parejas obligatorias (2 médicos distintos por día).
 *  2. Descanso obligatorio (sin días consecutivos).
 *  3. Respeto absoluto a restricciones (vacaciones/días bloqueados, exclusiones Sáb/Dom/Fest y cupos fijos exactos).
 *  4. Equidad total de horas (17h ordinarias / 24h fin de semana y festivo nacional/autonómico/local) y tipos de día.
 *  5. Variedad de parejas (minimizar coincidencias repetidas en el mes).
 */
(function (global) {
  'use strict';

  const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';

  function getDoctorLabels(count) {
    const n = Math.max(1, Math.min(26, Number(count) || 1));
    return ALPHABET.slice(0, n).split('');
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

  /**
   * Formatea una lista de días bloqueados [4, 5, 6, 12, 15, 16] como "4–6, 12, 15–16".
   */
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

  /**
   * Máximo número de días no consecutivos en los que puede trabajar un médico (DP O(D)).
   */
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
   * Pre-validación matemática de factibilidad antes de ejecutar el algoritmo.
   */
  function validateFeasibility(days, doctorCount, doctorRulesMap) {
    const D = days.length;
    const totalSlots = D * 2;
    const errors = [];

    if (doctorCount < 4) {
      errors.push('Se necesitan al menos 4 médicos participantes para asignar 2 médicos por día sin repetir días consecutivos.');
      return { feasible: false, errors: errors };
    }

    const rules = normalizeDoctorRules(doctorCount, doctorRulesMap);
    const eligibleMatrix = [];

    for (let i = 0; i < doctorCount; i++) {
      const row = days.map(function (d) { return isDoctorEligibleOnDay(d, rules[i]); });
      eligibleMatrix.push(row);
    }

    // 1. Verificar al menos 2 médicos elegibles cada día
    const impossibleDays = [];
    for (let d = 0; d < D; d++) {
      let avail = 0;
      for (let i = 0; i < doctorCount; i++) {
        if (eligibleMatrix[i][d]) avail++;
      }
      if (avail < 2) {
        impossibleDays.push('día ' + days[d].day + ' (' + (days[d].isLocalHoliday ? 'festivo local' : days[d].type) + ')');
      }
    }
    if (impossibleDays.length > 0) {
      errors.push('Hay días con menos de 2 médicos disponibles por las exclusiones o vacaciones bloqueadas: ' + impossibleDays.slice(0, 5).join(', ') + (impossibleDays.length > 5 ? '...' : '') + '.');
    }

    // 2. Verificar que en cada par de días consecutivos existan al menos 4 médicos elegibles en unión
    for (let d = 0; d < D - 1; d++) {
      let unionAvail = 0;
      for (let i = 0; i < doctorCount; i++) {
        if (eligibleMatrix[i][d] || eligibleMatrix[i][d + 1]) unionAvail++;
      }
      if (unionAvail < 4) {
        errors.push('Entre los días ' + days[d].day + ' y ' + days[d + 1].day + ' no hay al menos 4 médicos disponibles en conjunto para respetar el descanso (revise vacaciones y exclusiones).');
        break;
      }
    }

    // 3. Verificar cupos fijos individuales y capacidad combinada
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
      errors.push('La suma de cupos fijos (' + sumFixed + ') supera el total de turnos del mes (' + totalSlots + ' turnos para ' + D + ' días).');
    }

    if (fixedCount === doctorCount && sumFixed !== totalSlots) {
      errors.push('Todos los médicos tienen cupo fijo, pero la suma (' + sumFixed + ') debe ser exactamente igual a ' + totalSlots + ' turnos (2 por cada día del mes).');
    }

    if (sumMaxCapacityAll < totalSlots) {
      errors.push('La capacidad máxima combinada de todos los médicos (' + sumMaxCapacityAll + ') es insuficiente para cubrir los ' + totalSlots + ' turnos del mes respetando descanso, vacaciones y exclusiones.');
    }

    return {
      feasible: errors.length === 0,
      errors: errors,
      rules: rules,
      eligibleMatrix: eligibleMatrix,
      maxCapByDoctor: maxCapByDoctor
    };
  }

  /**
   * Calcula objetivos proporcionales ideales para la función de coste de equidad
   * (respetando topes de capacidad si algún médico bloquea muchos días de vacaciones).
   */
  function computeFairTargets(days, rules, eligibleMatrix, maxCapByDoctor) {
    const N = rules.length;
    const D = days.length;
    const totalSlots = D * 2;

    let sumFixed = 0;
    const freeIndices = [];
    for (let i = 0; i < N; i++) {
      if (rules[i].fixedQuota !== null) {
        sumFixed += rules[i].fixedQuota;
      } else {
        freeIndices.push(i);
      }
    }

    const remainingSlots = totalSlots - sumFixed;
    const expectedShifts = new Array(N).fill(0);
    for (let i = 0; i < N; i++) {
      if (rules[i].fixedQuota !== null) {
        expectedShifts[i] = rules[i].fixedQuota;
      }
    }

    // Reparto equitativo con tope de capacidad (water-filling) para médicos libres con muchas vacaciones
    if (freeIndices.length > 0) {
      let uncapped = freeIndices.slice();
      let left = remainingSlots;
      let changed = true;

      while (changed && uncapped.length > 0) {
        changed = false;
        const share = left / uncapped.length;
        const nextUncapped = [];
        for (let k = 0; k < uncapped.length; k++) {
          const i = uncapped[k];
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
        for (let k = 0; k < uncapped.length; k++) {
          expectedShifts[uncapped[k]] = finalShare;
        }
      }
    }

    const avgFreeShifts = freeIndices.length > 0 ? remainingSlots / freeIndices.length : 0;

    // Contar slots por tipo de día
    const typeSlots = { ordinario: 0, sabado: 0, domingo: 0, festivo: 0 };
    const typeDays = { ordinario: [], sabado: [], domingo: [], festivo: [] };
    for (let d = 0; d < D; d++) {
      typeSlots[days[d].type] += 2;
      typeDays[days[d].type].push(d);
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
          // Ponderar por expectedShifts y disponibilidad real en ese tipo de día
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

    const target24h = new Array(N);
    const total24hSlots = typeSlots.sabado + typeSlots.domingo + typeSlots.festivo;
    const totalMonthHours = typeSlots.ordinario * 17 + total24hSlots * 24;

    let expectedFixedHours = 0;
    for (let i = 0; i < N; i++) {
      target24h[i] = targetByType.sabado[i] + targetByType.domingo[i] + targetByType.festivo[i];
      if (rules[i].fixedQuota !== null) {
        const clamped24 = Math.min(rules[i].fixedQuota, target24h[i]);
        target24h[i] = clamped24;
        expectedFixedHours += clamped24 * 24 + (rules[i].fixedQuota - clamped24) * 17;
      }
    }

    const targetFreeHours = freeIndices.length > 0 ? (totalMonthHours - expectedFixedHours) / freeIndices.length : 0;

    return {
      freeIndices: freeIndices,
      avgFreeShifts: avgFreeShifts,
      expectedShifts: expectedShifts,
      targetByType: targetByType,
      target24h: target24h,
      targetFreeHours: targetFreeHours
    };
  }

  /**
   * Evalúa un cuadrante completo (estadísticas por médico, conflictos y métricas de equidad).
   */
  function evaluateSchedule(days, assignments, doctorCount, doctorRulesMap) {
    const D = days.length;
    const N = doctorCount;
    const rules = normalizeDoctorRules(N, doctorRulesMap);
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
        totalHours: 0,
        daysWorked: []
      };
    });

    const conflicts = [];
    const conflictDaySlots = {};
    const pairMap = {};

    for (let d = 0; d < D; d++) {
      const pair = assignments[d];
      if (!pair || pair.length !== 2) continue;
      const a = pair[0];
      const b = pair[1];
      const dayObj = days[d];

      if (a === b) {
        conflicts.push({
          type: 'duplicate',
          day: dayObj.day,
          message: 'Día ' + dayObj.day + ': ' + formatDoctorDisplay(labels[a], rules[a].name) + ' está duplicado en la misma guardia.'
        });
        conflictDaySlots[d + '-0'] = true;
        conflictDaySlots[d + '-1'] = true;
      }

      [a, b].forEach(function (docIdx, slotIdx) {
        const st = stats[docIdx];
        if (!st) return;

        if (rules[docIdx].blockedDaysSet[dayObj.day]) {
          conflicts.push({
            type: 'vacation',
            day: dayObj.day,
            doctor: labels[docIdx],
            message: 'Día ' + dayObj.day + ': ' + formatDoctorDisplay(labels[docIdx], rules[docIdx].name) + ' tiene ese día bloqueado por vacaciones.'
          });
          conflictDaySlots[d + '-' + slotIdx] = true;
        } else if (!isDoctorEligibleOnDay(dayObj, rules[docIdx])) {
          conflicts.push({
            type: 'exclusion',
            day: dayObj.day,
            doctor: labels[docIdx],
            message: 'Día ' + dayObj.day + ': ' + formatDoctorDisplay(labels[docIdx], rules[docIdx].name) + ' tiene restricción para ' + (dayObj.isLocalHoliday ? 'festivo local' : dayObj.type) + '.'
          });
          conflictDaySlots[d + '-' + slotIdx] = true;
        }

        if (st.daysWorked.length > 0 && st.daysWorked[st.daysWorked.length - 1] === d - 1) {
          conflicts.push({
            type: 'consecutive',
            day: dayObj.day,
            doctor: labels[docIdx],
            message: 'Días ' + days[d - 1].day + ' y ' + dayObj.day + ': ' + formatDoctorDisplay(labels[docIdx], rules[docIdx].name) + ' hace guardias consecutivas.'
          });
          conflictDaySlots[d + '-' + slotIdx] = true;
          const prevPair = assignments[d - 1];
          if (prevPair[0] === docIdx) conflictDaySlots[(d - 1) + '-0'] = true;
          if (prevPair[1] === docIdx) conflictDaySlots[(d - 1) + '-1'] = true;
        }

        st.daysWorked.push(d);
        st.totalShifts += 1;
        st.totalHours += dayObj.hours;

        if (dayObj.type === 'ordinario') {
          st.ordinarioCount += 1;
          st.ordinarioHours += 17;
        } else if (dayObj.type === 'sabado') {
          st.sabadoCount += 1;
          st.sabadoHours += 24;
          st.shifts24hCount += 1;
        } else if (dayObj.type === 'domingo') {
          st.domingoCount += 1;
          st.domingoHours += 24;
          st.shifts24hCount += 1;
        } else if (dayObj.type === 'festivo') {
          st.festivoCount += 1;
          st.festivoHours += 24;
          st.shifts24hCount += 1;
          if (dayObj.isLocalHoliday) st.localFestivoCount += 1;
        }
      });

      if (a !== b) {
        const p1 = Math.min(a, b);
        const p2 = Math.max(a, b);
        const key = labels[p1] + '-' + labels[p2];
        if (!pairMap[key]) pairMap[key] = [];
        pairMap[key].push(dayObj.day);
      }
    }

    for (let i = 0; i < N; i++) {
      if (rules[i].fixedQuota !== null && stats[i].totalShifts !== rules[i].fixedQuota) {
        conflicts.push({
          type: 'quota',
          doctor: labels[i],
          message: formatDoctorDisplay(labels[i], rules[i].name) + ': tiene ' + stats[i].totalShifts + ' guardias asignadas pero su cupo fijo es ' + rules[i].fixedQuota + '.'
        });
      }
    }

    const repeatedPairs = [];
    Object.keys(pairMap).forEach(function (k) {
      if (pairMap[k].length > 1) {
        repeatedPairs.push({ pair: k, count: pairMap[k].length, days: pairMap[k] });
      }
    });
    repeatedPairs.sort(function (x, y) { return y.count - x.count; });

    const freeStats = stats.filter(function (s) { return s.fixedQuota === null; });
    const refStats = freeStats.length > 0 ? freeStats : stats;

    let minH = Infinity;
    let maxH = -Infinity;
    let sumH = 0;
    refStats.forEach(function (s) {
      if (s.totalHours < minH) minH = s.totalHours;
      if (s.totalHours > maxH) maxH = s.totalHours;
      sumH += s.totalHours;
    });

    const totalHoursMonth = stats.reduce(function (acc, s) { return acc + s.totalHours; }, 0);
    const totalShiftsMonth = stats.reduce(function (acc, s) { return acc + s.totalShifts; }, 0);

    return {
      stats: stats,
      conflicts: conflicts,
      conflictDaySlots: conflictDaySlots,
      repeatedPairs: repeatedPairs,
      repeatedPairTotalExcess: repeatedPairs.reduce(function (acc, p) { return acc + (p.count - 1); }, 0),
      freeHoursMin: isFinite(minH) ? minH : 0,
      freeHoursMax: isFinite(maxH) ? maxH : 0,
      freeHoursDiff: isFinite(minH) && isFinite(maxH) ? (maxH - minH) : 0,
      avgHoursRef: refStats.length > 0 ? sumH / refStats.length : 0,
      totalHoursMonth: totalHoursMonth,
      totalShiftsMonth: totalShiftsMonth
    };
  }

  /**
   * Calcula la energía blanda (menor es mejor) para una solución 100% factible.
   */
  function computeSoftEnergy(days, assignments, N, rules, targets) {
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

    const pairCounts = new Int16Array(N * N);
    let twoDayGaps = 0;

    for (let d = 0; d < D; d++) {
      const a = assignments[d][0];
      const b = assignments[d][1];
      const dayObj = days[d];
      const h = dayObj.hours;
      const t = dayObj.type;

      totalShifts[a]++;
      totalShifts[b]++;
      hours[a] += h;
      hours[b] += h;

      if (d - lastDay[a] === 2) twoDayGaps++;
      if (d - lastDay[b] === 2) twoDayGaps++;
      lastDay[a] = d;
      lastDay[b] = d;

      if (t === 'ordinario') {
        ord[a]++;
        ord[b]++;
      } else if (t === 'sabado') {
        sab[a]++;
        sab[b]++;
        s24[a]++;
        s24[b]++;
      } else if (t === 'domingo') {
        dom[a]++;
        dom[b]++;
        s24[a]++;
        s24[b]++;
      } else {
        fest[a]++;
        fest[b]++;
        s24[a]++;
        s24[b]++;
      }

      const lo = a < b ? a : b;
      const hi = a < b ? b : a;
      pairCounts[lo * N + hi]++;
    }

    let energy = 0;

    const freeIdx = targets.freeIndices;
    if (freeIdx.length > 1) {
      let minFreeH = 1e9;
      let maxFreeH = -1e9;
      let sumFreeH = 0;
      let minFreeC = 1e9;
      let maxFreeC = -1e9;

      for (let k = 0; k < freeIdx.length; k++) {
        const i = freeIdx[k];
        const hi = hours[i];
        const ci = totalShifts[i];
        if (hi < minFreeH) minFreeH = hi;
        if (hi > maxFreeH) maxFreeH = hi;
        sumFreeH += hi;
        if (ci < minFreeC) minFreeC = ci;
        if (ci > maxFreeC) maxFreeC = ci;
      }

      const meanFreeH = sumFreeH / freeIdx.length;
      const spreadH = maxFreeH - minFreeH;
      energy += spreadH * spreadH * 180;

      for (let k = 0; k < freeIdx.length; k++) {
        const i = freeIdx[k];
        const dh = hours[i] - meanFreeH;
        energy += dh * dh * 65;

        const dc = totalShifts[i] - targets.expectedShifts[i];
        energy += dc * dc * 320;
      }

      const spreadC = maxFreeC - minFreeC;
      if (spreadC > 1) {
        energy += (spreadC - 1) * (spreadC - 1) * 4500;
      }
    }

    let maxDev24 = 0;
    for (let i = 0; i < N; i++) {
      const d24 = s24[i] - targets.target24h[i];
      const abs24 = Math.abs(d24);
      if (abs24 > maxDev24) maxDev24 = abs24;
      energy += d24 * d24 * 1400;

      const dOrd = ord[i] - targets.targetByType.ordinario[i];
      const dSab = sab[i] - targets.targetByType.sabado[i];
      const dDom = dom[i] - targets.targetByType.domingo[i];
      const dFest = fest[i] - targets.targetByType.festivo[i];

      energy += dOrd * dOrd * 350;
      energy += dSab * dSab * 850;
      energy += dDom * dDom * 850;
      energy += dFest * dFest * 900;
    }
    energy += maxDev24 * maxDev24 * 1200;

    for (let i = 0; i < N; i++) {
      const base = i * N;
      for (let j = i + 1; j < N; j++) {
        const cnt = pairCounts[base + j];
        if (cnt > 1) {
          const excess = cnt - 1;
          energy += excess * excess * 950 + excess * 350;
        }
      }
    }

    energy += twoDayGaps * 18;
    return energy;
  }

  function worksOnDay(assignments, D, d, doc) {
    if (d < 0 || d >= D) return false;
    return assignments[d][0] === doc || assignments[d][1] === doc;
  }

  function findFeasibleAssignment(days, N, rules, eligibleMatrix, rng) {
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
      const cands = eligibleByDay[d].slice();
      cands.sort(function (a, b) {
        const prevA = d > 0 && (assignments[d - 1][0] === a || assignments[d - 1][1] === a) ? 1 : 0;
        const prevB = d > 0 && (assignments[d - 1][0] === b || assignments[d - 1][1] === b) ? 1 : 0;
        if (prevA !== prevB) return prevA - prevB;

        const needA = rules[a].fixedQuota !== null ? (rules[a].fixedQuota - counts[a]) : 0;
        const needB = rules[b].fixedQuota !== null ? (rules[b].fixedQuota - counts[b]) : 0;
        const overA = rules[a].fixedQuota !== null && counts[a] >= rules[a].fixedQuota ? 1 : 0;
        const overB = rules[b].fixedQuota !== null && counts[b] >= rules[b].fixedQuota ? 1 : 0;
        if (overA !== overB) return overA - overB;
        if ((needA > 0) !== (needB > 0)) return needB - needA;

        const scoreA = counts[a] + rng() * 1.6;
        const scoreB = counts[b] + rng() * 1.6;
        return scoreA - scoreB;
      });

      const first = cands[0];
      const second = cands[1];
      assignments[d] = [first, second];
      counts[first]++;
      counts[second]++;
    }

    function computeHardPenalty() {
      let pen = 0;
      for (let d = 0; d < D; d++) {
        const a = assignments[d][0];
        const b = assignments[d][1];
        if (a === b) pen += 1000;
        if (d > 0) {
          const pa = assignments[d - 1][0];
          const pb = assignments[d - 1][1];
          if (a === pa || a === pb) pen += 50;
          if (b === pa || b === pb) pen += 50;
        }
      }
      for (let k = 0; k < fixedDoctors.length; k++) {
        const i = fixedDoctors[k];
        const diff = Math.abs(counts[i] - rules[i].fixedQuota);
        if (diff > 0) pen += diff * 40;
      }
      return pen;
    }

    let currentPen = computeHardPenalty();
    if (currentPen === 0) return assignments;

    const maxSteps = 24000;
    let temp = 120;
    const cooling = Math.pow(0.2 / 120, 1 / maxSteps);

    for (let step = 0; step < maxSteps && currentPen > 0; step++) {
      if (rng() < 0.58) {
        const d = Math.floor(rng() * D);
        const s = rng() < 0.5 ? 0 : 1;
        const oldDoc = assignments[d][s];
        const otherDoc = assignments[d][1 - s];
        const cands = eligibleByDay[d];
        if (cands.length <= 2) continue;

        const newDoc = cands[Math.floor(rng() * cands.length)];
        if (newDoc === oldDoc || newDoc === otherDoc) continue;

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
        const s1 = rng() < 0.5 ? 0 : 1;
        const s2 = rng() < 0.5 ? 0 : 1;
        const u = assignments[d1][s1];
        const v = assignments[d2][s2];
        if (u === v) continue;
        if (!eligibleMatrix[u][d2] || !eligibleMatrix[v][d1]) continue;
        if (assignments[d1][1 - s1] === v || assignments[d2][1 - s2] === u) continue;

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
    if (assignments[d1][1 - s1] === v || assignments[d2][1 - s2] === u) return false;

    if (d1 - 1 >= 0 && d1 - 1 !== d2 && worksOnDay(assignments, D, d1 - 1, v)) return false;
    if (d1 + 1 < D && d1 + 1 !== d2 && worksOnDay(assignments, D, d1 + 1, v)) return false;

    if (d2 - 1 >= 0 && d2 - 1 !== d1 && worksOnDay(assignments, D, d2 - 1, u)) return false;
    if (d2 + 1 < D && d2 + 1 !== d1 && worksOnDay(assignments, D, d2 + 1, u)) return false;

    return true;
  }

  function optimizeFeasibleSchedule(days, startAssignments, N, rules, eligibleMatrix, targets, rng) {
    const D = days.length;
    const current = startAssignments.map(function (p) { return [p[0], p[1]]; });
    const freeIdx = targets.freeIndices;

    const freeEligibleByDay = new Array(D);
    for (let d = 0; d < D; d++) {
      const list = [];
      for (let k = 0; k < freeIdx.length; k++) {
        const doc = freeIdx[k];
        if (eligibleMatrix[doc][d]) list.push(doc);
      }
      freeEligibleByDay[d] = list;
    }

    let currentE = computeSoftEnergy(days, current, N, rules, targets);
    let best = current.map(function (p) { return [p[0], p[1]]; });
    let bestE = currentE;

    const iterations = 14000;
    let temp = 1800;
    const cooling = Math.pow(0.5 / 1800, 1 / iterations);

    for (let iter = 0; iter < iterations; iter++) {
      const doReplace = freeIdx.length >= 2 && rng() < 0.45;

      if (doReplace) {
        const d = Math.floor(rng() * D);
        const s = rng() < 0.5 ? 0 : 1;
        const oldDoc = current[d][s];
        if (rules[oldDoc].fixedQuota !== null) continue;

        const cands = freeEligibleByDay[d];
        if (cands.length < 2) continue;

        const newDoc = cands[Math.floor(rng() * cands.length)];
        if (newDoc === oldDoc || newDoc === current[d][1 - s]) continue;
        if (worksOnDay(current, D, d - 1, newDoc) || worksOnDay(current, D, d + 1, newDoc)) continue;

        current[d][s] = newDoc;
        const nextE = computeSoftEnergy(days, current, N, rules, targets);
        const delta = nextE - currentE;

        if (delta <= 0 || rng() < Math.exp(-delta / temp)) {
          currentE = nextE;
          if (currentE < bestE) {
            bestE = currentE;
            best = current.map(function (p) { return [p[0], p[1]]; });
          }
        } else {
          current[d][s] = oldDoc;
        }
      } else {
        const d1 = Math.floor(rng() * D);
        let d2 = Math.floor(rng() * (D - 1));
        if (d2 >= d1) d2++;
        const s1 = rng() < 0.5 ? 0 : 1;
        const s2 = rng() < 0.5 ? 0 : 1;

        if (!canSwapFeasibly(current, D, eligibleMatrix, d1, s1, d2, s2)) continue;

        const u = current[d1][s1];
        const v = current[d2][s2];
        current[d1][s1] = v;
        current[d2][s2] = u;

        const nextE = computeSoftEnergy(days, current, N, rules, targets);
        const delta = nextE - currentE;

        if (delta <= 0 || rng() < Math.exp(-delta / temp)) {
          currentE = nextE;
          if (currentE < bestE) {
            bestE = currentE;
            best = current.map(function (p) { return [p[0], p[1]]; });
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
    while (improved && polishRounds < 6) {
      improved = false;
      polishRounds++;

      if (freeIdx.length >= 2) {
        for (let d = 0; d < D; d++) {
          const cands = freeEligibleByDay[d];
          for (let s = 0; s < 2; s++) {
            const oldDoc = best[d][s];
            if (rules[oldDoc].fixedQuota !== null) continue;
            for (let c = 0; c < cands.length; c++) {
              const newDoc = cands[c];
              if (newDoc === oldDoc || newDoc === best[d][1 - s]) continue;
              if (worksOnDay(best, D, d - 1, newDoc) || worksOnDay(best, D, d + 1, newDoc)) continue;

              best[d][s] = newDoc;
              const candE = computeSoftEnergy(days, best, N, rules, targets);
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

      for (let d1 = 0; d1 < D; d1++) {
        for (let d2 = d1 + 1; d2 < D; d2++) {
          for (let s1 = 0; s1 < 2; s1++) {
            for (let s2 = 0; s2 < 2; s2++) {
              if (!canSwapFeasibly(best, D, eligibleMatrix, d1, s1, d2, s2)) continue;
              const u = best[d1][s1];
              const v = best[d2][s2];
              best[d1][s1] = v;
              best[d2][s2] = u;

              const candE = computeSoftEnergy(days, best, N, rules, targets);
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
    }

    best.forEach(function (pair) {
      if (pair[0] > pair[1]) {
        const tmp = pair[0];
        pair[0] = pair[1];
        pair[1] = tmp;
      }
    });

    return { assignments: best, energy: bestE };
  }

  function generateSchedule(days, doctorCount, doctorRulesMap, seed) {
    const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const validation = validateFeasibility(days, doctorCount, doctorRulesMap);

    if (!validation.feasible) {
      return {
        success: false,
        errors: validation.errors,
        assignments: null,
        evaluation: null
      };
    }

    const rules = validation.rules;
    const eligibleMatrix = validation.eligibleMatrix;
    const targets = computeFairTargets(days, rules, eligibleMatrix, validation.maxCapByDoctor);
    const baseSeed = (Number(seed) || 1) * 7919 + days.length * 97 + doctorCount * 31;

    let bestSolution = null;
    const trials = 3;

    for (let trial = 0; trial < trials; trial++) {
      let feasible = null;
      for (let attempt = 0; attempt < 14 && !feasible; attempt++) {
        const rngInit = createPRNG(baseSeed + trial * 10007 + attempt * 503);
        feasible = findFeasibleAssignment(days, doctorCount, rules, eligibleMatrix, rngInit);
      }

      if (!feasible) continue;

      const rngOpt = createPRNG(baseSeed + trial * 20011 + 991);
      const opt = optimizeFeasibleSchedule(days, feasible, doctorCount, rules, eligibleMatrix, targets, rngOpt);

      if (!bestSolution || opt.energy < bestSolution.energy) {
        bestSolution = opt;
      }
    }

    if (!bestSolution) {
      return {
        success: false,
        errors: [
          'No se encontró una combinación válida con las restricciones actuales. Revise los días bloqueados por vacaciones, los cupos fijos y las exclusiones.'
        ],
        assignments: null,
        evaluation: null
      };
    }

    const evaluation = evaluateSchedule(days, bestSolution.assignments, doctorCount, doctorRulesMap);
    const elapsedMs = Math.round((typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0);

    return {
      success: true,
      errors: [],
      assignments: bestSolution.assignments,
      energy: bestSolution.energy,
      evaluation: evaluation,
      elapsedMs: elapsedMs
    };
  }

  global.GuardiasScheduler = {
    ALPHABET: ALPHABET,
    getDoctorLabels: getDoctorLabels,
    formatBlockedDaysSummary: formatBlockedDaysSummary,
    formatDoctorDisplay: formatDoctorDisplay,
    isDoctorEligibleOnDay: isDoctorEligibleOnDay,
    maxNonAdjacentDays: maxNonAdjacentDays,
    validateFeasibility: validateFeasibility,
    evaluateSchedule: evaluateSchedule,
    generateSchedule: generateSchedule
  };
})(window);
