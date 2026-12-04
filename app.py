from flask import Flask, render_template, request, redirect, url_for, flash, session
from hmac import compare_digest
import json
import os
import sqlite3
from pathlib import Path
from threading import Thread
from urllib.error import HTTPError
from urllib.request import Request, urlopen
from uuid import uuid4

app = Flask(__name__)
app.secret_key = os.environ.get("SATHRYX_SECRET_KEY", "Sathryx@2026")
DB_PATH = Path(__file__).with_name("sathryx.db")

COURSE_FEES_INR = {
    "Embedded C": 3500,
    "Python": 3000,
    "C++": 3000,
    "Generative AI": 2500,
    "Artificial Intelligence": 3500,
    "Embedded Systems": 4500,
    "Web Development": 4000,
    "Internet of Things": 4000,
    "AI & Machine Learning": 4500,
}
SCHOOL_SUBJECTS = ["Tamil", "English", "Maths", "Science", "Social Science", "Hindi"]
SCHOOL_TUITION_FEE_PER_SUBJECT_INR = 100

def sync_to_google_sheets(record_type, data):
    endpoint = os.environ.get("GOOGLE_SHEETS_WEB_APP_URL", "https://script.google.com/macros/s/AKfycbyk9wJlAu-ChpE-5Sk02f77YUaNd69lxTXQzxHP-BWBJCuKv1QIPT4I6AH6ipwgcktB/exec").strip()
    token = os.environ.get("GOOGLE_SHEETS_TOKEN", "Sathryx@2026").strip()
    if not endpoint or not token:
        record_google_sync_event(record_type, "not_configured", "Set GOOGLE_SHEETS_WEB_APP_URL and GOOGLE_SHEETS_TOKEN before starting Flask.")
        return

    payload = json.dumps({"token": token, "type": record_type, "data": data}).encode("utf-8")

    def send_record():
        try:
            request_to_sheets = Request(endpoint, data=payload, headers={"Content-Type": "application/json"}, method="POST")
            with urlopen(request_to_sheets, timeout=8) as response:
                result = json.loads(response.read().decode("utf-8"))
            if result.get("ok"):
                details = result.get("notification_warning", "")
                record_google_sync_event(record_type, "saved", details)
                if details:
                    app.logger.warning("Google Sheets saved %s, but notification failed: %s", record_type, details)
            else:
                details = result.get("error", "The Apps Script returned an unsuccessful response.")
                if result.get("notification_sent"):
                    details = f"{details} · notification email sent"
                if result.get("notification_warning"):
                    details = f"{details} · notification: {result['notification_warning']}"
                record_google_sync_event(record_type, "failed", details)
                app.logger.error("Google Sheets rejected %s: %s", record_type, details)
        except Exception as error:
            record_google_sync_event(record_type, "failed", str(error))
            app.logger.exception("Could not sync %s to Google Sheets; the local record was saved.", record_type)

    Thread(target=send_record, name="sathryx-sheets-sync", daemon=True).start()

def submit_to_google_sheets(record_type, data):
    """Synchronously save Vercel form submissions to durable Sheets storage."""
    endpoint = os.environ.get("GOOGLE_SHEETS_WEB_APP_URL", "").strip()
    token = os.environ.get("GOOGLE_SHEETS_TOKEN", "").strip()
    if not endpoint or not token:
        return {"ok": False, "error": "Google Sheets is not configured in this Vercel deployment."}
    payload = json.dumps({"token": token, "type": record_type, "data": data}).encode("utf-8")
    request_to_sheets = Request(endpoint, data=payload,
                                headers={"Content-Type": "application/json"}, method="POST")
    try:
        with urlopen(request_to_sheets, timeout=15) as response:
            result = json.loads(response.read().decode("utf-8"))
        return result if isinstance(result, dict) else {"ok": False, "error": "Unexpected Google Sheets response."}
    except Exception as error:
        app.logger.exception("Vercel could not submit %s to Google Sheets.", record_type)
        return {"ok": False, "error": str(error)}

def is_vercel_deployment():
    return (os.environ.get("VERCEL") == "1"
            or bool(os.environ.get("VERCEL_ENV"))
            or os.environ.get("SATHRYX_FORM_STORAGE", "").strip().lower() == "sheets")

def init_db():
    with sqlite3.connect(DB_PATH) as con:
        con.execute("""
            CREATE TABLE IF NOT EXISTS enquiries (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                name TEXT NOT NULL,
                email TEXT NOT NULL,
                phone TEXT NOT NULL DEFAULT '',
                business_name TEXT NOT NULL DEFAULT '',
                service TEXT,
                message TEXT NOT NULL,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        """)
        columns = {row[1] for row in con.execute("PRAGMA table_info(enquiries)")}
        if "phone" not in columns:
            con.execute("ALTER TABLE enquiries ADD COLUMN phone TEXT NOT NULL DEFAULT ''")
        if "business_name" not in columns:
            con.execute("ALTER TABLE enquiries ADD COLUMN business_name TEXT NOT NULL DEFAULT ''")
        con.execute("""
            CREATE TABLE IF NOT EXISTS google_sync_events (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                record_type TEXT NOT NULL,
                status TEXT NOT NULL,
                details TEXT NOT NULL DEFAULT '',
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        """)

def record_google_sync_event(record_type, status, details=""):
    try:
        with sqlite3.connect(DB_PATH, timeout=5) as con:
            con.execute("""
                CREATE TABLE IF NOT EXISTS google_sync_events (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    record_type TEXT NOT NULL,
                    status TEXT NOT NULL,
                    details TEXT NOT NULL DEFAULT '',
                    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
                )
            """)
            con.execute("INSERT INTO google_sync_events (record_type, status, details) VALUES (?, ?, ?)",
                        (record_type, status, details[:600]))
    except sqlite3.Error:
        app.logger.exception("Could not record Google Sheets sync status.")

@app.route("/", methods=["GET", "POST"])
def home():
    if request.method == "POST":
        # Vercel's bundled filesystem is read-only, so send production requests
        # directly to durable Sheets storage instead of trying to write SQLite.
        if not is_vercel_deployment():
            init_db()
        name = request.form.get("name", "").strip()
        email = request.form.get("email", "").strip()
        phone = request.form.get("phone", "").strip()
        business_name = request.form.get("business_name", "").strip()
        service = request.form.get("service", "").strip()
        message = request.form.get("message", "").strip()

        if not name or not email or not phone or not business_name or not service or not message:
            flash("Please complete all required project enquiry details.", "error")
            return redirect(url_for("home") + "#contact")

        if is_vercel_deployment():
            result = submit_to_google_sheets("business_enquiry", {
                "record_id": uuid4().hex,
                "name": name, "email": email, "phone": phone,
                "business_name": business_name, "service": service, "message": message
            })
            if result.get("ok"):
                if result.get("notification_warning"):
                    app.logger.warning("Business enquiry saved, but email notification failed: %s", result["notification_warning"])
                flash("Your enquiry was received. We’ll contact you within one business day.", "success")
            else:
                app.logger.error("Vercel could not save business enquiry: %s", result.get("error", "Unknown Sheets error"))
                flash("We couldn’t submit your enquiry just now. Please email sathryx@gmail.com and we’ll help you directly.", "error")
            return redirect(url_for("home") + "#contact")

        try:
            with sqlite3.connect(DB_PATH) as con:
                cursor = con.execute(
                    "INSERT INTO enquiries (name, email, phone, business_name, service, message) VALUES (?, ?, ?, ?, ?, ?)",
                    (name, email, phone, business_name, service, message)
                )
                record_id = cursor.lastrowid
        except sqlite3.Error:
            app.logger.exception("Could not save business enquiry.")
            flash("We couldn't save your enquiry just now. Please email sathryx@gmail.com and we'll help you directly.", "error")
            return redirect(url_for("home") + "#contact")
        sync_to_google_sheets("business_enquiry", {
            "record_id": record_id,
            "name": name, "email": email, "phone": phone,
            "business_name": business_name, "service": service, "message": message
        })
        flash("Your message has been received. We'll connect with you soon!", "success")
        return redirect(url_for("home") + "#contact")

    return render_template("index.html")

@app.route("/health")
def health():
    sheets_configured = bool(os.environ.get("GOOGLE_SHEETS_WEB_APP_URL", "").strip()
                            and os.environ.get("GOOGLE_SHEETS_TOKEN", "").strip())
    return {
        "status": "ok", "app": "SATHRYX",
        "form_storage": "google_sheets" if is_vercel_deployment() else "local_sqlite",
        "google_sheets_configured": sheets_configured
    }

@app.route("/api/ai-chat", methods=["POST"])
def ai_chat():
    api_key = os.environ.get("OPENROUTER_API_KEY", "").strip()
    if not api_key:
        return {"error": "The AI assistant is not configured yet. Please contact SATHRYX directly."}, 503
    body = request.get_json(silent=True) or {}
    incoming = body.get("messages", [])
    if not isinstance(incoming, list):
        return {"error": "Please send a chat message."}, 400
    messages = []
    for item in incoming[-8:]:
        if not isinstance(item, dict) or item.get("role") not in {"user", "assistant"}:
            continue
        content = item.get("content", "")
        if isinstance(content, str) and content.strip():
            messages.append({"role": item["role"], "content": content.strip()[:1200]})
    if not messages or messages[-1]["role"] != "user":
        return {"error": "Please enter a question first."}, 400

    system_prompt = """You are the SATHRYX website assistant. Give concise, helpful answers based only on these verified site facts. SATHRYX is a technology and learning initiative founded by Sahaya Sathish S. Its business services include websites and e-commerce, web applications and custom software, Android/mobile applications, AI and generative AI, data dashboards, automation, embedded systems, IoT, robotics, UI/UX, branding/creative design, and digital promotion. Learning courses: Embedded C, Python, C++, Generative AI, Artificial Intelligence, Embedded Systems, Web Development, Internet of Things, and AI & Machine Learning. School tuition covers standards 1–12 and Tamil, English, Maths, Science, Social Science, Hindi. Tuition estimate is ₹100 per selected subject per month. College course prices shown online are sample estimates only. No payments are taken through enrollment; SATHRYX confirms the final details. The website invites business enquiries and aims to respond within one business day. Contact: sathryx@gmail.com, WhatsApp +91 9372344126. Instagram: instagram.com/sathryx.tech. LinkedIn: linkedin.com/in/sathryx-tech-2b6483436. The map link searches Google Maps for “Sathryx”; do not invent a street address or claim a verified listing. Never promise results, invent prices, claim a booking is confirmed, or make unsupported guarantees. If details are missing, invite the visitor to use the contact form."""
    request_body = json.dumps({
        "model": os.environ.get("OPENROUTER_MODEL", "openrouter/auto"),
        "messages": [{"role": "system", "content": system_prompt}, *messages],
        "max_tokens": 350,
        "temperature": 0.35
    }).encode("utf-8")
    upstream = Request(
        "https://openrouter.ai/api/v1/chat/completions", data=request_body,
        headers={"Authorization": f"Bearer {api_key}", "Content-Type": "application/json"},
        method="POST"
    )
    try:
        with urlopen(upstream, timeout=25) as response:
            result = json.loads(response.read().decode("utf-8"))
        answer = result.get("choices", [{}])[0].get("message", {}).get("content", "")
        if not isinstance(answer, str) or not answer.strip():
            return {"error": "The AI service returned an empty reply. Please try again."}, 502
        return {"answer": answer.strip()}
    except HTTPError as error:
        response_text = error.read().decode("utf-8", errors="replace").strip()
        try:
            error_payload = json.loads(response_text)
            error_value = error_payload.get("error", {})
            details = error_value.get("message", "") if isinstance(error_value, dict) else str(error_value)
        except (ValueError, AttributeError):
            details = response_text[:700]
        details = details or error.headers.get("x-openrouter-error", "") or error.reason
        app.logger.warning("OpenRouter chat request failed (HTTP %s): %s", error.code, details or error.reason)
        return {"error": "The AI service rejected this request. Please check the Flask log for the OpenRouter error details."}, 502
    except Exception as error:
        app.logger.warning("OpenRouter chat request failed: %s", error)
        return {"error": "The AI assistant is temporarily unavailable. Please try again or contact us directly."}, 502

def init_enrollment_db():
    with sqlite3.connect(DB_PATH) as con:
        con.execute("""
            CREATE TABLE IF NOT EXISTS enrollments (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                name TEXT NOT NULL,
                email TEXT NOT NULL,
                phone TEXT NOT NULL,
                institution_type TEXT NOT NULL,
                institution_name TEXT NOT NULL,
                standard TEXT,
                address TEXT NOT NULL,
                subjects TEXT NOT NULL DEFAULT '',
                courses TEXT NOT NULL DEFAULT '',
                estimate_inr INTEGER NOT NULL,
                estimate_basis TEXT NOT NULL,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        """)

@app.route("/enroll", methods=["GET", "POST"])
def enroll():
    if not is_vercel_deployment():
        init_enrollment_db()

    if request.method == "POST":
        name = request.form.get("name", "").strip()
        email = request.form.get("email", "").strip()
        phone = request.form.get("phone", "").strip()
        institution_type = request.form.get("institution_type", "").strip()
        institution_name = request.form.get("institution_name", "").strip()
        address = request.form.get("address", "").strip()
        standard = request.form.get("standard", "").strip()
        subjects = [subject for subject in request.form.getlist("subjects") if subject in SCHOOL_SUBJECTS]
        courses = [course for course in request.form.getlist("courses") if course in COURSE_FEES_INR]

        if not all([name, email, phone, institution_name, address]) or institution_type not in {"school", "college"}:
            flash("Please complete the required details to continue.", "error")
            return redirect(url_for("enroll"))

        if institution_type == "school":
            if standard not in {str(n) for n in range(1, 13)} or not subjects:
                flash("Choose the school standard and at least one subject.", "error")
                return redirect(url_for("enroll"))
            courses = []
            estimate_inr = len(subjects) * SCHOOL_TUITION_FEE_PER_SUBJECT_INR
            estimate_basis = "per month"
        else:
            if not courses:
                flash("Choose at least one course.", "error")
                return redirect(url_for("enroll"))
            standard = ""
            subjects = []
            estimate_inr = sum(COURSE_FEES_INR[course] for course in courses)
            estimate_basis = "for selected courses"

        if is_vercel_deployment():
            result = submit_to_google_sheets("enrollment", {
                "record_id": uuid4().hex,
                "name": name, "email": email, "phone": phone,
                "institution_type": institution_type, "institution_name": institution_name,
                "standard": standard, "address": address,
                "subjects": ", ".join(subjects), "courses": ", ".join(courses),
                "estimate_inr": estimate_inr, "estimate_basis": estimate_basis
            })
            if not result.get("ok"):
                app.logger.error("Vercel could not save enrollment: %s", result.get("error", "Unknown Sheets error"))
                flash("We couldn’t submit your enrollment just now. Please try again or email sathryx@gmail.com.", "error")
                return redirect(url_for("enroll"))
            if result.get("notification_warning"):
                app.logger.warning("Enrollment saved, but email notification failed: %s", result["notification_warning"])
            return render_template(
                "enrollment_confirmation.html", name=name, email=email, phone=phone,
                institution_type=institution_type, institution_name=institution_name,
                standard=standard, address=address, subjects=subjects, courses=courses,
                estimate_inr=estimate_inr, estimate_basis=estimate_basis
            )

        with sqlite3.connect(DB_PATH) as con:
            cursor = con.execute(
                """INSERT INTO enrollments
                   (name, email, phone, institution_type, institution_name, standard, address,
                    subjects, courses, estimate_inr, estimate_basis)
                   VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
                (name, email, phone, institution_type, institution_name, standard, address,
                 ", ".join(subjects), ", ".join(courses), estimate_inr, estimate_basis)
            )
            record_id = cursor.lastrowid

        sync_to_google_sheets("enrollment", {
            "record_id": record_id,
            "name": name, "email": email, "phone": phone,
            "institution_type": institution_type, "institution_name": institution_name,
            "standard": standard, "address": address,
            "subjects": ", ".join(subjects), "courses": ", ".join(courses),
            "estimate_inr": estimate_inr, "estimate_basis": estimate_basis
        })

        return render_template(
            "enrollment_confirmation.html", name=name, email=email, phone=phone,
            institution_type=institution_type, institution_name=institution_name,
            standard=standard, address=address, subjects=subjects, courses=courses,
            estimate_inr=estimate_inr, estimate_basis=estimate_basis
        )

    return render_template(
        "enroll.html", course_fees=COURSE_FEES_INR,
        school_subjects=SCHOOL_SUBJECTS,
        school_fee_per_subject=SCHOOL_TUITION_FEE_PER_SUBJECT_INR
    )

@app.route("/admin", methods=["GET", "POST"])
def admin():
    configured = bool(os.environ.get("SATHRYX_ADMIN_PASSWORD", "Sathish") and os.environ.get("SATHRYX_SECRET_KEY", "Sathryx@2026"))
    if not configured:
        return render_template("admin.html", configured=False, authenticated=False)

    if request.method == "POST":
        password = os.environ.get("SATHRYX_ADMIN_PASSWORD", "Sathryx@2026")
        if compare_digest(request.form.get("password", ""), password):
            session["sathryx_admin_authenticated"] = True
            return redirect(url_for("admin"))
        flash("That password did not match. Please try again.", "error")

    if not session.get("sathryx_admin_authenticated"):
        return render_template("admin.html", configured=True, authenticated=False)

    if is_vercel_deployment():
        result = submit_to_google_sheets("admin_list", {})
        if result.get("ok"):
            enquiries = result.get("enquiries", [])
            enrollments = result.get("enrollments", [])
        else:
            enquiries, enrollments = [], []
            flash("Could not load records from Google Sheets: " + result.get("error", "Unknown Sheets error"), "error")
        sync_events = []
        data_source = "Google Sheets"
    else:
        init_db()
        init_enrollment_db()
        with sqlite3.connect(DB_PATH) as con:
            con.row_factory = sqlite3.Row
            enquiries = con.execute("SELECT * FROM enquiries ORDER BY id DESC LIMIT 100").fetchall()
            enrollments = con.execute("SELECT * FROM enrollments ORDER BY id DESC LIMIT 100").fetchall()
            sync_events = con.execute("SELECT * FROM google_sync_events ORDER BY id DESC LIMIT 20").fetchall()
        data_source = "local database"
    return render_template("admin.html", configured=True, authenticated=True,
                           enquiries=enquiries, enrollments=enrollments, sync_events=sync_events,
                           data_source=data_source)

def admin_is_authenticated():
    # Use the same configured values/fallbacks as the existing admin sign-in.
    return bool(os.environ.get("SATHRYX_ADMIN_PASSWORD", "Sathish")
                and os.environ.get("SATHRYX_SECRET_KEY", "Sathryx@2026")
                and session.get("sathryx_admin_authenticated"))

def load_admin_record(table, record_id):
    if is_vercel_deployment():
        record_type = "enrollment" if table == "enrollments" else "business_enquiry"
        result = submit_to_google_sheets("admin_get", {"record_type": record_type, "record_id": str(record_id)})
        return result.get("record") if result.get("ok") else None
    with sqlite3.connect(DB_PATH) as con:
        con.row_factory = sqlite3.Row
        return con.execute(f"SELECT * FROM {table} WHERE id = ?", (int(record_id),)).fetchone()

@app.route("/admin/enrollment/<string:record_id>/edit", methods=["GET", "POST"])
def admin_edit_enrollment(record_id):
    if not admin_is_authenticated():
        return redirect(url_for("admin"))
    if not is_vercel_deployment():
        init_enrollment_db()
    row = load_admin_record("enrollments", record_id)
    if row is None:
        flash("Enrollment record not found.", "error")
        return redirect(url_for("admin"))
    selected_subjects = row["subjects"].split(", ") if row["subjects"] else []
    selected_courses = row["courses"].split(", ") if row["courses"] else []
    if request.method == "POST":
        name, email = request.form.get("name", "").strip(), request.form.get("email", "").strip()
        phone, institution_type = request.form.get("phone", "").strip(), request.form.get("institution_type", "").strip()
        institution_name, address = request.form.get("institution_name", "").strip(), request.form.get("address", "").strip()
        standard = request.form.get("standard", "").strip()
        selected_subjects = [s for s in request.form.getlist("subjects") if s in SCHOOL_SUBJECTS]
        selected_courses = [c for c in request.form.getlist("courses") if c in COURSE_FEES_INR]
        if not all([name, email, phone, institution_name, address]) or institution_type not in {"school", "college"}:
            flash("Complete all required fields.", "error")
        elif institution_type == "school" and (standard not in {str(n) for n in range(1, 13)} or not selected_subjects):
            flash("Choose a standard and at least one school subject.", "error")
        elif institution_type == "college" and not selected_courses:
            flash("Choose at least one college course.", "error")
        else:
            if institution_type == "school":
                selected_courses, estimate_inr, estimate_basis = [], len(selected_subjects) * SCHOOL_TUITION_FEE_PER_SUBJECT_INR, "per month"
            else:
                standard, selected_subjects = "", []
                estimate_inr, estimate_basis = sum(COURSE_FEES_INR[c] for c in selected_courses), "for selected courses"
            values = (name, email, phone, institution_type, institution_name, standard, address,
                      ", ".join(selected_subjects), ", ".join(selected_courses), estimate_inr, estimate_basis)
            data = dict(zip(("name", "email", "phone", "institution_type", "institution_name", "standard", "address", "subjects", "courses", "estimate_inr", "estimate_basis"), values))
            if is_vercel_deployment():
                result = submit_to_google_sheets("update_enrollment", {"record_id": record_id, **data})
                if not result.get("ok"):
                    flash("Could not update this enrollment in Google Sheets: " + result.get("error", "Unknown Sheets error"), "error")
                    return render_template("admin_edit.html", kind="enrollment", item=row, courses=COURSE_FEES_INR,
                                           school_subjects=SCHOOL_SUBJECTS, selected_subjects=selected_subjects, selected_courses=selected_courses)
                flash("Enrollment updated in Google Sheets.", "success")
            else:
                with sqlite3.connect(DB_PATH) as con:
                    con.execute("""UPDATE enrollments SET name=?,email=?,phone=?,institution_type=?,institution_name=?,standard=?,
                        address=?,subjects=?,courses=?,estimate_inr=?,estimate_basis=? WHERE id=?""", (*values, int(record_id)))
                sync_to_google_sheets("update_enrollment", {"record_id": int(record_id), **data})
                flash("Enrollment updated locally. Check Google Sheets sync below; older rows need a matching Record ID.", "success")
            return redirect(url_for("admin"))
    return render_template("admin_edit.html", kind="enrollment", item=row, courses=COURSE_FEES_INR,
                           school_subjects=SCHOOL_SUBJECTS, selected_subjects=selected_subjects, selected_courses=selected_courses)

@app.route("/admin/enrollment/<string:record_id>/delete", methods=["POST"])
def admin_delete_enrollment(record_id):
    if not admin_is_authenticated():
        return redirect(url_for("admin"))
    if is_vercel_deployment():
        result = submit_to_google_sheets("delete_enrollment", {"record_id": record_id})
        if result.get("ok"):
            flash("Enrollment deleted from Google Sheets.", "success")
        else:
            flash("Could not delete this enrollment from Google Sheets: " + result.get("error", "Unknown Sheets error"), "error")
    else:
        with sqlite3.connect(DB_PATH) as con:
            exists = con.execute("SELECT 1 FROM enrollments WHERE id=?", (int(record_id),)).fetchone()
            if exists:
                con.execute("DELETE FROM enrollments WHERE id=?", (int(record_id),))
        if exists:
            sync_to_google_sheets("delete_enrollment", {"record_id": int(record_id)})
            flash("Enrollment deleted locally. A Sheets row is removed only when its Record ID is linked.", "success")
    return redirect(url_for("admin"))

@app.route("/admin/enquiry/<string:record_id>/edit", methods=["GET", "POST"])
def admin_edit_enquiry(record_id):
    if not admin_is_authenticated():
        return redirect(url_for("admin"))
    row = load_admin_record("enquiries", record_id)
    if row is None:
        flash("Business enquiry not found.", "error")
        return redirect(url_for("admin"))
    if request.method == "POST":
        keys = ("name", "email", "phone", "business_name", "service", "message")
        values = {key: request.form.get(key, "").strip() for key in keys}
        if not all(values.values()):
            flash("Complete all required fields.", "error")
            return render_template("admin_edit.html", kind="enquiry", item={**dict(row), **values})
        if is_vercel_deployment():
            result = submit_to_google_sheets("update_business_enquiry", {"record_id": record_id, **values})
            if not result.get("ok"):
                flash("Could not update this enquiry in Google Sheets: " + result.get("error", "Unknown Sheets error"), "error")
                return render_template("admin_edit.html", kind="enquiry", item={**dict(row), **values})
            flash("Business enquiry updated in Google Sheets.", "success")
        else:
            with sqlite3.connect(DB_PATH) as con:
                con.execute("UPDATE enquiries SET name=?,email=?,phone=?,business_name=?,service=?,message=? WHERE id=?", (*values.values(), int(record_id)))
            sync_to_google_sheets("update_business_enquiry", {"record_id": int(record_id), **values})
            flash("Business enquiry updated locally. Check Google Sheets sync below; older rows need a matching Record ID.", "success")
        return redirect(url_for("admin"))
    return render_template("admin_edit.html", kind="enquiry", item=row)

@app.route("/admin/enquiry/<string:record_id>/delete", methods=["POST"])
def admin_delete_enquiry(record_id):
    if not admin_is_authenticated():
        return redirect(url_for("admin"))
    if is_vercel_deployment():
        result = submit_to_google_sheets("delete_business_enquiry", {"record_id": record_id})
        if result.get("ok"):
            flash("Business enquiry deleted from Google Sheets.", "success")
        else:
            flash("Could not delete this enquiry from Google Sheets: " + result.get("error", "Unknown Sheets error"), "error")
    else:
        with sqlite3.connect(DB_PATH) as con:
            exists = con.execute("SELECT 1 FROM enquiries WHERE id=?", (int(record_id),)).fetchone()
            if exists:
                con.execute("DELETE FROM enquiries WHERE id=?", (int(record_id),))
        if exists:
            sync_to_google_sheets("delete_business_enquiry", {"record_id": int(record_id)})
            flash("Business enquiry deleted locally. A Sheets row is removed only when its Record ID is linked.", "success")
    return redirect(url_for("admin"))

@app.route("/admin/logout", methods=["POST"])
def admin_logout():
    session.pop("sathryx_admin_authenticated", None)
    return redirect(url_for("admin"))

if __name__ == "__main__":
    init_db()
    app.run(host="0.0.0.0", port=5000, debug=True)
