// TRACES27 / Code.gs — paste this entire file in the response spreadsheet's Apps Script project.
// Run runTracesSetup once in the editor as the spreadsheet owner. Do NOT run the trigger by hand.
const EVENT_NAME = 'TRACES27';
const SHEET_NAME = 'Form responses 1';
const SPREADSHEET_ID = ''; // Leave blank for this spreadsheet-bound script.
const MAX_ID = 99999;
const EMAIL_HEADERS = ['Email Address', 'Email', 'E-mail ID', 'Email ID', 'E-mail', 'Gmail ID'];

function norm_(value) {
  return String(value == null ? '' : value).trim().toLowerCase().replace(/\s+/g, ' ');
}

function responseSheet_(book) {
  const matches = book.getSheets().filter(s => norm_(s.getName()) === norm_(SHEET_NAME));
  if (matches.length !== 1) throw new Error('Check SHEET_NAME. Expected one tab named ' + SHEET_NAME);
  return matches[0];
}

function getSheet_() {
  const id = PropertiesService.getScriptProperties().getProperty('TRACES_RESPONSE_BOOK');
  if (!id) throw new Error('Run runTracesSetup in the Apps Script editor first.');
  return responseSheet_(SpreadsheetApp.openById(id));
}

function columns_(sheet, create) {
  const width = sheet.getLastColumn();
  if (!width) throw new Error('The response sheet has no headers.');
  const headers = sheet.getRange(1, 1, 1, width).getValues()[0].map(norm_);
  const find = names => names.map(n => headers.indexOf(norm_(n)) + 1).find(Boolean) || 0;
  // Delivery uses the first recognized address. Lookup checks all recognized headers.
  const email = find(EMAIL_HEADERS);
  if (!email) throw new Error('Add your form email header to EMAIL_HEADERS.');
  if (headers.filter(h => h === 'participant id').length > 1) throw new Error('Duplicate Participant ID columns.');
  let id = find(['Participant ID']);
  if (!id && create) {
    id = width + 1;
    if (id > sheet.getMaxColumns()) sheet.insertColumnAfter(width);
    sheet.getRange(1, id).setValue('Participant ID');
    SpreadsheetApp.flush();
  }
  if (!id) throw new Error('Participant ID column missing. Run runTracesSetup again.');
  const emails = headers.map((h,i) => EMAIL_HEADERS.map(norm_).includes(h) ? i+1 : 0).filter(Boolean);
  return {emails, email, id, gender: find(['Gender']), name: find(['Name of the Participant', 'Full Name', 'Name'])};
}

function locked_(fn) {
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try { return fn(); } finally { lock.releaseLock(); }
}

function setupTraces_() {
  const book = SPREADSHEET_ID.trim() ? SpreadsheetApp.openById(SPREADSHEET_ID.trim())
    : SpreadsheetApp.getActiveSpreadsheet();
  if (!book) throw new Error('Open Extensions > Apps Script from the response spreadsheet, or set SPREADSHEET_ID.');
  const sheet = responseSheet_(book);
  const quota = MailApp.getRemainingDailyQuota();
  locked_(() => {
    const cols = columns_(sheet, true);
    PropertiesService.getScriptProperties().setProperty('TRACES_RESPONSE_BOOK', book.getId());
    const handlers = ScriptApp.getProjectTriggers().filter(t =>
      t.getEventType() === ScriptApp.EventType.ON_FORM_SUBMIT &&
      t.getTriggerSourceId() === book.getId() &&
      ['onFormSubmit', 'onFormSubmit_'].includes(t.getHandlerFunction()));
    if (!handlers.some(t => t.getHandlerFunction() === 'onFormSubmit_')) {
      ScriptApp.newTrigger('onFormSubmit_').forSpreadsheet(book).onFormSubmit().create();
    }
    // Replace only this project's legacy submit handler for this response book.
    handlers.filter(t => t.getHandlerFunction() === 'onFormSubmit').forEach(t => ScriptApp.deleteTrigger(t));
    console.log('Ready: ' + sheet.getName() + '. ID column ' + cols.id + '. Email quota remaining: ' + quota);
    if (cols.id > 26) console.warn('Extend GOOGLE_SHEETS_RANGE beyond column Z to include Participant ID.');
    if (!cols.gender) console.warn('Gender header missing. New IDs will use TU.');
    if (!cols.name) console.warn('Check name header for website imports.');
  });
}

function prefix_(gender) {
  const g = norm_(gender);
  if (['boy','boys','male','m'].includes(g)) return 'TB';
  if (['girl','girls','female','f'].includes(g)) return 'TG';
  return 'TU';
}

// Called only while holding the script lock. Retain the existing counters and issued-ID reservations.
function nextId_(sheet, col, prefix) {
  const props = PropertiesService.getScriptProperties();
  const key = EVENT_NAME + '_COUNTER_' + prefix;
  let n = Number(props.getProperty(key) || '0');
  if (!Number.isInteger(n) || n < 0 || n > MAX_ID) throw new Error('Invalid counter for ' + prefix);
  const used = new Set();
  for (const [value] of sheet.getRange(2, col, sheet.getLastRow()-1, 1).getValues()) {
    const id = String(value).trim().toUpperCase();
    used.add(id);
    if (id.startsWith(prefix) && /^\d{5}$/.test(id.slice(2))) n = Math.max(n, Number(id.slice(2)));
  }
  while (n < MAX_ID) {
    const id = prefix + String(++n).padStart(5, '0');
    if (used.has(id) || props.getProperty('issued_' + id)) continue;
    props.setProperty(key, String(n));
    return id;
  }
  throw new Error('ID limit reached for ' + prefix);
}

function validEmail_(email) {
  return email.length <= 254 && /^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(email);
}

function issue_(sheet, row, cols) {
  if (row < 2 || row > sheet.getLastRow()) throw new Error('Invalid response row.');
  const read = col => col ? String(sheet.getRange(row, col).getValue()).trim() : '';
  const email = norm_(read(cols.email));
  const name = read(cols.name);
  if (!email && !name && !cols.emails.some(c => read(c))) throw new Error('Missing name and email. Check response headers.');
  let id = read(cols.id);
  const created = !id;
  if (created) {
    id = nextId_(sheet, cols.id, prefix_(read(cols.gender)));
    sheet.getRange(row, cols.id).setValue(id);
    SpreadsheetApp.flush();
  }
  return {id, email, created};
}

function onFormSubmit_(e) {
  if (!e || !e.range) throw new Error('Expected a spreadsheet form submission. Run runTracesSetup to install the trigger.');
  const sheet = getSheet_();
  const source = e.range.getSheet();
  if (source.getParent().getId() !== sheet.getParent().getId() || source.getSheetId() !== sheet.getSheetId()) return;
  const record = locked_(() => issue_(sheet, e.range.getRow(), columns_(sheet, false)));
  if (!record.created) return;
  if (!validEmail_(record.email)) throw new Error('ID saved. Check the email address in row ' + e.range.getRow());
  notify_(record);
}

function deliver_(record) {
  MailApp.sendEmail({
    to: record.email, subject: EVENT_NAME + ' - Your Participant ID',
    body: 'Thank you for registering for ' + EVENT_NAME + '.\n\nYour Participant ID is ' + record.id +
      '.\n\nSign in on the festival website using your registered email or ID and date of birth. Keep your details private.'
  });
}

function notify_(record) {
  try { deliver_(record); }
  catch (err) { console.warn('ID saved, email failed. Check MailApp permissions and quota. ' + err.name); }
}

function runTracesSetup() {
  if (!SpreadsheetApp.getActiveSpreadsheet()) throw new Error('Run from the response spreadsheet editor.');
  setupTraces_();
}

function doGet() {
  return ContentService.createTextOutput('Use Profile on the festival website to sign in.');
}

function birthDate_(value, zone) {
  if (value instanceof Date) return Utilities.formatDate(value, zone, 'yyyy-MM-dd');
  const raw = norm_(value);
  const m = raw.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
  return m ? m[3] + '-' + m[2].padStart(2,'0') + '-' + m[1].padStart(2,'0') : raw;
}

function matchingRows_(sheet, columns, input) {
  const rows = new Set();
  const count = sheet.getLastRow() - 1;
  if (count > 0) for (const col of columns) {
    const values = sheet.getRange(2,col,count,1).getValues();
    values.forEach(([value], i) => { if (norm_(value) === input) rows.add(i+2); });
  }
  return [...rows];
}

function verifyRow_(identifier, dob, underLock) {
  const sheet = getSheet_();
  const cols = columns_(sheet, false);
  const width = sheet.getLastColumn();
  const headers = sheet.getRange(1,1,1,width).getValues()[0].map(norm_);
  const births = headers.flatMap((h,i) => h === 'dob' || h.includes('birth') ? [i] : []);
  if (births.length !== 1 || !cols.name) throw Error('Check registration headers');
  const zone = sheet.getParent().getSpreadsheetTimeZone();
  const keys = identifier.includes('@') ? cols.emails : [cols.id];
  const matches = [];
  for (const index of matchingRows_(sheet, keys, identifier)) {
    const row = sheet.getRange(index,1,1,width).getValues()[0];
    if (keys.some(c => norm_(row[c-1]) === identifier) && birthDate_(row[births[0]],zone) === dob)
      matches.push({index,row});
    if (matches.length > 1) return {status:'ambiguous'};
  }
  if (!matches.length) return {status:'invalid'};
  const {index,row} = matches[0];
  if (!norm_(row[cols.name-1])) return {status:'pending'};
  let record;
  if (!norm_(row[cols.id-1])) {
    // Recheck the email, DOB, uniqueness and blank ID after acquiring the trigger's lock.
    if (!underLock) return locked_(() => verifyRow_(identifier,dob,true));
    record = issue_(sheet,index,cols);
    row[cols.id-1] = record.id;
  }
  const ids = matchingRows_(sheet,[cols.id],norm_(row[cols.id-1]));
  if (ids.length !== 1 || ids[0] !== index) return {status:'ambiguous'};
  row[births[0]] = dob;
  // Return only import fields to the trusted server, never the raw form response.
  const fields = headers.map((h,i) => {
    if (h.startsWith('payment transaction id')) row[i] = row[i] ? 'submitted' : '';
    return [cols.id,cols.name,cols.gender,cols.email,births[0]+1].includes(i+1) ||
      /college|institution|^department$|^year( of study)?$|^(mobile|phone) number$|^event participation$|^events$|^payment transaction id|^is accommodation required/.test(h);
  });
  const pick = (_,i) => fields[i];
  return {status:'verified',headers:headers.filter(pick),row:row.filter(pick),record};
}

function doPost(e) {
  const reply = value => ContentService.createTextOutput(JSON.stringify(value)).setMimeType(ContentService.MimeType.JSON);
  try {
    const secret = PropertiesService.getScriptProperties().getProperty('TRACES_TEST_SCRIPT_SECRET');
    const input = JSON.parse(e.postData.contents);
    if (!secret || secret.length < 32 || input.secret !== secret) return reply({status:'unavailable'});
    const id = norm_(input.identifier);
    const dob = input.dob;
    if ((!validEmail_(id) && !/^t[bgu]\d{5}$/.test(id)) || typeof dob !== 'string' ||
        !/^\d{4}-\d{2}-\d{2}$/.test(dob) || new Date(dob).toISOString().slice(0,10) !== dob)
      return reply({status:'invalid'});
    const result = verifyRow_(id,dob,false);
    if (result.record && result.record.created && validEmail_(result.record.email)) notify_(result.record);
    delete result.record;
    return reply(result);
  } catch (_) { return reply({status:'unavailable'}); }
}
