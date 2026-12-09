var SHEET_NAME = "숙제체크";

var LESSONS_META = [
  { id: "lesson-1", label: "Lesson 1", titleKo: "인사와 자기소개" },
  { id: "lesson-2", label: "Lesson 2", titleKo: "사물 묻고 답하기" },
  { id: "lesson-3", label: "Lesson 3", titleKo: "부탁과 동작 표현" },
  { id: "lesson-4", label: "Lesson 4", titleKo: "좋아하는 음식" },
  { id: "lesson-5", label: "Lesson 5", titleKo: "숫자와 개수 세기" },
  { id: "lesson-6", label: "Lesson 6", titleKo: "색깔과 크기" }
];

function ensureSheet_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName(SHEET_NAME);
  if (!sheet) {
    sheet = ss.insertSheet(SHEET_NAME);
  }

  if (sheet.getLastRow() === 0 || String(sheet.getRange(1, 1).getValue()).trim() === "") {
    var headers = ["단원 ID", "단원", "주제", "숙제 완료", "체크 방법", "마지막 수정 시각"];
    sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
    sheet
      .getRange(1, 1, 1, headers.length)
      .setFontWeight("bold")
      .setBackground("#e6f4ef")
      .setHorizontalAlignment("center");
    sheet.setFrozenRows(1);
  }

  var existingRows = {};
  var lastRow = sheet.getLastRow();
  if (lastRow >= 2) {
    var existingIds = sheet.getRange(2, 1, lastRow - 1, 1).getValues();
    for (var i = 0; i < existingIds.length; i++) {
      var idVal = String(existingIds[i][0]).trim();
      if (idVal) {
        existingRows[idVal] = i + 2;
      }
    }
  }

  var rowsToAppend = [];
  for (var j = 0; j < LESSONS_META.length; j++) {
    var meta = LESSONS_META[j];
    if (!existingRows[meta.id]) {
      rowsToAppend.push([meta.id, meta.label, meta.titleKo, false, "", ""]);
    }
  }

  if (rowsToAppend.length > 0) {
    var startRow = Math.max(sheet.getLastRow(), 1) + 1;
    sheet.getRange(startRow, 1, rowsToAppend.length, 6).setValues(rowsToAppend);
  }

  var totalRows = LESSONS_META.length;
  var checkRange = sheet.getRange(2, 4, totalRows, 1);
  checkRange.insertCheckboxes();
  checkRange.setHorizontalAlignment("center");

  sheet.setColumnWidth(1, 95);
  sheet.setColumnWidth(2, 95);
  sheet.setColumnWidth(3, 175);
  sheet.setColumnWidth(4, 95);
  sheet.setColumnWidth(5, 110);
  sheet.setColumnWidth(6, 165);

  return sheet;
}

function findRowByLessonId_(sheet, lessonId) {
  var lastRow = sheet.getLastRow();
  if (lastRow < 2) return -1;
  var values = sheet.getRange(2, 1, lastRow - 1, 1).getValues();
  for (var i = 0; i < values.length; i++) {
    if (String(values[i][0]).trim() === lessonId) {
      return i + 2;
    }
  }
  return -1;
}

function isValidLessonId_(lessonId) {
  for (var i = 0; i < LESSONS_META.length; i++) {
    if (LESSONS_META[i].id === lessonId) return true;
  }
  return false;
}

function formatNowKst_() {
  return Utilities.formatDate(new Date(), "Asia/Seoul", "yyyy-MM-dd HH:mm");
}

function readState_(sheet) {
  var lastRow = sheet.getLastRow();
  var lessons = {};
  for (var i = 0; i < LESSONS_META.length; i++) {
    lessons[LESSONS_META[i].id] = {
      checked: false,
      source: "",
      updatedAt: ""
    };
  }

  if (lastRow >= 2) {
    var rows = sheet.getRange(2, 1, lastRow - 1, 6).getValues();
    for (var r = 0; r < rows.length; r++) {
      var id = String(rows[r][0]).trim();
      if (!isValidLessonId_(id)) continue;
      var rawChecked = rows[r][3];
      var checked = rawChecked === true || String(rawChecked).toUpperCase() === "TRUE";
      var source = String(rows[r][4] || "").trim();
      var updatedVal = rows[r][5];
      var updatedAt = "";
      if (updatedVal instanceof Date) {
        updatedAt = Utilities.formatDate(updatedVal, "Asia/Seoul", "yyyy-MM-dd HH:mm");
      } else {
        updatedAt = String(updatedVal || "").trim();
      }
      lessons[id] = {
        checked: checked,
        source: checked ? (source || "시트 체크") : "",
        updatedAt: checked ? updatedAt : ""
      };
    }
  }

  return {
    ok: true,
    lessons: lessons,
    serverTime: new Date().toISOString()
  };
}

function jsonOutput_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(
    ContentService.MimeType.JSON
  );
}

function doGet(e) {
  try {
    var sheet = ensureSheet_();
    return jsonOutput_(readState_(sheet));
  } catch (err) {
    return jsonOutput_({
      ok: false,
      error: err && err.message ? String(err.message) : "Unknown error"
    });
  }
}

function doPost(e) {
  var lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    var raw = e && e.postData && e.postData.contents ? e.postData.contents : "{}";
    var payload = JSON.parse(raw);
    var sheet = ensureSheet_();
    var action = payload && payload.action ? String(payload.action) : "get";

    if (action === "set") {
      var lessonId = String(payload.lessonId || "").trim();
      if (!isValidLessonId_(lessonId)) {
        return jsonOutput_({ ok: false, error: "Invalid lessonId: " + lessonId });
      }
      var row = findRowByLessonId_(sheet, lessonId);
      if (row === -1) {
        return jsonOutput_({ ok: false, error: "Row not found for " + lessonId });
      }
      var checked = Boolean(payload.checked);
      var sourceText = "";
      var timeText = "";
      if (checked) {
        sourceText = payload.source === "quiz" ? "퀴즈 통과" : "직접 체크";
        timeText = formatNowKst_();
      }
      sheet.getRange(row, 4, 1, 3).setValues([[checked, sourceText, timeText]]);
    } else if (action === "merge_checked") {
      var ids = Array.isArray(payload.lessonIds) ? payload.lessonIds : [];
      var nowText = formatNowKst_();
      for (var i = 0; i < ids.length; i++) {
        var id = String(ids[i] || "").trim();
        if (!isValidLessonId_(id)) continue;
        var targetRow = findRowByLessonId_(sheet, id);
        if (targetRow === -1) continue;
        var currentVal = sheet.getRange(targetRow, 4).getValue();
        var alreadyChecked =
          currentVal === true || String(currentVal).toUpperCase() === "TRUE";
        if (!alreadyChecked) {
          sheet.getRange(targetRow, 4, 1, 3).setValues([[true, "기존 기록 반영", nowText]]);
        }
      }
    }

    SpreadsheetApp.flush();
    return jsonOutput_(readState_(sheet));
  } catch (err) {
    return jsonOutput_({
      ok: false,
      error: err && err.message ? String(err.message) : "Unknown error"
    });
  } finally {
    lock.releaseLock();
  }
}
