/**
 * AimMetrics 3D — Backend gratuito via Google Apps Script (Google Sheets + Google Drive)
 *
 * Como usar:
 * 1. Crie uma Planilha Google nova em https://sheets.new
 * 2. Vá em Extensões -> Apps Script
 * 3. Cole este código inteiro no arquivo Code.gs e salve
 * 4. Clique em Implantar -> Nova implantação -> App da Web
 *    - Executar como: Eu
 *    - Quem pode acessar: Qualquer pessoa
 * 5. Copie a URL gerada (termina com /exec) e cole em src/config.ts (DEFAULT_CLOUD_ENDPOINT_URL)
 */

const DRIVE_FOLDER_NAME = 'AimMetrics_3D_Datasets';

function doPost(e) {
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);

  try {
    const rawBody = e.postData && e.postData.contents ? e.postData.contents : '{}';
    const payload = JSON.parse(rawBody);
    const ss = SpreadsheetApp.getActiveSpreadsheet();

    // 1. Salvar o JSON bruto completo (com todos os tiros e trajetórias) no Google Drive
    const driveUrl = saveRawJsonToDrive_(payload.datasetId || 'dataset', payload.rawDataset || payload);

    // 2. Registrar resumo geral do participante na aba "Participantes"
    appendParticipantRow_(ss, payload, driveUrl);

    // 3. Registrar 1 linha por modo na aba "Resumo_Por_Modo" (pronto para Excel / Pandas)
    appendModeRows_(ss, payload.modeRows || []);

    return ContentService.createTextOutput(
      JSON.stringify({ ok: true, datasetId: payload.datasetId, driveUrl: driveUrl })
    ).setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    return ContentService.createTextOutput(
      JSON.stringify({ ok: false, error: String(err) })
    ).setMimeType(ContentService.MimeType.JSON);
  } finally {
    lock.releaseLock();
  }
}

function doGet() {
  return ContentService.createTextOutput(
    JSON.stringify({ status: 'AimMetrics 3D Collector Online' })
  ).setMimeType(ContentService.MimeType.JSON);
}

function saveRawJsonToDrive_(datasetId, rawDataset) {
  const folders = DriveApp.getFoldersByName(DRIVE_FOLDER_NAME);
  const folder = folders.hasNext()
    ? folders.next()
    : DriveApp.createFolder(DRIVE_FOLDER_NAME);

  const fileName = datasetId + '.json';
  const file = folder.createFile(
    fileName,
    JSON.stringify(rawDataset, null, 2),
    MimeType.PLAIN_TEXT
  );
  return file.getUrl();
}

function appendParticipantRow_(ss, payload, driveUrl) {
  const sheetName = 'Participantes';
  let sheet = ss.getSheetByName(sheetName);
  const headers = [
    'completed_at',
    'dataset_id',
    'participant_id',
    'nickname',
    'age',
    'is_gamer',
    'years_playing',
    'hours_per_week',
    'game_genres',
    'aim_trainer_exp',
    'dominant_hand',
    'mouse_grip',
    'aim_style',
    'mouse_type',
    'mousepad_type',
    'windows_accel',
    'monitor_hz',
    'fatigue_1_5',
    'caffeine_4h',
    'notes',
    'total_hits',
    'total_misses',
    'overall_accuracy_pct',
    'avg_kps',
    'avg_fitts_throughput_bps',
    'avg_reaction_latency_ms',
    'avg_path_efficiency_pct',
    'avg_overshoot_pct',
    'avg_undershoot_pct',
    'total_mouse_distance_cm',
    'raw_json_drive_url',
  ];

  if (!sheet) {
    sheet = ss.insertSheet(sheetName);
    sheet.appendRow(headers);
    sheet.setFrozenRows(1);
  }

  const p = payload.participant || {};
  const s = payload.overallSummary || {};
  sheet.appendRow([
    payload.completedAt || new Date().toISOString(),
    payload.datasetId || '',
    p.participantId || '',
    p.nickname || '',
    p.age || '',
    p.isGamer || '',
    p.yearsPlaying || '',
    p.hoursPerWeek || '',
    Array.isArray(p.gameGenres) ? p.gameGenres.join('; ') : '',
    p.aimTrainerExp || '',
    p.dominantHand || '',
    p.mouseGrip || '',
    p.aimStyle || '',
    p.mouseType || '',
    p.mousepadType || '',
    p.windowsAccel || '',
    p.monitorHz || '',
    p.fatigueLevel || '',
    p.caffeineLast4h ? 1 : 0,
    p.notes || '',
    s.totalHits || 0,
    s.totalMisses || 0,
    s.overallAccuracy || 0,
    s.avgKps || 0,
    s.avgFittsThroughputBitsPerSec || 0,
    s.avgReactionLatencyMs || 0,
    s.avgPathEfficiency || 0,
    s.avgOvershootRate || 0,
    s.avgUndershootRate || 0,
    s.totalMouseDistanceCm || 0,
    driveUrl || '',
  ]);
}

function appendModeRows_(ss, modeRows) {
  if (!modeRows || !modeRows.length) return;
  const sheetName = 'Resumo_Por_Modo';
  let sheet = ss.getSheetByName(sheetName);
  const keys = Object.keys(modeRows[0]);

  if (!sheet) {
    sheet = ss.insertSheet(sheetName);
    sheet.appendRow(keys);
    sheet.setFrozenRows(1);
  }

  const rowsToInsert = modeRows.map(function (row) {
    return keys.map(function (k) {
      return row[k] !== undefined && row[k] !== null ? row[k] : '';
    });
  });

  sheet
    .getRange(sheet.getLastRow() + 1, 1, rowsToInsert.length, keys.length)
    .setValues(rowsToInsert);
}
