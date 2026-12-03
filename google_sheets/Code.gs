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
  sheet.setFrozenRows(1);
  return sheet;
}

// New website records carry their SQLite ID so later admin edits/deletes can
// find the exact mirrored row. Legacy rows without an ID are left untouched.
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
