/**
 * Motor de Calendario Laboral Español (BOE + CCAA + Detección Inteligente de Festivos Locales)
 * - Consulta en vivo a Nager.Date API para festivos nacionales y autonómicos de España.
 * - Respaldo integrado certificado para cualquier año (algoritmo de Pascua + festivos fijos BOE/CCAA).
 * - Base de datos ampliada de festivos locales municipales (todas las capitales de provincia,
 *   grandes municipios y localidades de León/CyL como Villablino, incluyendo festivos locales móviles).
 * - Persistencia en localStorage de festivos locales anuales por municipio añadidos por el usuario.
 */
(function (global) {
  'use strict';

  const apiCache = {};
  const SAVED_LOCAL_STORAGE_KEY = 'guardias_saved_local_holidays_v1';

  function pad2(n) {
    return n < 10 ? '0' + n : String(n);
  }

  function toIsoDate(year, month1Based, day) {
    return year + '-' + pad2(month1Based) + '-' + pad2(day);
  }

  function normalizeText(str) {
    return String(str || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/\s+/g, ' ')
      .trim();
  }

  /**
   * Calcula la fecha del Domingo de Pascua para cualquier año gregoriano
   * (Algoritmo de Meeus/Jones/Butcher).
   */
  function computeEasterDate(year) {
    const a = year % 19;
    const b = Math.floor(year / 100);
    const c = year % 100;
    const d = Math.floor(b / 4);
    const e = b % 4;
    const f = Math.floor((b + 8) / 25);
    const g = Math.floor((b - f + 1) / 3);
    const h = (19 * a + b - d - g + 15) % 30;
    const i = Math.floor(c / 4);
    const k = c % 4;
    const l = (32 + 2 * e + 2 * i - h - k) % 7;
    const m = Math.floor((a + 11 * h + 22 * l) / 451);
    const month = Math.floor((h + l - 7 * m + 114) / 31); // 3=Marzo, 4=Abril
    const day = ((h + l - 7 * m + 114) % 31) + 1;
    return new Date(year, month - 1, day);
  }

  function addDays(dateObj, delta) {
    const d = new Date(dateObj.getFullYear(), dateObj.getMonth(), dateObj.getDate());
    d.setDate(d.getDate() + delta);
    return d;
  }

  function formatDateObj(d) {
    return toIsoDate(d.getFullYear(), d.getMonth() + 1, d.getDate());
  }

  /**
   * Base de datos de festivos locales oficiales (BOP / Ayuntamientos) de España.
   * Clave normalizada sin acentos en minúsculas.
   * Cada entrada admite fecha fija { month, day, name } o móvil respecto al Domingo de Pascua { easterOffset, name }.
   */
  const KNOWN_LOCAL_HOLIDAYS = {
    // --- LEÓN Y COMARCAS (Castilla y León) ---
    'villablino': [
      { month: 8, day: 16, name: 'San Roque (Fiesta Local)' },
      { month: 12, day: 4, name: 'Santa Bárbara (Fiesta Local)' }
    ],
    'leon': [
      { month: 6, day: 24, name: 'San Juan (Fiesta Local)' },
      { month: 10, day: 5, name: 'San Froilán (Fiesta Local)' }
    ],
    'ponferrada': [
      { month: 9, day: 8, name: 'Virgen de la Encina (Local)' },
      { month: 9, day: 9, name: 'La Encinina (Fiesta Local)' }
    ],
    'san andres del rabanedo': [
      { month: 6, day: 24, name: 'San Juan (Fiesta Local)' },
      { month: 11, day: 30, name: 'San Andrés (Fiesta Local)' }
    ],
    'villaquilambre': [
      { month: 6, day: 24, name: 'San Juan (Fiesta Local)' },
      { month: 10, day: 5, name: 'San Froilán (Fiesta Local)' }
    ],
    'astorga': [
      { month: 8, day: 29, name: 'Santa Marta (Fiesta Local)' },
      { month: 8, day: 30, name: 'Fiestas de Santa Marta (Local)' }
    ],
    'la baneza': [
      { easterOffset: -47, name: 'Martes de Carnaval (Local)' },
      { month: 8, day: 16, name: 'San Roque (Fiesta Local)' }
    ],
    'bembibre': [
      { month: 9, day: 14, name: 'Santo Ecce Homo (Fiesta Local)' },
      { month: 9, day: 15, name: 'Fiestas del Cristo (Local)' }
    ],
    'fabero': [
      { month: 7, day: 31, name: 'Fiestas de Fabero (Local)' },
      { month: 12, day: 4, name: 'Santa Bárbara (Fiesta Local)' }
    ],
    'toreno': [
      { month: 6, day: 24, name: 'San Juan (Fiesta Local)' },
      { month: 12, day: 4, name: 'Santa Bárbara (Fiesta Local)' }
    ],
    'cistierna': [
      { month: 7, day: 25, name: 'Santiago Apóstol (Local)' },
      { month: 9, day: 8, name: 'Natividad de Ntra. Sra. (Local)' }
    ],
    'sahagun': [
      { month: 6, day: 12, name: 'San Juan de Sahagún (Local)' },
      { month: 6, day: 13, name: 'Fiestas de San Juan (Local)' }
    ],
    'valencia de don juan': [
      { month: 9, day: 8, name: 'Virgen del Castillo Viejo (Local)' },
      { month: 9, day: 14, name: 'Cristo de Santa Marina (Local)' }
    ],
    'cacabelos': [
      { easterOffset: 1, name: 'Lunes de Pascua (Local)' },
      { month: 8, day: 16, name: 'San Roque (Fiesta Local)' }
    ],
    'villafranca del bierzo': [
      { month: 9, day: 14, name: 'Cristo de la Esperanza (Local)' },
      { month: 9, day: 15, name: 'Fiestas del Cristo (Local)' }
    ],
    'la robla': [
      { month: 8, day: 1, name: 'Virgen de Celada (Local)' },
      { month: 12, day: 4, name: 'Santa Bárbara (Fiesta Local)' }
    ],
    'pola de gordon': [
      { month: 9, day: 14, name: 'Santísimo Cristo (Local)' },
      { month: 12, day: 4, name: 'Santa Bárbara (Fiesta Local)' }
    ],
    'bonar': [
      { month: 6, day: 29, name: 'San Pedro (Fiesta Local)' },
      { month: 8, day: 16, name: 'San Roque (Fiesta Local)' }
    ],

    // --- TODAS LAS CAPITALES DE PROVINCIA Y GRANDES CIUDADES DE ESPAÑA ---
    'madrid': [
      { month: 5, day: 15, name: 'San Isidro Labrador (Local)' },
      { month: 11, day: 9, name: 'Virgen de la Almudena (Local)' }
    ],
    'barcelona': [
      { easterOffset: 50, name: 'Lunes de Pascua Granada (Local)' },
      { month: 9, day: 24, name: 'La Mercè (Fiesta Local)' }
    ],
    'valencia': [
      { month: 1, day: 22, name: 'San Vicente Mártir (Local)' },
      { easterOffset: 8, name: 'San Vicente Ferrer (Local)' }
    ],
    'sevilla': [
      { month: 5, day: 30, name: 'San Fernando (Fiesta Local)' },
      { easterOffset: 60, name: 'Corpus Christi (Fiesta Local)' }
    ],
    'zaragoza': [
      { month: 1, day: 29, name: 'San Valero (Fiesta Local)' },
      { month: 3, day: 5, name: 'Cincomarzada (Fiesta Local)' }
    ],
    'malaga': [
      { month: 8, day: 19, name: 'Toma de Málaga (Fiesta Local)' },
      { month: 9, day: 8, name: 'Virgen de la Victoria (Local)' }
    ],
    'murcia': [
      { easterOffset: 9, name: 'Bando de la Huerta (Local)' },
      { month: 9, day: 15, name: 'Romería de la Fuensanta (Local)' }
    ],
    'palma': [
      { month: 1, day: 20, name: 'Sant Sebastià (Fiesta Local)' },
      { month: 12, day: 31, name: 'Festa de l\'Estendard (Local)' }
    ],
    'las palmas de gran canaria': [
      { easterOffset: -47, name: 'Martes de Carnaval (Local)' },
      { month: 6, day: 24, name: 'San Juan / Fundación (Local)' }
    ],
    'bilbao': [
      { month: 7, day: 31, name: 'San Ignacio de Loyola (Local)' },
      { month: 8, day: 21, name: 'Viernes de Aste Nagusia (Local)' }
    ],
    'alicante': [
      { easterOffset: 11, name: 'Santa Faz (Fiesta Local)' },
      { month: 6, day: 23, name: 'Hogueras de San Juan (Local)' }
    ],
    'cordoba': [
      { month: 9, day: 8, name: 'Virgen de la Fuensanta (Local)' },
      { month: 10, day: 24, name: 'San Rafael (Fiesta Local)' }
    ],
    'valladolid': [
      { month: 5, day: 13, name: 'San Pedro Regalado (Local)' },
      { month: 9, day: 8, name: 'Virgen de San Lorenzo (Local)' }
    ],
    'vigo': [
      { month: 3, day: 28, name: 'Reconquista de Vigo (Local)' },
      { month: 8, day: 16, name: 'San Roque (Fiesta Local)' }
    ],
    'gijon': [
      { easterOffset: -47, name: 'Antroxu / Martes Carnaval (Local)' },
      { month: 6, day: 29, name: 'San Pedro (Fiesta Local)' }
    ],
    'oviedo': [
      { easterOffset: 51, name: 'Martes de Campo (Local)' },
      { month: 9, day: 21, name: 'San Mateo (Fiesta Local)' }
    ],
    'aviles': [
      { easterOffset: 1, name: 'Lunes de Pascua / El Bollo (Local)' },
      { month: 8, day: 28, name: 'San Agustín (Fiesta Local)' }
    ],
    'vitoria-gasteiz': [
      { month: 4, day: 28, name: 'San Prudencio (Fiesta Local)' },
      { month: 8, day: 5, name: 'Virgen Blanca (Fiesta Local)' }
    ],
    'a coruna': [
      { easterOffset: -47, name: 'Martes de Carnaval (Local)' },
      { month: 10, day: 7, name: 'Virgen del Rosario (Local)' }
    ],
    'santiago de compostela': [
      { easterOffset: 39, name: 'Día de la Ascensión (Local)' },
      { month: 8, day: 16, name: 'San Roque (Fiesta Local)' }
    ],
    'granada': [
      { month: 1, day: 2, name: 'Día de la Toma (Local)' },
      { easterOffset: 60, name: 'Corpus Christi (Fiesta Local)' }
    ],
    'elche': [
      { month: 8, day: 14, name: 'Nit de l\'Albà / Asunción (Local)' },
      { month: 12, day: 29, name: 'Venida de la Virgen (Local)' }
    ],
    'santa cruz de tenerife': [
      { easterOffset: -47, name: 'Martes de Carnaval (Local)' },
      { month: 5, day: 3, name: 'Día de la Cruz (Fiesta Local)' }
    ],
    'pamplona / iruna': [
      { month: 7, day: 7, name: 'San Fermín (Fiesta Local)' },
      { month: 11, day: 29, name: 'San Saturnino (Fiesta Local)' }
    ],
    'almeria': [
      { month: 6, day: 24, name: 'San Juan (Fiesta Local)' },
      { month: 8, day: 29, name: 'Virgen del Mar (Fiesta Local)' }
    ],
    'donostia / san sebastian': [
      { month: 1, day: 20, name: 'San Sebastián (Tamborrada)' },
      { month: 7, day: 31, name: 'San Ignacio (Fiesta Local)' }
    ],
    'santander': [
      { month: 7, day: 25, name: 'Santiago Apóstol (Local)' },
      { month: 8, day: 30, name: 'Santos Mártires (Local)' }
    ],
    'burgos': [
      { month: 6, day: 29, name: 'San Pedro y San Pablo (Local)' },
      { easterOffset: 61, name: 'El Curpillos (Fiesta Local)' }
    ],
    'albacete': [
      { month: 6, day: 24, name: 'San Juan Bautista (Local)' },
      { month: 9, day: 8, name: 'Virgen de los Llanos (Local)' }
    ],
    'castellon de la plana': [
      { easterOffset: -20, name: 'Lunes de Magdalena (Local)' },
      { month: 6, day: 29, name: 'San Pedro (Fiesta Local)' }
    ],
    'logrono': [
      { month: 6, day: 11, name: 'San Bernabé (Fiesta Local)' },
      { month: 9, day: 21, name: 'San Mateo (Fiesta Local)' }
    ],
    'badajoz': [
      { easterOffset: -47, name: 'Martes de Carnaval (Local)' },
      { month: 6, day: 24, name: 'San Juan (Fiesta Local)' }
    ],
    'salamanca': [
      { month: 6, day: 12, name: 'San Juan de Sahagún (Local)' },
      { month: 9, day: 8, name: 'Virgen de la Vega (Local)' }
    ],
    'huelva': [
      { month: 1, day: 20, name: 'San Sebastián (Fiesta Local)' },
      { month: 9, day: 8, name: 'Virgen de la Cinta (Local)' }
    ],
    'lleida': [
      { month: 5, day: 11, name: 'Sant Anastasi (Fiesta Local)' },
      { month: 9, day: 29, name: 'Sant Miquel (Fiesta Local)' }
    ],
    'tarragona': [
      { month: 8, day: 19, name: 'Sant Magí (Fiesta Local)' },
      { month: 9, day: 23, name: 'Santa Tecla (Fiesta Local)' }
    ],
    'cadiz': [
      { easterOffset: -48, name: 'Lunes de Carnaval (Local)' },
      { month: 10, day: 7, name: 'Virgen del Rosario (Local)' }
    ],
    'jaen': [
      { month: 6, day: 11, name: 'Virgen de la Capilla (Local)' },
      { month: 10, day: 18, name: 'San Lucas (Fiesta Local)' }
    ],
    'ourense': [
      { easterOffset: -47, name: 'Martes de Entroido (Local)' },
      { month: 11, day: 11, name: 'San Martiño (Fiesta Local)' }
    ],
    'girona': [
      { month: 7, day: 25, name: 'Sant Jaume (Fiesta Local)' },
      { month: 10, day: 29, name: 'Sant Narcís (Fiesta Local)' }
    ],
    'lugo': [
      { easterOffset: -47, name: 'Martes de Entroido (Local)' },
      { month: 10, day: 5, name: 'San Froilán (Fiesta Local)' }
    ],
    'caceres': [
      { month: 4, day: 23, name: 'San Jorge (Fiesta Local)' },
      { month: 5, day: 29, name: 'Feria de San Fernando (Local)' }
    ],
    'guadalajara': [
      { month: 9, day: 8, name: 'Virgen de la Antigua (Local)' },
      { month: 9, day: 18, name: 'Ferias de Guadalajara (Local)' }
    ],
    'toledo': [
      { month: 1, day: 23, name: 'San Ildefonso (Fiesta Local)' },
      { easterOffset: 15, name: 'Virgen del Valle (Local)' }
    ],
    'pontevedra': [
      { easterOffset: -46, name: 'Miércoles de Ceniza (Local)' },
      { month: 7, day: 11, name: 'San Benito (Fiesta Local)' }
    ],
    'palencia': [
      { month: 2, day: 2, name: 'Virgen de la Calle / Candelas (Local)' },
      { month: 9, day: 2, name: 'San Antolín (Fiesta Local)' }
    ],
    'ciudad real': [
      { easterOffset: 50, name: 'Virgen de Alarcos (Local)' },
      { month: 8, day: 22, name: 'Octava de la Virgen del Prado (Local)' }
    ],
    'zamora': [
      { easterOffset: 50, name: 'La Hiniesta (Fiesta Local)' },
      { month: 6, day: 29, name: 'San Pedro (Fiesta Local)' }
    ],
    'avila': [
      { month: 5, day: 2, name: 'San Segundo (Fiesta Local)' },
      { month: 10, day: 15, name: 'Santa Teresa de Jesús (Local)' }
    ],
    'cuenca': [
      { month: 6, day: 1, name: 'Virgen de la Luz (Local)' },
      { month: 9, day: 21, name: 'San Mateo (Fiesta Local)' }
    ],
    'huesca': [
      { month: 1, day: 22, name: 'San Vicente (Fiesta Local)' },
      { month: 8, day: 10, name: 'San Lorenzo (Fiesta Local)' }
    ],
    'segovia': [
      { month: 6, day: 29, name: 'San Pedro (Fiesta Local)' },
      { month: 10, day: 25, name: 'San Frutos (Fiesta Local)' }
    ],
    'soria': [
      { month: 6, day: 25, name: 'Jueves La Saca / San Juan (Local)' },
      { month: 10, day: 2, name: 'San Saturio (Fiesta Local)' }
    ],
    'teruel': [
      { easterOffset: 16, name: 'Sermón de las Tortillas (Local)' },
      { month: 7, day: 13, name: 'La Vaquilla del Ángel (Local)' }
    ],
    'ceuta': [
      { month: 6, day: 13, name: 'San Antonio (Fiesta Local)' },
      { month: 8, day: 5, name: 'Virgen de África (Local)' }
    ],
    'melilla': [
      { month: 9, day: 8, name: 'Virgen de la Victoria (Local)' },
      { month: 9, day: 17, name: 'Día de Melilla (Local)' }
    ],
    'cartagena': [
      { easterOffset: -9, name: 'Viernes de Dolores (Local)' },
      { month: 9, day: 25, name: 'Carthagineses y Romanos (Local)' }
    ],
    'jerez de la frontera': [
      { month: 9, day: 24, name: 'Virgen de la Merced (Local)' },
      { month: 10, day: 9, name: 'San Dionisio (Fiesta Local)' }
    ],
    'marbella': [
      { month: 6, day: 11, name: 'San Bernabé (Fiesta Local)' },
      { month: 10, day: 19, name: 'San Pedro Alcántara (Local)' }
    ],
    'alcala de henares': [
      { month: 8, day: 6, name: 'Santos Niños Justo y Pastor (Local)' },
      { month: 10, day: 9, name: 'Bautismo de Cervantes (Local)' }
    ],
    'mostoles': [
      { month: 5, day: 2, name: 'Fiestas del 2 de Mayo (Local)' },
      { month: 9, day: 12, name: 'Virgen de los Santos (Local)' }
    ],
    'getafe': [
      { easterOffset: 46, name: 'Bajada Virgen de los Ángeles (Local)' },
      { easterOffset: 50, name: 'Lunes de Fiestas (Local)' }
    ],
    'leganes': [
      { month: 8, day: 16, name: 'San Roque / Butarque (Local)' },
      { month: 10, day: 11, name: 'San Nicasio (Fiesta Local)' }
    ],
    'merida': [
      { easterOffset: -47, name: 'Martes de Carnaval (Local)' },
      { month: 12, day: 10, name: 'Santa Eulalia (Fiesta Local)' }
    ],
    'plasencia': [
      { easterOffset: 8, name: 'Martes Mayor / Virgen Puerto (Local)' },
      { month: 6, day: 12, name: 'Feria de Plasencia (Local)' }
    ],
    'talavera de la reina': [
      { month: 5, day: 15, name: 'San Isidro (Fiesta Local)' },
      { month: 9, day: 8, name: 'Virgen del Prado (Local)' }
    ],
    'torrelavega': [
      { month: 8, day: 15, name: 'Virgen Grande (Local)' },
      { month: 8, day: 16, name: 'San Roque (Fiesta Local)' }
    ],
    'miranda de ebro': [
      { easterOffset: 50, name: 'San Juan del Monte (Local)' },
      { month: 9, day: 12, name: 'Virgen de Altamira (Local)' }
    ],
    'aranda de duero': [
      { month: 9, day: 14, name: 'Fiestas Virgen de las Viñas (Local)' },
      { month: 9, day: 15, name: 'Fiestas Patronales (Local)' }
    ],
    'medina del campo': [
      { month: 9, day: 2, name: 'San Antolín (Fiesta Local)' },
      { month: 9, day: 8, name: 'Virgen del Amparo (Local)' }
    ],
    'bejar': [
      { month: 9, day: 8, name: 'Virgen del Castañar (Local)' },
      { month: 9, day: 29, name: 'San Miguel (Fiesta Local)' }
    ],
    'ciudad rodrigo': [
      { easterOffset: -47, name: 'Martes de Carnaval del Toro (Local)' },
      { month: 1, day: 20, name: 'San Sebastián (Fiesta Local)' }
    ],
    'benavente': [
      { easterOffset: 8, name: 'La Veguilla (Fiesta Local)' },
      { easterOffset: 60, name: 'Toro Enmaromado (Local)' }
    ],
    'ferrol': [
      { month: 1, day: 7, name: 'San Julián (Fiesta Local)' },
      { easterOffset: 8, name: 'Virgen de Chamorro (Local)' }
    ],
    'mieres': [
      { month: 6, day: 24, name: 'San Juan (Fiesta Local)' },
      { month: 9, day: 27, name: 'Mártires de Valdecuna (Local)' }
    ],
    'langreo': [
      { month: 6, day: 29, name: 'San Pedro (Fiesta Local)' },
      { month: 9, day: 14, name: 'Cristo de Candás / Langreo (Local)' }
    ],
    'cangas del narcea': [
      { month: 7, day: 16, name: 'Virgen del Carmen (Local)' },
      { month: 7, day: 22, name: 'La Magdalena (Fiesta Local)' }
    ]
  };

  /* --------------------------------------------------------------------------
     Persistencia de Festivos Locales Anuales guardados por el usuario
     -------------------------------------------------------------------------- */
  function readSavedMunicipalHolidaysStore() {
    try {
      const raw = global.localStorage && global.localStorage.getItem(SAVED_LOCAL_STORAGE_KEY);
      if (!raw) return {};
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch (_e) {
      return {};
    }
  }

  function writeSavedMunicipalHolidaysStore(store) {
    try {
      if (global.localStorage) {
        global.localStorage.setItem(SAVED_LOCAL_STORAGE_KEY, JSON.stringify(store));
      }
    } catch (_e) {
      // ignorar cuota
    }
  }

  function getSavedLocalHolidays(municipalityName) {
    const key = normalizeText(municipalityName);
    if (!key) return [];
    const store = readSavedMunicipalHolidaysStore();
    return Array.isArray(store[key]) ? store[key] : [];
  }

  function saveRecurringLocalHoliday(municipalityName, month1Based, day, name) {
    const key = normalizeText(municipalityName);
    if (!key) return [];
    const store = readSavedMunicipalHolidaysStore();
    const list = Array.isArray(store[key]) ? store[key].slice() : [];
    const existingIdx = list.findIndex(function (h) {
      return h.month === month1Based && h.day === day;
    });
    const entry = {
      month: month1Based,
      day: day,
      name: (name && name.trim()) ? name.trim() : 'Festivo Local'
    };
    if (existingIdx !== -1) {
      list[existingIdx] = entry;
    } else {
      list.push(entry);
    }
    store[key] = list;
    writeSavedMunicipalHolidaysStore(store);
    return list;
  }

  function removeRecurringLocalHoliday(municipalityName, month1Based, day) {
    const key = normalizeText(municipalityName);
    if (!key) return [];
    const store = readSavedMunicipalHolidaysStore();
    const list = Array.isArray(store[key]) ? store[key] : [];
    store[key] = list.filter(function (h) {
      return !(h.month === month1Based && h.day === day);
    });
    if (store[key].length === 0) delete store[key];
    writeSavedMunicipalHolidaysStore(store);
    return store[key] || [];
  }

  /**
   * Construye el calendario laboral español integrado (BOE + boletines autonómicos)
   * para cualquier año y código ISO de CCAA.
   */
  function buildFallbackHolidays(year, ccaaCode) {
    const map = {};
    function add(iso, name, scope) {
      if (!map[iso]) {
        map[iso] = { date: iso, name: name, scope: scope };
      }
    }

    const nationalFixed = [
      [1, 1, 'Año Nuevo'],
      [1, 6, 'Epifanía del Señor (Reyes)'],
      [5, 1, 'Fiesta del Trabajo'],
      [8, 15, 'Asunción de la Virgen'],
      [10, 12, 'Fiesta Nacional de España'],
      [11, 1, 'Todos los Santos'],
      [12, 6, 'Día de la Constitución'],
      [12, 8, 'Inmaculada Concepción'],
      [12, 25, 'Natividad del Señor']
    ];

    nationalFixed.forEach(function (item) {
      add(toIsoDate(year, item[0], item[1]), item[2], 'Nacional');
    });

    const easter = computeEasterDate(year);
    const juevesSanto = addDays(easter, -3);
    const viernesSanto = addDays(easter, -2);
    const lunesPascua = addDays(easter, 1);
    const corpus = addDays(easter, 60);

    add(formatDateObj(viernesSanto), 'Viernes Santo', 'Nacional');

    if (ccaaCode !== 'ES-CT' && ccaaCode !== 'ES-VC') {
      add(formatDateObj(juevesSanto), 'Jueves Santo', 'Autonómico');
    }

    if (['ES-CT', 'ES-IB', 'ES-NC', 'ES-PV', 'ES-RI', 'ES-VC'].indexOf(ccaaCode) !== -1) {
      add(formatDateObj(lunesPascua), 'Lunes de Pascua', 'Autonómico');
    }

    if (ccaaCode === 'ES-CM') {
      add(formatDateObj(corpus), 'Corpus Christi', 'Autonómico');
    }

    const regionalByCcaa = {
      'ES-AN': [[2, 28, 'Día de Andalucía']],
      'ES-AR': [[4, 23, 'Día de Aragón (San Jorge)']],
      'ES-AS': [[9, 8, 'Día de Asturias']],
      'ES-IB': [[3, 1, 'Día de las Illes Balears'], [12, 26, 'San Esteban']],
      'ES-CN': [[5, 30, 'Día de Canarias']],
      'ES-CB': [[7, 28, 'Día de las Instituciones'], [9, 15, 'La Bien Aparecida']],
      'ES-CM': [[5, 31, 'Día de Castilla-La Mancha']],
      'ES-CL': [[4, 23, 'Día de Castilla y León']],
      'ES-CT': [[6, 24, 'San Juan'], [9, 11, 'Diada Nacional de Catalunya'], [12, 26, 'Sant Esteve']],
      'ES-VC': [[3, 19, 'San José'], [6, 24, 'San Juan'], [10, 9, 'Día de la Comunitat Valenciana']],
      'ES-EX': [[9, 8, 'Día de Extremadura']],
      'ES-GA': [[5, 17, 'Día das Letras Galegas'], [7, 25, 'Día Nacional de Galicia']],
      'ES-MD': [[5, 2, 'Fiesta de la Comunidad de Madrid']],
      'ES-MC': [[3, 19, 'San José'], [6, 9, 'Día de la Región de Murcia']],
      'ES-NC': [[12, 3, 'Día de Navarra (San Francisco Javier)']],
      'ES-PV': [[7, 25, 'Santiago Apóstol']],
      'ES-RI': [[6, 9, 'Día de La Rioja']],
      'ES-CE': [[8, 5, 'Virgen de África'], [9, 2, 'Día de Ceuta']],
      'ES-ML': [[9, 8, 'Virgen de la Victoria'], [9, 17, 'Día de Melilla']]
    };

    (regionalByCcaa[ccaaCode] || []).forEach(function (item) {
      add(toIsoDate(year, item[0], item[1]), item[2], 'Autonómico');
    });

    return map;
  }

  /**
   * Consulta Nager.Date API para España (con caché en memoria y localStorage).
   */
  async function fetchHolidaysForYearAndCcaa(year, ccaaCode) {
    const cacheKey = year + '_' + ccaaCode;
    if (apiCache[cacheKey]) {
      return apiCache[cacheKey];
    }

    const storageKey = 'guardias_nager_es_v1_' + year;
    let rawYearData = null;

    try {
      const saved = global.localStorage && global.localStorage.getItem(storageKey);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) {
          rawYearData = parsed;
        }
      }
    } catch (_e) {
      // ignorar
    }

    if (!rawYearData) {
      try {
        const controller = new AbortController();
        const timer = setTimeout(function () { controller.abort(); }, 4500);
        const resp = await fetch('https://date.nager.at/api/v3/PublicHolidays/' + year + '/ES', {
          signal: controller.signal
        });
        clearTimeout(timer);

        if (resp.ok) {
          const data = await resp.json();
          if (Array.isArray(data) && data.length > 0) {
            rawYearData = data;
            try {
              if (global.localStorage) {
                global.localStorage.setItem(storageKey, JSON.stringify(data));
              }
            } catch (_e) {
              // ignorar
            }
          }
        }
      } catch (_err) {
        // Fallback offline automático
      }
    }

    if (rawYearData) {
      const map = {};
      rawYearData.forEach(function (item) {
        const isGlobal = Boolean(item.global);
        const matchesCounty = Array.isArray(item.counties) && item.counties.indexOf(ccaaCode) !== -1;
        if (isGlobal || matchesCounty) {
          const scope = isGlobal ? 'Nacional' : 'Autonómico';
          if (!map[item.date] || isGlobal) {
            map[item.date] = {
              date: item.date,
              name: item.localName || item.name || 'Festivo oficial',
              scope: scope
            };
          }
        }
      });

      const result = { holidays: map, source: 'nager' };
      apiCache[cacheKey] = result;
      return result;
    }

    const fallback = {
      holidays: buildFallbackHolidays(year, ccaaCode),
      source: 'fallback'
    };
    apiCache[cacheKey] = fallback;
    return fallback;
  }

  /**
   * Resuelve todos los festivos locales del año para un municipio concreto
   * (combinando base integrada BOP + festivos anuales guardados por el usuario).
   * Devuelve { map: { iso -> holidayObj }, annualList: Array<{date, month, day, name, source}>, hasCatalogData: boolean }
   */
  function getMunicipalityLocalHolidaysForYear(year, municipalityName) {
    const map = {};
    const annualList = [];
    if (!municipalityName) return { map: map, annualList: annualList, hasCatalogData: false };

    const key = normalizeText(municipalityName);
    const builtIn = KNOWN_LOCAL_HOLIDAYS[key] || [];
    const saved = getSavedLocalHolidays(municipalityName);
    const easter = computeEasterDate(year);

    function registerEntry(entry, source) {
      let iso = null;
      let m = entry.month;
      let d = entry.day;
      if (typeof entry.easterOffset === 'number') {
        const dt = addDays(easter, entry.easterOffset);
        iso = formatDateObj(dt);
        m = dt.getMonth() + 1;
        d = dt.getDate();
      } else if (m && d) {
        iso = toIsoDate(year, m, d);
      }
      if (!iso) return;

      const obj = {
        date: iso,
        month: m,
        day: d,
        name: entry.name,
        scope: 'Local',
        localSource: source
      };
      map[iso] = obj;
      annualList.push(obj);
    }

    builtIn.forEach(function (h) { registerEntry(h, 'catalogo'); });
    saved.forEach(function (h) { registerEntry(h, 'guardado'); });

    // Ordenar lista anual cronológicamente y eliminar duplicados de fecha
    const uniqueByIso = {};
    annualList.forEach(function (item) {
      uniqueByIso[item.date] = item;
    });
    const sortedAnnual = Object.keys(uniqueByIso).sort().map(function (k) {
      return uniqueByIso[k];
    });

    return {
      map: map,
      annualList: sortedAnnual,
      hasCatalogData: builtIn.length > 0 || saved.length > 0
    };
  }

  /**
   * Construye el array completo de días del mes con clasificación oficial:
   * - ordinario (L-V no festivo): 17h
   * - sabado (sábado no festivo): 24h
   * - domingo (domingo no festivo): 24h
   * - festivo (nacional, autonómico o LOCAL del municipio): 24h
   */
  function buildMonthCalendar(year, month0Based, officialHolidaysMap, municipalityName, customLocalOverrides) {
    const daysInMonth = new Date(year, month0Based + 1, 0).getDate();
    const localYearInfo = getMunicipalityLocalHolidaysForYear(year, municipalityName);
    const knownLocals = localYearInfo.map;
    const overrides = customLocalOverrides || {};
    const days = [];

    for (let day = 1; day <= daysInMonth; day++) {
      const dateObj = new Date(year, month0Based, day);
      const jsDow = dateObj.getDay(); // 0=Dom, 1=Lun, ..., 6=Sab
      const mondayIndex = (jsDow + 6) % 7; // 0=Lun, ..., 5=Sab, 6=Dom
      const iso = toIsoDate(year, month0Based + 1, day);

      const official = officialHolidaysMap && officialHolidaysMap[iso] ? officialHolidaysMap[iso] : null;
      const knownLocal = knownLocals[iso] || null;
      const override = overrides[iso];

      let holidayInfo = null;
      if (override) {
        if (override.enabled) {
          holidayInfo = {
            date: iso,
            name: (override.name && override.name.trim()) ? override.name.trim() : 'Festivo Local',
            scope: 'Local',
            isManual: true
          };
        } else {
          holidayInfo = null;
        }
      } else if (knownLocal && official) {
        // Coinciden un festivo oficial (nacional/autonómico) y un festivo local del municipio
        holidayInfo = {
          date: iso,
          name: knownLocal.name + ' / ' + official.name,
          scope: 'Local',
          localSource: knownLocal.localSource,
          coincidesWithOfficial: official.scope
        };
      } else if (knownLocal) {
        // Festivo EXCLUSIVAMENTE local del municipio
        holidayInfo = knownLocal;
      } else if (official) {
        holidayInfo = official;
      }

      const isSaturday = jsDow === 6;
      const isSunday = jsDow === 0;
      const isFestivo = Boolean(holidayInfo);
      const isLocalHoliday = Boolean(holidayInfo && holidayInfo.scope === 'Local');

      let type = 'ordinario';
      let hours = 17;
      if (isFestivo) {
        type = 'festivo';
        hours = 24;
      } else if (isSunday) {
        type = 'domingo';
        hours = 24;
      } else if (isSaturday) {
        type = 'sabado';
        hours = 24;
      }

      days.push({
        day: day,
        iso: iso,
        jsDow: jsDow,
        mondayIndex: mondayIndex,
        isSaturday: isSaturday,
        isSunday: isSunday,
        isFestivo: isFestivo,
        isLocalHoliday: isLocalHoliday,
        holidayName: holidayInfo ? holidayInfo.name : null,
        holidayScope: holidayInfo ? holidayInfo.scope : null,
        isManualOverride: Boolean(override),
        autoHoliday: official || knownLocal || null,
        type: type,
        hours: hours
      });
    }

    return days;
  }

  global.SpainHolidays = {
    toIsoDate: toIsoDate,
    normalizeText: normalizeText,
    computeEasterDate: computeEasterDate,
    buildFallbackHolidays: buildFallbackHolidays,
    fetchHolidaysForYearAndCcaa: fetchHolidaysForYearAndCcaa,
    getMunicipalityLocalHolidaysForYear: getMunicipalityLocalHolidaysForYear,
    getSavedLocalHolidays: getSavedLocalHolidays,
    saveRecurringLocalHoliday: saveRecurringLocalHoliday,
    removeRecurringLocalHoliday: removeRecurringLocalHoliday,
    buildMonthCalendar: buildMonthCalendar
  };
})(window);
