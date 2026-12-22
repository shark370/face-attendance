# FaceAttend — Face Recognition Attendance System

An automated attendance system built with React (Vite), FastAPI, OpenCV (Haar Cascade + LBPH Face Recognizer), a C attendance core module, and CSV file storage.

**Maintained by [Nitesh Patil](https://github.com/shark370)**

FaceAttend records one check-in per student during a configurable attendance window. After the deadline, the backend marks missing students absent on working days. The dashboard shows current status, attendance history and reports.

![Python](https://img.shields.io/badge/Python-143453?style=flat-square) ![OpenCV](https://img.shields.io/badge/OpenCV-006D77?style=flat-square) ![FastAPI](https://img.shields.io/badge/FastAPI-3155A6?style=flat-square) ![React](https://img.shields.io/badge/React-534783?style=flat-square) ![C](https://img.shields.io/badge/C-7A3E16?style=flat-square)

## Interface preview

The React dashboard and attendance log use fictional student records. The demo does not use a camera or biometric data.

[View the short walkthrough (MP4)](demo.mp4) · [Open the second view](detail.png)

![FaceAttend screenshot](preview.png)

## Before you start

Clone this repository or choose **Code → Download ZIP** and extract the archive. Open the folder containing `backend`, `c_core`, `frontend` and `ml`.

This public version excludes face images, trained models, label mappings, attendance logs and executables. Build the C module, capture your own test images and train locally before starting the camera. Use consenting participants only. Keep biometric data private and review recognition errors manually. This prototype is intended for local use.

## Project structure after setup

```text
face-attendance/
├── backend/
│   ├── main.py              # FastAPI REST API + APScheduler (port 8000)
│   ├── attendance_config.json # Schedule, timezone & holiday settings
│   └── requirements.txt     # Python dependencies
├── c_core/
│   ├── attendance.c         # C attendance, time-window & lock logic
│   ├── attendance.exe       # Compiled Windows executable
│   └── attendance.csv       # Attendance records (Date,Name,Time,Status)
├── dataset/                 # Face image folders per person
├── frontend/
│   ├── package.json         # React + Vite configuration
│   ├── vite.config.js       # Dev server (port 5173) & /api proxy
│   └── src/                 # React pages & CountdownBanner component
├── ml/
│   ├── capture.py           # Capture training images from webcam
│   ├── train.py             # Train LBPH model -> model.yml & labels.json
│   ├── recognize.py         # Real-time face recognition (outputs name,confidence)
│   ├── model.yml            # Trained LBPH model
│   └── labels.json          # Label ID to person name mapping
└── .venv/                   # Python virtual environment
```

## Required Software

- **Windows 10 / 11**
- **Python 3.12** (with `venv` and `pip`)
- **Node.js (v18+ recommended; tested on v24.13.0) and npm**
- **GCC (MinGW-w64)**
- **Webcam** with Windows camera permissions enabled

---

## Installation & Setup

### 1. Python Environment Setup

From the project root (`face-attendance`):

```powershell
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r backend/requirements.txt
```

Verify OpenCV LBPH support:

```powershell
python -c "import cv2; print(cv2.__version__, hasattr(cv2, 'face'))"
```

### 2. Frontend Setup

From `face-attendance/frontend`:

```powershell
cd frontend
npm install
```

### 3. C Attendance Module

Return to the project root and build the required executable with GCC:

```powershell
cd ..
gcc c_core/attendance.c -o c_core/attendance.exe
```

---

## Running the Application

Run the backend and frontend in **two separate terminals** from the `face-attendance` root directory.

### Terminal 1 — Start FastAPI Backend (Port 8000)

```powershell

.\.venv\Scripts\python.exe -m uvicorn backend.main:app --host 127.0.0.1 --port 8000
```

- Backend API URL: `http://localhost:8000`
- API Docs (Swagger UI): `http://localhost:8000/docs`

### Terminal 2 — Start React Frontend (Port 5173)

```powershell
cd frontend
npm run dev
```

- Frontend Web App URL: `http://localhost:5173`

*(Vite automatically proxies `/api/*` requests to `http://localhost:8000`.)*

---

## Usage Guide

### Capturing Face Dataset Images (Adding a New Person)

From the project root with `.venv` active (or using `.\.venv\Scripts\python.exe`):

```powershell
.\.venv\Scripts\python.exe ml/capture.py
```

1. Enter the person's name when prompted.
2. Position your face in front of the webcam — the script auto-captures up to 30 grayscale face images (`200x200`) into `dataset/<person_name>/`.
3. Press `c` to capture manually or `q` to quit early.

### Training the Recognition Model

After adding or updating images in `dataset/`:

```powershell
.\.venv\Scripts\python.exe ml/train.py
```

This scans `dataset/<person_name>/`, trains the OpenCV LBPH recognizer, and saves `ml/model.yml` and `ml/labels.json`.

### Starting and Stopping the Camera

1. Open `http://localhost:5173/camera` in your browser.
2. Check the live **Asia/Kolkata** countdown banner (default window: `09:00` – `09:30` IST).
3. Click **Start Camera**.
   - The backend spawns `ml/recognize.py` piped into `c_core/attendance.exe`.
   - An OpenCV desktop window titled **Face Recognition** will open.
4. Position a registered face in front of the webcam during the active window.
   - When recognized (`confidence < 70`) inside the active window on a working day, `attendance.exe` writes `YYYY-MM-DD,<name>,HH:MM:SS,Present` to `c_core/attendance.csv` (once per person per day).
   - Attempts before the start time, after the deadline, or on holidays/non-working days are rejected.
5. Click **Stop Camera** in the web UI (or press `q` in the OpenCV window) to stop recognition.

### Attendance Time Management & Automatic Absent Marking

- **Configure Timings & Holidays**: On `http://localhost:5173/settings`, set **Start Time**, **End Time (Deadline)**, **Working/Non-Working Weekdays** (Sunday is off by default), and **Holiday Dates** (`Asia/Kolkata` timezone).
- **Pending vs. Present vs. Absent**:
  - Before the deadline on a working day, unmarked registered students appear as **Pending** (orange).
  - Recognized students within the window are marked **Present** (green).
  - At the configured deadline (via **APScheduler**, even if the camera is stopped) or on backend restart after a missed deadline, remaining unmarked students are automatically marked **Absent** (red).
  - On holidays and non-working days, automatic absent generation and present marking are disabled.

### Viewing & Filtering Attendance Records

- Open `http://localhost:5173/attendance` to view **Total Students**, **Present Students**, **Absent Students**, and **Attendance %**.
- Use the **Filter by Date** picker, **Today**, **All Dates**, or recorded-date quick buttons to inspect attendance for any date.
- Click **Refresh** to reload the latest records from `c_core/attendance.csv`.

---

## Common Errors & Solutions

| Error | Cause | Solution |
| --- | --- | --- |
| `AttributeError: module 'cv2' has no attribute 'face'` | Standard `opencv-python` was installed instead of `opencv-contrib-python` | Run `pip uninstall opencv-python` and `pip install opencv-contrib-python` inside `.venv` |
| `Error: Could not open webcam` | Webcam is in use by another app or camera permission is disabled | Close Zoom/Teams/other camera apps and enable Camera access in Windows **Settings > Privacy & security > Camera** |
| `Address already in use` on port `8000` or `5173` | Another process is already running on that port | Stop the existing terminal/process or find it with `netstat -ano \| findstr :8000` |
| PowerShell blocks `Activate.ps1` | Windows execution policy restriction | Run `.\.venv\Scripts\python.exe ...` directly without activating, |
| `Attendance` page shows empty even though records exist | `c_core/attendance.csv` is missing the `Date,Name,Time,Status` header row | Ensure the first line of `c_core/attendance.csv` is `Date,Name,Time,Status` |
| Person is always shown as `Unknown` | Lighting/angle differs or person is not in `dataset/` | Capture more face images with `ml/capture.py` in good lighting and re-run `ml/train.py` |
