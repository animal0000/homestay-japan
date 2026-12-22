/**
 * 2026 자매학교 교류 포털 데이터 API (보안 패치본 - exchange-portal-gas)
 *
 * 배포 전 Script Properties에 SPREADSHEET_ID를 등록하십시오:
 *   프로젝트 설정 > 스크립트 속성 > SPREADSHEET_ID = <비공개 스프레드시트 ID>
 */
const PRIVACY_SWITCH = new Date('2026-08-04T00:00:00+09:00');
const SEOUL_TZ = 'Asia/Seoul';
const CACHE_KEY = 'exchange_portal_payload_v4';
const CACHE_TTL_SECONDS = 60;

function getSpreadsheetId_() {
  const id = PropertiesService.getScriptProperties().getProperty('SPREADSHEET_ID');
  if (!id) {
    throw new Error('Script Properties에 SPREADSHEET_ID가 설정되지 않았습니다.');
  }
  return id;
}

function doGet(e) {
  const callback = (e && e.parameter && e.parameter.callback) || '';
  const payload = getCachedPayload_();
  const body = JSON.stringify(payload);

  // 단순 식별자(최대 64자)만 JSONP 콜백으로 허용합니다.
  if (/^[A-Za-z_$][0-9A-Za-z_$]{0,63}$/.test(callback)) {
    return ContentService.createTextOutput(callback + '(' + body + ');')
      .setMimeType(ContentService.MimeType.JAVASCRIPT);
  }
  return ContentService.createTextOutput(body)
    .setMimeType(ContentService.MimeType.JSON);
}

function getCachedPayload_() {
  const cache = CacheService.getScriptCache();
  const cached = cache.get(CACHE_KEY);
  if (cached) {
    try {
      return JSON.parse(cached);
    } catch (_) {}
  }
  const fresh = buildPayload_(new Date());
  try {
    const serialized = JSON.stringify(fresh);
    if (serialized.length < 95000) {
      cache.put(CACHE_KEY, serialized, CACHE_TTL_SECONDS);
    }
  } catch (_) {}
  return fresh;
}

function buildPayload_(now) {
  const isMasked = now >= PRIVACY_SWITCH;
  const ss = SpreadsheetApp.openById(getSpreadsheetId_());
  return {
    policy: { isMasked: isMasked, switchAt: PRIVACY_SWITCH.toISOString() },
    updatedAt: Utilities.formatDate(now, SEOUL_TZ, "yyyy-MM-dd'T'HH:mm:ssXXX"),
    schedule: schedule_(ss.getSheetByName('자매학교 교류관련 행사 일정표'), isMasked),
    // 행사가 끝나 학생과 가정 정보는 시트에서 읽지 않는다(2026-12-22). 옛 화면이 멈추지 않게 빈 목록만 보낸다.
    homestay: [],
    hotel: [],
    notes: notes_(ss.getSheetByName('교류간 참고사항'), isMasked),
    ceremonies: ceremonies_(ss.getSheetByName('환영식 및 환영만찬, 환송만찬 식순'), isMasked)
  };
}

function values_(sheet) {
  if (!sheet) throw new Error('필수 시트 탭을 찾을 수 없습니다.');
  return sheet.getDataRange().getDisplayValues();
}

function schedule_(sheet, masked) {
  const rows = values_(sheet).slice(2);
  let currentDate = '';
  return rows.filter(r => r.some(Boolean)).map(r => {
    if (r[0]) currentDate = r[0];
    return {
      date: scrub_(currentDate, masked),
      time: scrub_(r[1] || '', masked),
      activity: scrub_(r[2] || '', masked),
      note: scrub_(r[3] || '', masked),
      dress: scrub_(r[4] || '', masked)
    };
  });
}

// 행사가 끝나 담당자 이름과 번호는 보내지 않고, 다음 행사에 쓸 빈칸 양식으로 바꾼다(2026-12-22).
const CONTACT_FORM = '[인솔 교사 전화번호] ([인솔 교사 이름] 선생님) / 학생용 카카오톡 통해 주로 소통 바람.';

function contactForm_(text) {
  return /01[0-9][\s.\-]*[0-9]{3,4}[\s.\-]*[0-9]{4}/.test(String(text)) ? CONTACT_FORM : text;
}

function notes_(sheet, masked) {
  return values_(sheet).flat().filter(Boolean).map(text => ({
    text: scrub_(contactForm_(text), masked)
  }));
}

/**
 * 익명 공개 응답에 남을 수 있는 국내/국제 연락처, 전각 숫자, 이메일, 메신저 핸들을 마스킹합니다.
 */
function scrub_(value, masked) {
  if (!masked || !value) return value || '';
  const normalizedDigits = String(value).replace(/[０-９]/g, ch => String.fromCharCode(ch.charCodeAt(0) - 0xFEE0));
  return normalizedDigits
    .replace(/(?:\+|00)\s?\d{1,3}[\s.\-\u2010-\u2015\u2212\uFF0D]*(?:\d[\s.\-\u2010-\u2015\u2212\uFF0D]*){7,13}\d/g, '+**-****-****')
    .replace(/01[0-9][\s.\-\u2010-\u2015\u2212\uFF0D]*[0-9]{3,4}[\s.\-\u2010-\u2015\u2212\uFF0D]*[0-9]{4}/g, '010-****-****')
    .replace(/0(?:[0-9]{1,2}[\s.\-)\u2010-\u2015\u2212\uFF0D]*[0-9]{3,4}[\s.\-\u2010-\u2015\u2212\uFF0D]*[0-9]{4}|[789]0\d{8})/g, '0##-****-****')
    .replace(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+[.][a-zA-Z]{2,}/g, '***@***')
    .replace(/[a-zA-Z0-9._%+-]+ *(?:@|＠) *[a-zA-Z0-9.-]+/g, '***@***');
}

function parseCeremonyBlock_(rows, startRow, colIndex, masked) {
  if (startRow === -1) return null;
  const titleCell = String(rows[startRow][colIndex] || '');

  let title = '';
  let meta = '';
  const match = titleCell.match(/^([^\(]+)(?:\((.*)\))?/);
  if (match) {
    title = match[1].trim();
    meta = match[2] ? match[2].trim() : '';
  }

  let time = '';
  let dress = '';
  if (meta) {
    const parts = meta.split(',').map(p => p.trim());
    const dressParts = parts.filter(p => p.includes('착용') || p.endsWith('복') || p.includes('복장'));
    const timeParts = parts.filter(p => !dressParts.includes(p));
    dress = dressParts.join(', ');
    time = timeParts.join(', ');
  }

  const items = [];
  for (let i = startRow + 1; i < rows.length; i++) {
    const col1 = String(rows[i][colIndex] || '');
    if (!col1 || col1.trim() === '') break;

    let rowData = rows[i].slice(colIndex, colIndex + 4).filter(Boolean).join(' ').trim();
    rowData = scrub_(rowData, masked);
    items.push(rowData);
  }

  return {
    title: scrub_(title, masked),
    time: scrub_(time, masked),
    dress: scrub_(dress, masked),
    items: items
  };
}

function ceremonies_(sheet, masked) {
  if (!sheet) return [];
  const rows = sheet.getDataRange().getDisplayValues();

  let welcomeStart = -1;
  let welcomeDinnerStart = -1;
  let farewellStart = -1;

  for (let i = 0; i < rows.length; i++) {
    const colA = String(rows[i][0] || '').replace(/\s/g, '');
    const colF = String(rows[i][5] || '').replace(/\s/g, '');

    if (welcomeStart === -1 && colA.startsWith('환영식(')) welcomeStart = i;
    if (welcomeDinnerStart === -1 && colF.startsWith('환영만찬(')) welcomeDinnerStart = i;
    if (farewellStart === -1 && colA.startsWith('환송만찬(')) farewellStart = i;
  }

  const result = [];
  const b1 = parseCeremonyBlock_(rows, welcomeStart, 0, masked);
  if (b1) result.push(b1);
  const b2 = parseCeremonyBlock_(rows, welcomeDinnerStart, 5, masked);
  if (b2) result.push(b2);
  const b3 = parseCeremonyBlock_(rows, farewellStart, 0, masked);
  if (b3) result.push(b3);

  return result;
}
