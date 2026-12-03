# Google Sheets and admin setup

## Google Sheets connection

The Flask app keeps submissions in the local SQLite database. When the Google Sheets settings below are configured, it also sends each submission to one of two tabs:

- `Enrollments` — student or parent contact details, school/college, selected subjects or courses, address and fee estimate.
- `Business Enquiries` — contact details, business name, requested service and project message.

1. Create a Google spreadsheet and open **Extensions → Apps Script**.
2. Replace the editor contents with [`google_sheets/Code.gs`](google_sheets/Code.gs) and save.
3. In the spreadsheet URL (`https://docs.google.com/spreadsheets/d/SPREADSHEET_ID/edit`), copy the value between `/d/` and `/edit`. In Apps Script **Project Settings → Script Properties**, add `SPREADSHEET_ID` and `API_TOKEN` (a fresh, random secret). The notification email defaults to `sathryx@gmail.com`; optionally set `NOTIFY_EMAIL` to change it.
4. In the Apps Script editor, choose `authorizeIntegrations` in the function menu and click **Run**. Grant the spreadsheet and email permissions when Google prompts you. If the deployment log says `You do not have permission to call MailApp.sendEmail`, the app is authorized for Sheets but email permission has not been granted: run this function while signed into the Google account that owns the script, approve the email access prompt, then check Apps Script **Executions** for a successful run.
5. Choose **Deploy → New deployment → Web app**. Set **Execute as** to your account and access to **Anyone, including anonymous access**; the endpoint validates the secret token. Deploy and copy the complete web app URL ending in `/exec`.
6. If you already deployed an earlier `Code.gs`, edit the deployment to use a new version or create a new deployment. Updating the editor code alone does not update the live `/exec` deployment.
7. Keep the spreadsheet shared only with trusted administrators. It contains personal contact and address details.
8. In the same PowerShell window used to run Flask, set the URL and the exact same token:

   ```powershell
   $env:GOOGLE_SHEETS_WEB_APP_URL = "https://script.google.com/macros/s/PASTE_DEPLOYMENT_ID_HERE/exec"
   $env:GOOGLE_SHEETS_TOKEN = "PASTE_THE_SAME_PRIVATE_RANDOM_TOKEN_USED_IN_APPS_SCRIPT"
   ```

The script creates the two tabs and their headings automatically on the first submission. It emails submitted details to `NOTIFY_EMAIL` after receiving the form; email notifications are attempted even if the spreadsheet write fails. If Sheets is unavailable, the website keeps the local SQLite record and records the sync result for the admin dashboard.

## Deploying the forms to Vercel

Vercel runs this Flask project as a Python Function. The function filesystem is read-only except for temporary `/tmp` storage, so the site's local SQLite database is not a durable production store. On Vercel, business enquiries and learning enrollments now submit synchronously to the Google Sheets web app instead of trying to write SQLite first. A form displays success only after the Sheets endpoint confirms that it saved the row.

In **Vercel → Project → Settings → Environment Variables**, add `SATHRYX_FORM_STORAGE` with value `sheets`, `GOOGLE_SHEETS_WEB_APP_URL` with the complete Apps Script web app URL ending in `/exec`, and `GOOGLE_SHEETS_TOKEN` with the same private token stored as the Apps Script `API_TOKEN`. Apply them to **Production** (and **Preview** too if you test preview URLs). Add `OPENROUTER_API_KEY` there as well if the live chatbot should use OpenRouter. After saving environment variables, redeploy; Vercel applies changes to new deployments only. PowerShell environment variables from your computer do not automatically reach Vercel.

The Vercel project can auto-detect this Flask app from the root `app.py` and `requirements.txt`; no custom build command or `vercel.json` is needed for this layout. Form submissions are stored in the configured Google Sheets tabs. The admin dashboard's existing record lists read from local SQLite, so they do not provide persistent Vercel records; use the Sheets tabs for production submissions unless a persistent database or Sheets-backed admin view is added.

### Editing and deleting records

The admin dashboard now lets an authenticated admin edit or delete a local enrollment or business enquiry. After the updated `Code.gs` is deployed, the script adds a `Record ID` column and new submissions are mirrored with their local record IDs; admin edits/deletions then target that exact Sheets row. Existing spreadsheet rows from before this update have no ID and cannot be matched automatically. To enable edits/deletions for those older rows, copy the matching `Record ID` shown in `/admin` into that row's new `Record ID` column once. The sync result for any unmatched older row will say that it needs manual alignment. Deleting from admin removes both the local record and, when matched, its mirrored Sheets row.

### Check a missing row or email

- Restart Flask after changing the PowerShell environment variables; a running process does not inherit later terminal changes.
- Sign in at `/admin` and inspect **Google Sheets sync**. `Not configured` means Flask did not receive both environment variables. `Failed` includes the response error, such as an invalid URL, token mismatch, or missing spreadsheet ID.
- In Apps Script, open **Executions** to inspect script authorization or spreadsheet/email errors. Confirm `SPREADSHEET_ID`, `API_TOKEN`, and `NOTIFY_EMAIL` are saved under Script Properties, then update the deployment to the latest code version.
- A local success page means the SQLite record was stored. The Google Sheets status is a separate, asynchronous sync and may appear in `/admin` shortly afterward.

## Private admin page

Set a strong admin password and a fresh Flask session secret before starting the app. These example commands apply to the current PowerShell session only:

```powershell
$env:SATHRYX_ADMIN_PASSWORD = Read-Host -Prompt "Set a strong SATHRYX admin password"
$keyBytes = New-Object byte[] 48
$rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
$rng.GetBytes($keyBytes)
$env:SATHRYX_SECRET_KEY = [Convert]::ToBase64String($keyBytes)
python app.py
```

Open `http://127.0.0.1:5000/admin`. The dashboard requires sign-in and shows the latest 100 enrollments, latest 100 business enquiries and latest 20 Google Sheets sync results stored locally. Set these values in your hosting provider's environment settings for a deployed site; do not commit secrets to the project.

## OpenRouter-powered website assistant

The floating AI assistant sends chat requests through Flask to OpenRouter. Create a key in your OpenRouter account, then set it in the same PowerShell window before starting Flask. The key stays on the server and is never sent to the browser:

```powershell
$env:OPENROUTER_API_KEY = Read-Host -Prompt "Paste your OpenRouter API key"
# Optional: choose a model available to your OpenRouter account.
$env:OPENROUTER_MODEL = "openrouter/auto"
python app.py
```

The assistant falls back to concise website FAQ answers if the API key is missing or the API is temporarily unavailable. Keep the key private and configure the same environment variable in your hosting provider for a deployed site. See [OpenRouter's chat completion API](https://openrouter.ai/docs/api/api-reference/chat/send-chat-completion-request) for its current API details.

## Sample learning fees

School tuition currently estimates **₹100 per selected subject per month**. College course estimates are sample amounts defined by `COURSE_FEES_INR` in `app.py`. Update these values to your confirmed fee schedule before publishing; the enrollment page labels the figures as estimates and collects no payment.
