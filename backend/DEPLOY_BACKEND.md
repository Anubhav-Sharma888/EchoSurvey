# EchoSurvey — Zero-Cost Backend Deployment Guide (Google Apps Script + Vercel)

Total setup time: **~10 minutes**. Zero servers, zero database bills, and 100% of expert responses (PDF + Audio + Spreadsheet rows) stay inside **your own Google Drive**.

---

## Part 1: Set Up Google Drive & Google Sheets (~2 min)

1. Open [Google Drive](https://drive.google.com) and create a new folder named **`EchoSurvey Responses`**.
2. Open that folder and copy its **Folder ID** from the URL:
   - URL format: `https://drive.google.com/drive/folders/1AbCdEfGhIjKlMnOpQrStUvWxYz`
   - Folder ID is the last part (`1AbCdEfGhIjKlMnOpQrStUvWxYz`).
3. Create a new [Google Sheet](https://sheets.new) named **`EchoSurvey Master Sheet`**.
4. Copy its **Spreadsheet ID** from the URL:
   - URL format: `https://docs.google.com/spreadsheets/d/1XyZ.../edit`
   - Spreadsheet ID is the part between `/d/` and `/edit`.

---

## Part 2: Deploy `backend/Code.gs` as a Google Apps Script Web App (~5 min)

1. Open [script.google.com](https://script.google.com) and click **New project**.
2. Name the project **`EchoSurvey Backend`**.
3. Delete all default code in `Code.gs` and paste the entire contents of `backend/Code.gs` from this repository.
4. At the top of `Code.gs`, replace:
   - `DRIVE_ROOT_FOLDER_ID` with your Google Drive Folder ID.
   - `SPREADSHEET_ID` with your Google Spreadsheet ID.
5. *(Optional — for Layer 2 AI clarification)*:
   - Click the gear icon (**Project Settings**) in the left sidebar.
   - Under **Script Properties**, click **Add script property**:
     - Property: `GEMINI_API_KEY`
     - Value: your free Gemini API key from [aistudio.google.com](https://aistudio.google.com).
6. Click **Save** (`Ctrl + S`).
7. Click **Deploy → New deployment** (top right):
   - Select type: **Web app**.
   - Description: `EchoSurvey v1`.
   - Execute as: **Me**.
   - Who has access: **Anyone** *(required so experts can submit without signing into Google)*.
8. Click **Deploy**, authorize the Drive & Sheets permissions when prompted (click *Advanced → Go to EchoSurvey Backend (unsafe)* if Google shows the unverified personal script warning).
9. Copy the generated **Web App URL** (ends in `/exec`).

---

## Part 3: Deploy Frontend to Vercel / Netlify (~3 min)

> **Important:** Mobile browsers require **HTTPS** for microphone and Web Speech Recognition permissions.

1. Go to [vercel.com/new](https://vercel.com/new) and import your GitHub repository (`Anubhav-Sharma888/EchoSurvey`).
2. Under **Environment Variables**, add:
   - `VITE_SUBMIT_ENDPOINT` = your Apps Script Web App URL (`https://script.google.com/macros/s/.../exec`)
3. Click **Deploy**.
4. Open the live `https://...vercel.app` URL on your phone, complete 2–3 test items, click **Submit Expert Survey**, and confirm:
   - A new subfolder appears in your **`EchoSurvey Responses`** Drive folder containing the checked PDF (and audio proof if enabled).
   - A new row appears in your **`EchoSurvey Master Sheet`** with auto-generated headers and Drive links.
