/**
 * SATHRYX website → Google Sheets endpoint.
 * Create a spreadsheet, paste this file into Extensions → Apps Script,
 * then set the Script Property API_TOKEN before deploying as a web app.
 */
function doPost(e) {
  try {
    const payload = JSON.parse((e && e.postData && e.postData.contents) || "{}");
    const expectedToken = PropertiesService.getScriptProperties().getProperty("API_TOKEN");
    if (!expectedToken || payload.token !== expectedToken) {
      return jsonResponse_({ ok: false, error: "Unauthorized" });
    }

    const properties = PropertiesService.getScriptProperties();
    const notifyEmail = properties.getProperty("NOTIFY_EMAIL") || "sathryx@gmail.com";
    let spreadsheet = null;
    let sheetError = "";
    try {
      const spreadsheetId = properties.getProperty("SPREADSHEET_ID");
      if (!spreadsheetId) throw new Error("Missing Script Property SPREADSHEET_ID.");
      spreadsheet = SpreadsheetApp.openById(spreadsheetId);
    } catch (error) {
      sheetError = String(error);
    }

    if (payload.type === "admin_list" || payload.type === "admin_get") {
      if (!spreadsheet) return jsonResponse_({ ok: false, error: sheetError || "Google Sheets is unavailable." });
      const enrollmentSheet = getSheet_(spreadsheet, "Enrollments", [
        "Submitted At", "Student Name", "Email", "Contact Number", "Institution Type",
        "School / College", "Standard", "Address", "Subjects", "Courses",
        "Estimated Fee (INR)", "Estimate Basis", "Record ID"
      ]);
      const enquirySheet = getSheet_(spreadsheet, "Business Enquiries", [
        "Submitted At", "Name", "Email", "Contact Number", "Business / Company",
        "Requested Service", "Project Details", "Record ID"
      ]);
      if (payload.type === "admin_list") {
        return jsonResponse_({
          ok: true,
          enrollments: adminRecords_(enrollmentSheet, "enrollment"),
          enquiries: adminRecords_(enquirySheet, "business_enquiry")
        });
      }
      const d = payload.data || {};
      const sheet = d.record_type === "enrollment" ? enrollmentSheet : enquirySheet;
      const kind = d.record_type === "enrollment" ? "enrollment" : "business_enquiry";
      const record = adminRecordById_(sheet, kind, d.record_id);
      return jsonResponse_({ ok: !!record, record: record, error: record ? "" : "Record ID not found in Google Sheets." });
    }

    if (["enrollment", "update_enrollment", "delete_enrollment"].includes(payload.type)) {
      const d = payload.data || {};
      if (spreadsheet) {
        try {
          const sheet = getSheet_(spreadsheet, "Enrollments", [
            "Submitted At", "Student Name", "Email", "Contact Number", "Institution Type",
            "School / College", "Standard", "Address", "Subjects", "Courses",
            "Estimated Fee (INR)", "Estimate Basis", "Record ID"
          ]);
          const values = [
            new Date(), safeCell_(d.name), safeCell_(d.email), safeCell_(d.phone),
            safeCell_(d.institution_type), safeCell_(d.institution_name), safeCell_(d.standard),
            safeCell_(d.address), safeCell_(d.subjects), safeCell_(d.courses),
            Number(d.estimate_inr) || 0, safeCell_(d.estimate_basis), String(d.record_id || "")
          ];
          sheetError = applyRecordAction_(sheet, payload.type, values, d.record_id);
        } catch (error) {
          sheetError = String(error);
        }
      }
      const notificationWarning = payload.type === "enrollment" ? notifyOwner_(notifyEmail, "Enrollment", [
        `Student: ${d.name || ""}`, `Email: ${d.email || ""}`, `Phone: ${d.phone || ""}`,
        `Type: ${d.institution_type || ""}`, `Institution: ${d.institution_name || ""}`,
        `Standard: ${d.standard || "—"}`, `Address: ${d.address || ""}`,
        `Subjects: ${d.subjects || "—"}`, `Courses: ${d.courses || "—"}`,
        `Estimate: ₹${Number(d.estimate_inr) || 0} ${d.estimate_basis || ""}`
      ].join("\n")) : "";
      return jsonResponse_({ ok: !sheetError, error: sheetError, sheet: "Enrollments", notification_sent: !notificationWarning, notification_warning: notificationWarning });
    }

    if (["business_enquiry", "update_business_enquiry", "delete_business_enquiry"].includes(payload.type)) {
      const d = payload.data || {};
      if (spreadsheet) {
        try {
          const sheet = getSheet_(spreadsheet, "Business Enquiries", [
            "Submitted At", "Name", "Email", "Contact Number", "Business / Company",
            "Requested Service", "Project Details", "Record ID"
          ]);
          const values = [
            new Date(), safeCell_(d.name), safeCell_(d.email), safeCell_(d.phone),
            safeCell_(d.business_name), safeCell_(d.service), safeCell_(d.message), String(d.record_id || "")
          ];
          sheetError = applyRecordAction_(sheet, payload.type, values, d.record_id);
        } catch (error) {
          sheetError = String(error);
        }
      }
      const notificationWarning = payload.type === "business_enquiry" ? notifyOwner_(notifyEmail, "Business enquiry", [
        `Name: ${d.name || ""}`, `Email: ${d.email || ""}`, `Phone: ${d.phone || ""}`,
        `Business: ${d.business_name || ""}`, `Service: ${d.service || ""}`,
        `Project details: ${d.message || ""}`
      ].join("\n")) : "";
      return jsonResponse_({ ok: !sheetError, error: sheetError, sheet: "Business Enquiries", notification_sent: !notificationWarning, notification_warning: notificationWarning });
    }

    return jsonResponse_({ ok: false, error: "Unknown record type" });
  } catch (error) {
    return jsonResponse_({ ok: false, error: String(error) });
  }
}

function notifyOwner_(recipient, title, body) {
  if (!recipient) return "NOTIFY_EMAIL is not set; the sheet row was saved without an email notification.";
  try {
    MailApp.sendEmail({
      to: recipient,
      subject: `SATHRYX · New ${title}`,
      body: `A new form was submitted on the SATHRYX website.\n\n${body}`
    });
    return "";
  } catch (error) {
    return String(error);
  }
}

function getSheet_(spreadsheet, name, headers) {
  let sheet = spreadsheet.getSheetByName(name);
  if (!sheet) sheet = spreadsheet.insertSheet(name);
  if (sheet.getLastRow() === 0) {
    sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
    sheet.setFrozenRows(1);
    sheet.getRange(1, 1, 1, headers.length).setFontWeight("bold");
  }
  const recordIdColumn = headers.indexOf("Record ID") + 1;
  const currentHeaders = sheet.getRange(1, 1, 1, Math.max(sheet.getLastColumn(), 1)).getDisplayValues()[0];
  if (!currentHeaders.includes("Record ID")) {
    sheet.getRange(1, recordIdColumn).setValue("Record ID").setFontWeight("bold");
  }
  if (sheet.getLastRow() > 1) {
    const idRange = sheet.getRange(2, recordIdColumn, sheet.getLastRow() - 1, 1);
    const ids = idRange.getDisplayValues();
    const seen = new Set();
    let needsIdMigration = false;
    const migratedIds = ids.map(([value]) => {
      let id = String(value || "").trim();
      if (!id || seen.has(id)) {
        id = Utilities.getUuid();
        needsIdMigration = true;
      }
      seen.add(id);
      return [id];
    });
    if (needsIdMigration) idRange.setValues(migratedIds);
  }
  sheet.setFrozenRows(1);
  return sheet;
}

// Website records carry a stable ID so later admin edits/deletes can find
// the exact mirrored row. Legacy rows without an ID are left untouched.
function applyRecordAction_(sheet, action, values, recordId) {
  if (action.startsWith("delete_")) {
    const row = findRecordRow_(sheet, recordId);
    if (!row) return `No matching Record ID ${recordId}; older rows need manual alignment.`;
    sheet.deleteRow(row);
    return "";
  }
  if (action.startsWith("update_")) {
    const row = findRecordRow_(sheet, recordId);
    if (!row) return `No matching Record ID ${recordId}; older rows need manual alignment.`;
    values[0] = sheet.getRange(row, 1).getValue(); // retain original submission time
    sheet.getRange(row, 1, 1, values.length).setValues([values]);
    return "";
  }
  sheet.appendRow(values);
  return "";
}

function findRecordRow_(sheet, recordId) {
  if (recordId == null || String(recordId) === "") return 0;
  const headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getDisplayValues()[0];
  const idColumn = headers.indexOf("Record ID") + 1;
  if (!idColumn || sheet.getLastRow() < 2) return 0;
  const match = sheet.getRange(2, idColumn, sheet.getLastRow() - 1, 1)
    .createTextFinder(String(recordId)).matchEntireCell(true).findNext();
  return match ? match.getRow() : 0;
}

function adminRecords_(sheet, kind) {
  const values = sheet.getDataRange().getValues();
  if (values.length < 2) return [];
  const headers = values[0].map(String);
  return values.slice(1).reverse().map(row => adminRecordFromRow_(headers, row, kind)).slice(0, 100);
}

function adminRecordById_(sheet, kind, recordId) {
  const rowNumber = findRecordRow_(sheet, recordId);
  if (!rowNumber) return null;
  const headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getDisplayValues()[0];
  const row = sheet.getRange(rowNumber, 1, 1, sheet.getLastColumn()).getValues()[0];
  return adminRecordFromRow_(headers, row, kind);
}

function adminRecordFromRow_(headers, row, kind) {
  const cell = name => {
    const index = headers.indexOf(name);
    return index < 0 || row[index] == null ? "" : row[index];
  };
  const createdAt = cell("Submitted At");
  const timestamp = createdAt instanceof Date
    ? Utilities.formatDate(createdAt, Session.getScriptTimeZone(), "yyyy-MM-dd HH:mm:ss")
    : String(createdAt || "");
  if (kind === "enrollment") {
    return {
      id: String(cell("Record ID") || ""), created_at: timestamp,
      name: String(cell("Student Name") || ""), email: String(cell("Email") || ""),
      phone: String(cell("Contact Number") || ""), institution_type: String(cell("Institution Type") || ""),
      institution_name: String(cell("School / College") || ""), standard: String(cell("Standard") || ""),
      address: String(cell("Address") || ""), subjects: String(cell("Subjects") || ""),
      courses: String(cell("Courses") || ""), estimate_inr: Number(cell("Estimated Fee (INR)")) || 0,
      estimate_basis: String(cell("Estimate Basis") || "")
    };
  }
  return {
    id: String(cell("Record ID") || ""), created_at: timestamp,
    name: String(cell("Name") || ""), email: String(cell("Email") || ""),
    phone: String(cell("Contact Number") || ""), business_name: String(cell("Business / Company") || ""),
    service: String(cell("Requested Service") || ""), message: String(cell("Project Details") || "")
  };
}

// Prevent submitted text from being interpreted as a spreadsheet formula.
function safeCell_(value) {
  const text = value == null ? "" : String(value);
  return /^[=+\-@\t\r]/.test(text) ? "'" + text : text;
}

function jsonResponse_(value) {
  return ContentService.createTextOutput(JSON.stringify(value))
    .setMimeType(ContentService.MimeType.JSON);
}

// Run once from the Apps Script editor to grant spreadsheet and email access.
function authorizeIntegrations() {
  const properties = PropertiesService.getScriptProperties();
  const spreadsheetId = properties.getProperty("SPREADSHEET_ID");
  if (!spreadsheetId) throw new Error("Set the SPREADSHEET_ID script property first.");
  SpreadsheetApp.openById(spreadsheetId).getSheets();
  MailApp.getRemainingDailyQuota();
}
