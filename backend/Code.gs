/**
 * EchoSurvey — Google Apps Script Backend
 *
 * Handles:
 *  1. action === "submit":
 *     - Creates a per-submission subfolder in Google Drive: YYYY-MM-DD_<SanitizedName>_<ShortID>
 *     - Saves the checked PDF and optional Audio Proof clip to that subfolder
 *     - Selects or creates a Sheet tab for the survey title
 *     - Auto-creates header columns dynamically from the submitted response keys
 *     - Appends 1 clean row with numerical/text values and Drive links
 *     - Returns { status: "ok", pdfUrl, audioUrl, folderUrl }
 *
 *  2. action === "clarify":
 *     - Reads GEMINI_API_KEY from Script Properties (never hardcoded)
 *     - Calls Gemini 2.0 Flash-Lite with JSON output to disambiguate unclear voice transcripts
 *     - Zero PII is sent to Gemini (only question text, scale, and transcript)
 */

// === CONFIGURATION (Replace with your own Google Drive Folder ID & Spreadsheet ID) ===
const DRIVE_ROOT_FOLDER_ID = 'PASTE_YOUR_GOOGLE_DRIVE_FOLDER_ID_HERE';
const SPREADSHEET_ID = 'PASTE_YOUR_GOOGLE_SPREADSHEET_ID_HERE';
const GEMINI_MODEL = 'gemini-2.0-flash-lite';

function doGet() {
  return jsonResponse({
    status: 'ok',
    service: 'EchoSurvey Apps Script Backend',
    timestamp: new Date().toISOString(),
  });
}

function doPost(e) {
  try {
    const rawBody = e && e.postData && e.postData.contents ? e.postData.contents : '{}';
    const payload = JSON.parse(rawBody);
    const action = payload.action || 'submit';

    if (action === 'submit') {
      return jsonResponse(handleSubmit(payload));
    }

    if (action === 'clarify') {
      return jsonResponse(handleClarify(payload));
    }

    return jsonResponse({ status: 'error', message: 'Unknown action: ' + action });
  } catch (err) {
    return jsonResponse({
      status: 'error',
      message: err && err.message ? err.message : String(err),
    });
  }
}

function handleSubmit(payload) {
  const surveyPayload = payload.surveyPayload || payload;
  const profile = surveyPayload.profile || {};
  const consent = surveyPayload.consent || {};
  const responses = surveyPayload.responses || {};
  const modeSummary = surveyPayload.modeSummary || { voiceCount: 0, manualCount: 0 };

  const submittedAt = surveyPayload.submittedAt || new Date().toISOString();
  const datePart = (profile.date || submittedAt.slice(0, 10)).replace(/[^0-9-]/g, '');
  const sanitizedName = sanitizeForFilename(profile.name || 'Anonymous');
  const shortId = sanitizeForFilename(profile.expertId || Utilities.getUuid().slice(0, 6));
  const folderName = datePart + '_' + sanitizedName + '_' + shortId;

  // 1. Create subfolder in Drive
  const rootFolder = DriveApp.getFolderById(DRIVE_ROOT_FOLDER_ID);
  const subFolder = rootFolder.createFolder(folderName);
  const folderUrl = subFolder.getUrl();

  // 2. Save PDF
  let pdfUrl = '';
  if (payload.pdf && payload.pdf.base64) {
    const pdfBytes = Utilities.base64Decode(payload.pdf.base64);
    const pdfName = payload.pdf.filename || 'Completed_Questionnaire.pdf';
    const pdfBlob = Utilities.newBlob(pdfBytes, 'application/pdf', pdfName);
    const pdfFile = subFolder.createFile(pdfBlob);
    pdfUrl = pdfFile.getUrl();
  }

  // 3. Save optional Audio Proof
  let audioUrl = '';
  if (payload.audio && payload.audio.base64) {
    const mimeType = payload.audio.mimeType || 'audio/webm';
    const ext = mimeType.indexOf('mp4') !== -1 ? 'm4a' : 'webm';
    const audioBytes = Utilities.base64Decode(payload.audio.base64);
    const audioBlob = Utilities.newBlob(audioBytes, mimeType, 'Audio_Proof.' + ext);
    const audioFile = subFolder.createFile(audioBlob);
    audioUrl = audioFile.getUrl();
  }

  // 4. Append row to Google Sheet (tab per survey title, dynamic item columns)
  const ss = SpreadsheetApp.openById(SPREADSHEET_ID);
  const rawTabName = payload.surveyTitle || surveyPayload.surveyTitle || 'Responses';
  const tabName = sanitizeSheetTabName(rawTabName);
  let sheet = ss.getSheetByName(tabName);
  if (!sheet) {
    sheet = ss.insertSheet(tabName);
  }

  const itemIds = getOrderedItemIds(surveyPayload, responses);

  const baseHeaders = [
    'Timestamp',
    'Expert_ID',
    'Name',
    'Designation',
    'Organization',
    'Expertise',
    'Experience_Yrs',
    'Consent_Audio',
    'Mode_Summary',
  ];
  const tailHeaders = ['Additional_Comments', 'PDF_URL', 'Audio_URL', 'Folder_URL'];

  // Initialize headers if sheet is empty
  if (sheet.getLastRow() === 0) {
    const headers = baseHeaders.concat(itemIds, tailHeaders);
    sheet.appendRow(headers);
    sheet.getRange(1, 1, 1, headers.length).setFontWeight('bold');
    sheet.setFrozenRows(1);
  }

  // Read existing header row so values align even if new columns exist
  const lastCol = Math.max(sheet.getLastColumn(), 1);
  const existingHeaders = sheet.getRange(1, 1, 1, lastCol).getValues()[0];
  const headerIndexMap = {};
  for (let i = 0; i < existingHeaders.length; i += 1) {
    headerIndexMap[String(existingHeaders[i]).trim()] = i;
  }

  // If any new itemIds are missing from headers, append them to the right
  const missingItemIds = itemIds.filter(function (id) {
    return typeof headerIndexMap[id] === 'undefined';
  });
  if (missingItemIds.length > 0) {
    const startCol = existingHeaders.length + 1;
    sheet.getRange(1, startCol, 1, missingItemIds.length).setValues([missingItemIds]);
    sheet.getRange(1, startCol, 1, missingItemIds.length).setFontWeight('bold');
    for (let j = 0; j < missingItemIds.length; j += 1) {
      headerIndexMap[missingItemIds[j]] = existingHeaders.length + j;
    }
  }

  const totalCols = Object.keys(headerIndexMap).length;
  const row = new Array(totalCols).fill('');

  const modeSummaryStr =
    'Voice: ' + (modeSummary.voiceCount || 0) + ', Tap: ' + (modeSummary.manualCount || 0);

  const valueByHeader = {
    Timestamp: submittedAt,
    Expert_ID: profile.expertId || '',
    Name: profile.name || '',
    Designation: profile.designation || '',
    Organization: profile.organization || '',
    Expertise: profile.expertise || '',
    Experience_Yrs: profile.experienceYears || '',
    Consent_Audio: consent.audio ? 'Yes' : 'No',
    Mode_Summary: modeSummaryStr,
    Additional_Comments: surveyPayload.additionalComments || '',
    PDF_URL: pdfUrl,
    Audio_URL: audioUrl,
    Folder_URL: folderUrl,
  };

  Object.keys(responses).forEach(function (id) {
    const entry = responses[id];
    valueByHeader[id] = entry && typeof entry.value !== 'undefined' && entry.value !== null ? entry.value : '';
  });

  Object.keys(headerIndexMap).forEach(function (header) {
    const colIdx = headerIndexMap[header];
    if (typeof valueByHeader[header] !== 'undefined') {
      row[colIdx] = valueByHeader[header];
    }
  });

  sheet.appendRow(row);

  return {
    status: 'ok',
    pdfUrl: pdfUrl,
    audioUrl: audioUrl,
    folderUrl: folderUrl,
  };
}

function handleClarify(payload) {
  const apiKey = PropertiesService.getScriptProperties().getProperty('GEMINI_API_KEY');
  if (!apiKey) {
    return {
      status: 'ambiguous',
      clarificationPrompt: 'Please say a clear rating number, or tap an option on screen.',
    };
  }

  const questionText = String(payload.questionText || '');
  const questionType = String(payload.questionType || 'likert_5');
  const transcript = String(payload.transcript || '');
  const scale = Array.isArray(payload.scale) ? payload.scale : [];

  const scaleDesc =
    scale.length > 0
      ? scale
          .map(function (s) {
            return s.value + ' = ' + s.label;
          })
          .join(', ')
      : '1 = Not relevant, 2 = Slightly relevant, 3 = Moderately relevant, 4 = Highly relevant, 5 = Extremely relevant';

  const prompt = [
    'You are a strict survey answer classifier. Return JSON only with keys: status ("valid"|"ambiguous"|"command"), value, label, note, command, clarificationPrompt.',
    'Question type: ' + questionType,
    'Question: ' + questionText,
    'Valid scale: ' + scaleDesc,
    'Spoken transcript: "' + transcript + '"',
    'If the speaker clearly chose ONE rating, set status="valid", value, label, and put any extra commentary in note. If two conflicting ratings or unclear, set status="ambiguous" and provide a short clarificationPrompt.',
  ].join('\n');

  const url =
    'https://generativelanguage.googleapis.com/v1beta/models/' +
    GEMINI_MODEL +
    ':generateContent?key=' +
    encodeURIComponent(apiKey);

  const response = UrlFetchApp.fetch(url, {
    method: 'post',
    contentType: 'application/json',
    muteHttpExceptions: true,
    payload: JSON.stringify({
      contents: [{ parts: [{ text: prompt }] }],
      generationConfig: {
        temperature: 0,
        responseMimeType: 'application/json',
      },
    }),
  });

  if (response.getResponseCode() !== 200) {
    return {
      status: 'ambiguous',
      clarificationPrompt: 'I did not catch that clearly. Please repeat your rating or tap on screen.',
    };
  }

  const data = JSON.parse(response.getContentText());
  const text =
    data &&
    data.candidates &&
    data.candidates[0] &&
    data.candidates[0].content &&
    data.candidates[0].content.parts &&
    data.candidates[0].content.parts[0] &&
    data.candidates[0].content.parts[0].text
      ? data.candidates[0].content.parts[0].text
      : '{}';

  return JSON.parse(text);
}

function getOrderedItemIds(surveyPayload, responses) {
  if (Array.isArray(surveyPayload.itemIds) && surveyPayload.itemIds.length > 0) {
    return surveyPayload.itemIds;
  }
  const keys = Object.keys(responses || {});
  if (keys.length > 0) {
    return keys.sort();
  }
  // Default fallback for EV Sustainability 50-parameter survey
  const defaults = [];
  for (let i = 1; i <= 50; i += 1) {
    defaults.push('ENV' + (i < 10 ? '0' + i : String(i)));
  }
  return defaults;
}

function sanitizeForFilename(str) {
  return String(str || 'item')
    .trim()
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 40) || 'item';
}

function sanitizeSheetTabName(str) {
  const cleaned = String(str || 'Responses')
    .replace(/[\\/?*\[\]:]/g, ' ')
    .trim()
    .slice(0, 30);
  return cleaned || 'Responses';
}

function jsonResponse(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(
    ContentService.MimeType.JSON
  );
}
