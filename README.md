# AFIH Course Coordinator Portal (January–March 2027)

A privacy-first, static GitHub Pages web application for coordinating the **AFIH (Associate Fellow of Industrial Health)** course across:
- **RLI Kolkata**: 48 students (`KOL-01` to `KOL-48`)
- **RLI Shillong**: 50 students (`SHL-01` to `SHL-50`)

Built with zero external libraries or backend dependencies—it works directly on **GitHub Pages** and even offline by opening `index.html`.

---

## Key Features

### 1. Clear Separate Workspaces for RLI Kolkata & RLI Shillong
- Bold, color-coded buttons in the top bar and inside every module let you switch instantaneously between:
  - **Combined (98)**
  - **RLI Kolkata Separate (48)** *(Teal workspace)*
  - **RLI Shillong Separate (50)** *(Indigo workspace)*
- When either institute is selected, a colored workspace banner confirms you are viewing and editing **strictly that institute's** attendance, PPT Round 1 & Round 2 topics, Project Work, Roster, and CSV exports.

### 2. Class Timings: 10:00 AM – 6:00 PM
- Random spot checks in January automatically stay within **`10:00` – `18:00`**.
- Twice-daily roll calls in February & March default to **FN: 10:00 AM** and **AN: 2:00 PM**.
- Adjustable anytime in **Settings**.

### 3. Pre-Loaded PPT Topics — Round 1 & Round 2 (Presented / Not Presented)
- All **48 RLI Kolkata** topics are loaded from `AFIH_Presentation_Topic_Assignment_RLI_KOLKATA.xlsx` (including the 20 updated custom topics).
- All **50 RLI Shillong** topics + categories/modules are loaded from `AFIH_Presentation_Topic_Assignment_SHILLONG.xlsx`.
- Since topics are already assigned, each row shows a **one-click toggle button**: **`✓ Presented`** or **`○ Not Presented`** (auto-stamps the presentation date, with an optional note button), across **Round 1**, **Round 2**, and **Both Rounds Side-by-Side** tabs.

### 4. Embedded GIS Student Map
- Opens `AFIH_2027_GIS_Dashboard_With_Gender_Pictograms.html` right inside the **GIS Student Map** tab (with institute gender counts: **Kolkata 39M / 9F**, **Shillong 39M / 11F**), plus a **Fullscreen** button.
- Displays Institute, Gender pictogram & PIN code only (no names or roll numbers). Requires internet for map tiles/Leaflet CDNs.

### 5. Privacy-First (Roll Numbers Only)
- Stores **only roll numbers** (`KOL-01`–`KOL-48`, `SHL-01`–`SHL-50`) — no names, phone numbers, or emails.
- All records stay inside your **own browser (`localStorage`)**, with an optional local **Coordinator PIN** lock in **Settings**.

### 2. Custom 3-Month Attendance Schedule
- **January 2027 (Month 1) — Random Multi-Check**
  - Conduct **multiple spot checks daily** at random times with random students.
  - Built-in **🎲 Random Time** generator inside your configurable working window (default `09:30`–`17:00`).
  - **Smart Fair Random** mode prioritizes students checked fewest times so far in January (plus **Pure Random** and **Full Class Check** options).
  - Unselected students in a random check are **not penalized** as absent.
  - Dedicated **Jan Random Coverage** tab highlights any roll numbers with `0` checks so everyone is covered fairly.
- **February 2027 (Month 2) — Twice Daily (FN + AN)**
  - Dedicated **Morning Session (FN)** and **Afternoon Session (AN)** full-class roll calls for all 48 / 50 students.
  - Simple two-button **`P` (Present)** / **`A` (Absent)** toggles, **All Present**, and **Copy from FN** shortcuts.
- **March 2027 (Month 3) — Twice Daily (FN + AN)**
  - Same FN + AN twice-daily workflow, with the ability to add extra surprise random checks anytime.
- **Calendar History & Attendance Matrix**
  - Interactive monthly calendar showing every session conducted.
  - Color-coded Roll No × Session matrix exportable to Excel-compatible CSV.

### 3. PowerPoint Presentation (PPT) Assignment
- Track topic, due date, submission date, presentation date, status (`Not Assigned`, `Topic Assigned`, `In Progress`, `Submitted`, `Presented`, `Evaluated`, `Needs Revision`), slide URL reference, marks, and remarks.
- Bulk due-date assignment, inline status updates, and CSV export/import.

### 4. Project Work Assignment
- Track project title, industry/sector, guide code (no PII required), due/submission dates, **6 milestones** (Topic Approved, Proposal Submitted, Fieldwork Done, Draft Submitted, Final Submitted, Viva Completed), overall stage, report link, marks, and remarks.

### 5. Individual Student Activity Profile Drawer
- Click **any roll number** anywhere (or use the top search bar) to view that student's complete January random checks (exact dates & times), Feb/Mar FN/AN summaries, PPT status, Project Work milestones, and notes.
- Includes a one-click **Print** button for individual student reports.

### 6. Reports, Excel Export & Backups
- One-click **UTF-8 CSV exports** (open directly in Microsoft Excel):
  - Master Consolidated Report
  - Attendance Sessions Log
  - Attendance Matrix
  - PPT Assignments Report
  - Project Work Report
- **Full JSON Backup & Restore** to save weekly backups or move data between your office computer, laptop, or phone.

---

## How to Publish on GitHub Pages (Free, ~2 Minutes)

### Option A: Upload via GitHub Website (No Git Required)
1. Sign in to [GitHub](https://github.com) and click **New repository**.
2. Name it e.g. `afih-portal-2027` and choose **Public** (or **Private** if on GitHub Pro) → click **Create repository**.
3. Click **uploading an existing file** and drag all portal files from this folder:
   - `index.html`
   - `styles.css`
   - `topics_data.js`
   - `data.js`
   - `app.js`
   - `AFIH_2027_GIS_Dashboard_With_Gender_Pictograms.html`
   - `.nojekyll`
   - `README.md`
   *(The `.xlsx` source files do not need to be uploaded since their topics are already baked into `topics_data.js`.)*
4. Click **Commit changes**.
5. Go to **Settings** → **Pages** (left sidebar).
6. Under **Build and deployment** → **Source**, select **Deploy from a branch**.
7. Select Branch: **`main`** and Folder: **`/ (root)`** → click **Save**.
8. Wait ~1 minute. Your live portal URL will appear at:
   `https://<your-username>.github.io/afih-portal-2027/`

### Option B: Push Using Git CLI
```bash
git init
git add .
git commit -m "Initial AFIH Coordinator Portal (Jan-Mar 2027)"
git branch -M main
git remote add origin https://github.com/<your-username>/afih-portal-2027.git
git push -u origin main
```
Then enable **Settings → Pages → Deploy from a branch (`main` / root)**.

---

## Important Note on Data Storage & Backups
- Because GitHub Pages hosts static files only, your saved attendance/assignment data is stored **inside your web browser on your device**.
- **Weekly habit**: Open **Reports & Backup** → click **Export Full Backup (.json)** and save it to your OneDrive / Google Drive / USB drive.
- To open your data on another device, open the portal there and click **Restore Backup (.json)**.
- If you want to replace placeholder roll numbers (e.g., use your official institute roll format), you can import a CSV in **Reports & Backup** or add roll numbers from **Student Roster**.

---

## Optional CSV Import Formats

**Roll Numbers CSV:**
```csv
RollNo,Institute
KOL-01,KOL
SHL-01,SHL
```

**PPT Updates CSV:**
```csv
RollNo,Topic,DueDate,Status,Score,Link,Remarks
KOL-01,Noise-Induced Hearing Loss,2027-02-15,Submitted,85,https://...,Well structured
```

**Project Work Updates CSV:**
```csv
RollNo,Title,Sector,GuideCode,Status,Score,Remarks
SHL-01,Ergonomic Risk Survey,Manufacturing,G-01,In Progress,,Data collection ongoing
```
