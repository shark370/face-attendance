"""
FastAPI Backend for Face Attendance System
Provides REST API for camera control, configurable Asia/Kolkata attendance
time windows, automatic absent marking via APScheduler, holiday handling,
and thread/process-safe CSV attendance data access.
"""

from contextlib import asynccontextmanager
from datetime import date, datetime, time as dt_time
from typing import Optional
from zoneinfo import ZoneInfo
import csv
import json
import os
import signal
import subprocess
import sys
import threading
import time

from apscheduler.schedulers.background import BackgroundScheduler
from apscheduler.triggers.cron import CronTrigger
from apscheduler.triggers.interval import IntervalTrigger
from fastapi import FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

# Timezone
IST = ZoneInfo("Asia/Kolkata")

# Paths
BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CSV_PATH = os.path.join(BASE_DIR, "c_core", "attendance.csv")
LOCK_PATH = os.path.join(BASE_DIR, "c_core", "attendance.lock")
CONFIG_PATH = os.path.join(BASE_DIR, "backend", "attendance_config.json")
LABELS_PATH = os.path.join(BASE_DIR, "ml", "labels.json")
DATASET_DIR = os.path.join(BASE_DIR, "dataset")
RECOGNIZE_SCRIPT = os.path.join(BASE_DIR, "ml", "recognize.py")
ATTENDANCE_EXE = os.path.join(BASE_DIR, "c_core", "attendance.exe")

DEFAULT_CONFIG = {
    "start_time": "09:00",
    "end_time": "09:30",
    "timezone": "Asia/Kolkata",
    "non_working_weekdays": [6],  # 0=Monday .. 6=Sunday
    "holidays": [],  # List of YYYY-MM-DD strings
}

# Synchronization primitives
_csv_thread_lock = threading.RLock()
_config_lock = threading.RLock()

# Global state for camera process and events
camera_process: Optional[subprocess.Popen] = None
recent_events: list = []
last_camera_error: Optional[str] = None
scheduler: Optional[BackgroundScheduler] = None


# ---------------------------------------------------------------------------
# Models
# ---------------------------------------------------------------------------

class AttendanceRecord(BaseModel):
    date: str
    name: str
    time: str
    status: str = "Present"


class AttendanceSummary(BaseModel):
    date: str
    total_students: int
    present_count: int
    absent_count: int
    pending_count: int
    attendance_percentage: float
    is_working_day: bool
    holiday_reason: Optional[str] = None
    window_status: str
    finalized: bool
    available_dates: list[str]
    records: list[AttendanceRecord]


class AttendanceConfigUpdate(BaseModel):
    start_time: str = Field(..., pattern=r"^\d{2}:\d{2}$")
    end_time: str = Field(..., pattern=r"^\d{2}:\d{2}$")
    non_working_weekdays: list[int] = Field(default_factory=lambda: [6])
    holidays: list[str] = Field(default_factory=list)


class AttendanceConfigResponse(BaseModel):
    start_time: str
    end_time: str
    timezone: str
    non_working_weekdays: list[int]
    holidays: list[str]
    is_working_day: bool
    holiday_reason: Optional[str] = None
    window_status: str
    server_time_ist: str
    server_date_ist: str
    seconds_to_start: int
    seconds_to_end: int
    finalized_today: bool


class CameraStatus(BaseModel):
    running: bool
    message: str


class RecognitionEvent(BaseModel):
    name: str
    timestamp: str
    status: str = "Present"


# ---------------------------------------------------------------------------
# Helpers: Time, Config, Students, File Locking, CSV
# ---------------------------------------------------------------------------

def now_ist() -> datetime:
    """Return current timezone-aware datetime in Asia/Kolkata."""
    return datetime.now(IST)


def _parse_hhmm(value: str) -> dt_time:
    parts = value.strip().split(":")
    if len(parts) != 2:
        raise ValueError(f"Invalid time format '{value}'. Expected HH:MM.")
    hour, minute = int(parts[0]), int(parts[1])
    if not (0 <= hour <= 23 and 0 <= minute <= 59):
        raise ValueError(f"Invalid time value '{value}'.")
    return dt_time(hour=hour, minute=minute)


def _validate_date_str(value: str) -> str:
    datetime.strptime(value.strip(), "%Y-%m-%d")
    return value.strip()


def load_config() -> dict:
    """Load attendance configuration from disk, creating defaults if missing."""
    with _config_lock:
        if not os.path.exists(CONFIG_PATH):
            save_config(DEFAULT_CONFIG.copy())
            return DEFAULT_CONFIG.copy()
        try:
            with open(CONFIG_PATH, "r", encoding="utf-8") as f:
                data = json.load(f)
        except Exception:
            return DEFAULT_CONFIG.copy()

        cfg = DEFAULT_CONFIG.copy()
        if isinstance(data.get("start_time"), str):
            try:
                _parse_hhmm(data["start_time"])
                cfg["start_time"] = data["start_time"]
            except ValueError:
                pass
        if isinstance(data.get("end_time"), str):
            try:
                _parse_hhmm(data["end_time"])
                cfg["end_time"] = data["end_time"]
            except ValueError:
                pass
        if isinstance(data.get("non_working_weekdays"), list):
            cfg["non_working_weekdays"] = sorted({
                int(d) for d in data["non_working_weekdays"] if isinstance(d, int) and 0 <= d <= 6
            })
        if isinstance(data.get("holidays"), list):
            valid_holidays = []
            for h in data["holidays"]:
                if isinstance(h, str):
                    try:
                        valid_holidays.append(_validate_date_str(h))
                    except ValueError:
                        pass
            cfg["holidays"] = sorted(set(valid_holidays))
        cfg["timezone"] = "Asia/Kolkata"
        return cfg


def save_config(cfg: dict) -> None:
    """Atomically persist attendance configuration."""
    with _config_lock:
        os.makedirs(os.path.dirname(CONFIG_PATH), exist_ok=True)
        tmp_path = f"{CONFIG_PATH}.tmp"
        with open(tmp_path, "w", encoding="utf-8") as f:
            json.dump(cfg, f, indent=2)
            f.write("\n")
        os.replace(tmp_path, CONFIG_PATH)


def get_registered_students() -> list[str]:
    """Retrieve all registered student names from ml/labels.json (or dataset fallback)."""
    students: list[str] = []
    seen: set[str] = set()

    if os.path.exists(LABELS_PATH):
        try:
            with open(LABELS_PATH, "r", encoding="utf-8") as f:
                labels = json.load(f)
            if isinstance(labels, dict):
                # Sort by numeric label key if possible to keep stable model order
                def _key_fn(item):
                    try:
                        return (0, int(item[0]))
                    except ValueError:
                        return (1, str(item[0]))

                for _, name in sorted(labels.items(), key=_key_fn):
                    clean = str(name).strip()
                    if clean and clean not in seen:
                        seen.add(clean)
                        students.append(clean)
        except Exception:
            pass

    if not students and os.path.exists(DATASET_DIR):
        for entry in sorted(os.listdir(DATASET_DIR)):
            full = os.path.join(DATASET_DIR, entry)
            if os.path.isdir(full):
                clean = entry.strip()
                if clean and clean not in seen:
                    seen.add(clean)
                    students.append(clean)

    return students


def is_working_day(target_date: date, cfg: dict) -> tuple[bool, Optional[str]]:
    """Determine if target_date is a working day (not a holiday or non-working weekday)."""
    date_str = target_date.strftime("%Y-%m-%d")
    if date_str in cfg.get("holidays", []):
        return False, f"Holiday ({date_str})"
    if target_date.weekday() in cfg.get("non_working_weekdays", [6]):
        return False, f"Non-working day ({target_date.strftime('%A')})"
    return True, None


def get_window_state(cfg: dict, current_dt: Optional[datetime] = None) -> dict:
    """Compute current Asia/Kolkata attendance window state and countdown timers."""
    current_dt = current_dt or now_ist()
    today = current_dt.date()
    working, holiday_reason = is_working_day(today, cfg)

    start_t = _parse_hhmm(cfg["start_time"])
    end_t = _parse_hhmm(cfg["end_time"])
    start_dt = datetime.combine(today, start_t, tzinfo=IST)
    end_dt = datetime.combine(today, end_t, tzinfo=IST)

    if not working:
        status = "holiday"
        seconds_to_start = 0
        seconds_to_end = 0
    elif current_dt < start_dt:
        status = "before_window"
        seconds_to_start = max(0, int((start_dt - current_dt).total_seconds()))
        seconds_to_end = max(0, int((end_dt - current_dt).total_seconds()))
    elif current_dt < end_dt:
        status = "active"
        seconds_to_start = 0
        seconds_to_end = max(0, int((end_dt - current_dt).total_seconds()))
    else:
        status = "after_deadline"
        seconds_to_start = 0
        seconds_to_end = 0

    return {
        "is_working_day": working,
        "holiday_reason": holiday_reason,
        "window_status": status,
        "start_dt": start_dt,
        "end_dt": end_dt,
        "seconds_to_start": seconds_to_start,
        "seconds_to_end": seconds_to_end,
        "server_time_ist": current_dt.strftime("%Y-%m-%d %H:%M:%S"),
        "server_date_ist": today.strftime("%Y-%m-%d"),
    }


class _CsvLock:
    """Thread + cross-process lock shared with c_core/attendance.exe."""

    def __enter__(self):
        _csv_thread_lock.acquire()
        os.makedirs(os.path.dirname(LOCK_PATH), exist_ok=True)
        for attempt in range(500):
            try:
                fd = os.open(LOCK_PATH, os.O_CREAT | os.O_EXCL | os.O_RDWR)
                os.close(fd)
                return self
            except FileExistsError:
                # Recover stale lock older than 10 seconds
                if attempt > 0 and attempt % 100 == 0:
                    try:
                        age = time.time() - os.path.getmtime(LOCK_PATH)
                        if age > 10:
                            os.remove(LOCK_PATH)
                    except OSError:
                        pass
                time.sleep(0.01)
            except OSError:
                time.sleep(0.01)
        _csv_thread_lock.release()
        raise TimeoutError("Could not acquire attendance CSV lock")

    def __exit__(self, exc_type, exc_val, exc_tb):
        try:
            if os.path.exists(LOCK_PATH):
                os.remove(LOCK_PATH)
        except OSError:
            pass
        finally:
            _csv_thread_lock.release()


def _read_csv_records_unlocked() -> list[AttendanceRecord]:
    """Read attendance records from CSV (caller must hold _CsvLock)."""
    records: list[AttendanceRecord] = []
    if not os.path.exists(CSV_PATH):
        return records

    with open(CSV_PATH, "r", newline="", encoding="utf-8") as file:
        reader = csv.reader(file)
        for row in reader:
            cleaned = [col.strip() for col in row]
            if not cleaned or all(c == "" for c in cleaned):
                continue
            if cleaned[0].lower() == "date":
                continue
            if len(cleaned) >= 3:
                status = cleaned[3] if len(cleaned) >= 4 and cleaned[3] else "Present"
                records.append(
                    AttendanceRecord(
                        date=cleaned[0],
                        name=cleaned[1],
                        time=cleaned[2],
                        status=status,
                    )
                )
    return records


def ensure_csv_initialized() -> None:
    """Normalize CSV header to Date,Name,Time,Status while preserving all existing rows."""
    with _CsvLock():
        os.makedirs(os.path.dirname(CSV_PATH), exist_ok=True)
        if not os.path.exists(CSV_PATH) or os.path.getsize(CSV_PATH) == 0:
            with open(CSV_PATH, "w", newline="", encoding="utf-8") as f:
                writer = csv.writer(f)
                writer.writerow(["Date", "Name", "Time", "Status"])
            return

        records = _read_csv_records_unlocked()
        tmp_path = f"{CSV_PATH}.tmp"
        with open(tmp_path, "w", newline="", encoding="utf-8") as f:
            writer = csv.writer(f)
            writer.writerow(["Date", "Name", "Time", "Status"])
            for r in records:
                writer.writerow([r.date, r.name, r.time, r.status])
        os.replace(tmp_path, CSV_PATH)


def _is_today_finalized(today_str: str, records: list[AttendanceRecord], students: list[str], cfg: dict, current_dt: datetime) -> bool:
    working, _ = is_working_day(current_dt.date(), cfg)
    if not working:
        return False
    end_dt = datetime.combine(current_dt.date(), _parse_hhmm(cfg["end_time"]), tzinfo=IST)
    if current_dt < end_dt:
        return False
    if not students:
        return True
    recorded_names = {r.name for r in records if r.date == today_str and r.status in ("Present", "Absent")}
    return all(s in recorded_names for s in students)


def finalize_attendance_for_date(target_date: Optional[date] = None) -> dict:
    """Mark all unmarked registered students as Absent once the deadline has passed."""
    current_dt = now_ist()
    target_date = target_date or current_dt.date()
    target_date_str = target_date.strftime("%Y-%m-%d")
    cfg = load_config()

    working, reason = is_working_day(target_date, cfg)
    if not working:
        return {"finalized": False, "marked_absent": [], "reason": reason}

    if target_date > current_dt.date():
        return {"finalized": False, "marked_absent": [], "reason": "Target date is in the future"}

    if target_date == current_dt.date():
        end_dt = datetime.combine(target_date, _parse_hhmm(cfg["end_time"]), tzinfo=IST)
        if current_dt < end_dt:
            return {"finalized": False, "marked_absent": [], "reason": "Attendance window is still open"}

    students = get_registered_students()
    if not students:
        return {"finalized": True, "marked_absent": [], "reason": "No registered students found"}

    marked_absent: list[str] = []
    mark_time = current_dt.strftime("%H:%M:%S")

    with _CsvLock():
        if not os.path.exists(CSV_PATH) or os.path.getsize(CSV_PATH) == 0:
            with open(CSV_PATH, "w", newline="", encoding="utf-8") as f:
                csv.writer(f).writerow(["Date", "Name", "Time", "Status"])

        existing = _read_csv_records_unlocked()
        recorded_today = {
            r.name for r in existing if r.date == target_date_str and r.status in ("Present", "Absent")
        }

        missing = [s for s in students if s not in recorded_today]
        if missing:
            with open(CSV_PATH, "a", newline="", encoding="utf-8") as f:
                writer = csv.writer(f)
                for student in missing:
                    writer.writerow([target_date_str, student, mark_time, "Absent"])
                    marked_absent.append(student)

    for student in marked_absent:
        recent_events.append({"name": student, "timestamp": mark_time, "status": "Absent"})
    if len(recent_events) > 50:
        del recent_events[:-50]

    return {
        "finalized": True,
        "date": target_date_str,
        "marked_absent": marked_absent,
        "reason": "Attendance finalized" if marked_absent else "Already finalized",
    }


def _reopen_today_absent_records(today_str: str) -> int:
    """If admin extends today's deadline into the future, clear today's auto-Absent rows while keeping Present rows."""
    removed = 0
    with _CsvLock():
        if not os.path.exists(CSV_PATH):
            return 0
        records = _read_csv_records_unlocked()
        kept: list[AttendanceRecord] = []
        for r in records:
            if r.date == today_str and r.status == "Absent":
                removed += 1
            else:
                kept.append(r)
        if removed > 0:
            tmp_path = f"{CSV_PATH}.tmp"
            with open(tmp_path, "w", newline="", encoding="utf-8") as f:
                writer = csv.writer(f)
                writer.writerow(["Date", "Name", "Time", "Status"])
                for r in kept:
                    writer.writerow([r.date, r.name, r.time, r.status])
            os.replace(tmp_path, CSV_PATH)
    return removed


def _build_date_records(target_date_str: str, csv_records: list[AttendanceRecord], cfg: dict, current_dt: datetime) -> list[AttendanceRecord]:
    """Build complete attendance records for a specific date, including Pending students before finalization."""
    date_rows = [r for r in csv_records if r.date == target_date_str]
    today_str = current_dt.strftime("%Y-%m-%d")

    if target_date_str != today_str:
        return list(reversed(date_rows))

    working, _ = is_working_day(current_dt.date(), cfg)
    if not working:
        return list(reversed(date_rows))

    end_dt = datetime.combine(current_dt.date(), _parse_hhmm(cfg["end_time"]), tzinfo=IST)
    recorded_names = {r.name for r in date_rows if r.status in ("Present", "Absent")}
    students = get_registered_students()

    if current_dt < end_dt:
        # Before finalization: unrecorded registered students are Pending
        result = list(reversed(date_rows))
        for student in students:
            if student not in recorded_names:
                result.append(
                    AttendanceRecord(
                        date=target_date_str,
                        name=student,
                        time="--",
                        status="Pending",
                    )
                )
        return result

    return list(reversed(date_rows))


# ---------------------------------------------------------------------------
# APScheduler Management
# ---------------------------------------------------------------------------

def _scheduled_finalization_job() -> None:
    try:
        finalize_attendance_for_date()
    except Exception as exc:
        print(f"[Scheduler] Error finalizing attendance: {exc}", file=sys.stderr)


def _missed_deadline_guard_job() -> None:
    """Periodic idempotent check to catch missed deadlines (e.g. system sleep or clock crossing end_time)."""
    try:
        current_dt = now_ist()
        cfg = load_config()
        working, _ = is_working_day(current_dt.date(), cfg)
        if not working:
            return
        end_dt = datetime.combine(current_dt.date(), _parse_hhmm(cfg["end_time"]), tzinfo=IST)
        if current_dt >= end_dt:
            finalize_attendance_for_date(current_dt.date())
    except Exception as exc:
        print(f"[Scheduler Guard] Error: {exc}", file=sys.stderr)


def schedule_finalization_job(cfg: dict) -> None:
    """Schedule or reschedule daily automatic absent marking at cfg['end_time'] IST."""
    global scheduler
    if scheduler is None:
        return
    end_t = _parse_hhmm(cfg["end_time"])
    scheduler.add_job(
        _scheduled_finalization_job,
        trigger=CronTrigger(hour=end_t.hour, minute=end_t.minute, second=0, timezone=IST),
        id="daily_finalize_attendance",
        replace_existing=True,
        misfire_grace_time=3600,
    )


@asynccontextmanager
async def lifespan(_app: FastAPI):
    global scheduler
    ensure_csv_initialized()
    cfg = load_config()

    scheduler = BackgroundScheduler(timezone=IST)
    schedule_finalization_job(cfg)
    scheduler.add_job(
        _missed_deadline_guard_job,
        trigger=IntervalTrigger(seconds=30, timezone=IST),
        id="missed_deadline_guard",
        replace_existing=True,
    )
    scheduler.start()

    # Handle missed deadline on backend startup
    _missed_deadline_guard_job()

    try:
        yield
    finally:
        if scheduler is not None:
            scheduler.shutdown(wait=False)
            scheduler = None


# ---------------------------------------------------------------------------
# FastAPI App & Middleware
# ---------------------------------------------------------------------------

app = FastAPI(title="Face Attendance API", version="2.0.0", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173", "http://127.0.0.1:5173"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


def _drain_stream(stream, is_stderr: bool = False) -> None:
    """Drain child process stdout/stderr to prevent pipe buffer deadlock."""
    global last_camera_error
    try:
        for raw_line in iter(stream.readline, b""):
            line = raw_line.decode("utf-8", errors="replace").strip()
            if not line:
                continue
            if is_stderr:
                if "error" in line.lower() or "traceback" in line.lower() or "exception" in line.lower():
                    last_camera_error = line
            elif line.startswith("ATTENDANCE: marked "):
                parts = line.replace("ATTENDANCE: marked ", "", 1).rsplit(" at ", 1)
                if len(parts) == 2:
                    recent_events.append({"name": parts[0], "timestamp": parts[1], "status": "Present"})
                    if len(recent_events) > 50:
                        del recent_events[:-50]
            elif line.startswith("REJECTED: "):
                recent_events.append({
                    "name": "System",
                    "timestamp": now_ist().strftime("%H:%M:%S"),
                    "status": line,
                })
                if len(recent_events) > 50:
                    del recent_events[:-50]
    except Exception:
        pass
    finally:
        try:
            stream.close()
        except Exception:
            pass


# ---------------------------------------------------------------------------
# API Routes
# ---------------------------------------------------------------------------

@app.get("/")
def root():
    return {"message": "Face Attendance API", "status": "running", "timezone": "Asia/Kolkata"}


@app.get("/api/students")
def get_students():
    students = get_registered_students()
    return {"students": students, "total": len(students)}


@app.get("/api/config", response_model=AttendanceConfigResponse)
def get_config():
    cfg = load_config()
    current_dt = now_ist()
    win = get_window_state(cfg, current_dt)
    with _CsvLock():
        records = _read_csv_records_unlocked()
    students = get_registered_students()
    finalized_today = _is_today_finalized(win["server_date_ist"], records, students, cfg, current_dt)

    return AttendanceConfigResponse(
        start_time=cfg["start_time"],
        end_time=cfg["end_time"],
        timezone=cfg["timezone"],
        non_working_weekdays=cfg["non_working_weekdays"],
        holidays=cfg["holidays"],
        is_working_day=win["is_working_day"],
        holiday_reason=win["holiday_reason"],
        window_status=win["window_status"],
        server_time_ist=win["server_time_ist"],
        server_date_ist=win["server_date_ist"],
        seconds_to_start=win["seconds_to_start"],
        seconds_to_end=win["seconds_to_end"],
        finalized_today=finalized_today,
    )


@app.put("/api/config", response_model=AttendanceConfigResponse)
@app.post("/api/config", response_model=AttendanceConfigResponse)
def update_config(payload: AttendanceConfigUpdate):
    try:
        start_t = _parse_hhmm(payload.start_time)
        end_t = _parse_hhmm(payload.end_time)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))

    if start_t >= end_t:
        raise HTTPException(status_code=400, detail="Start time must be earlier than end time.")

    clean_holidays = []
    for h in payload.holidays:
        try:
            clean_holidays.append(_validate_date_str(h))
        except ValueError:
            raise HTTPException(status_code=400, detail=f"Invalid holiday date '{h}'. Use YYYY-MM-DD.")

    clean_weekdays = sorted({d for d in payload.non_working_weekdays if 0 <= d <= 6})

    new_cfg = {
        "start_time": payload.start_time,
        "end_time": payload.end_time,
        "timezone": "Asia/Kolkata",
        "non_working_weekdays": clean_weekdays,
        "holidays": sorted(set(clean_holidays)),
    }
    save_config(new_cfg)
    schedule_finalization_job(new_cfg)

    current_dt = now_ist()
    today_str = current_dt.strftime("%Y-%m-%d")
    working, _ = is_working_day(current_dt.date(), new_cfg)
    if working:
        end_dt = datetime.combine(current_dt.date(), end_t, tzinfo=IST)
        if current_dt >= end_dt:
            finalize_attendance_for_date(current_dt.date())
        else:
            _reopen_today_absent_records(today_str)

    return get_config()


@app.post("/api/attendance/finalize")
def trigger_finalize():
    return finalize_attendance_for_date()


@app.get("/api/attendance", response_model=list[AttendanceRecord])
def get_attendance(date_filter: Optional[str] = Query(default=None, alias="date")):
    """Read attendance records from CSV file, optionally filtered by YYYY-MM-DD date."""
    cfg = load_config()
    current_dt = now_ist()
    today_str = current_dt.strftime("%Y-%m-%d")

    # Ensure today's missed deadline is finalized if needed
    working, _ = is_working_day(current_dt.date(), cfg)
    if working:
        end_dt = datetime.combine(current_dt.date(), _parse_hhmm(cfg["end_time"]), tzinfo=IST)
        if current_dt >= end_dt:
            finalize_attendance_for_date(current_dt.date())

    try:
        with _CsvLock():
            records = _read_csv_records_unlocked()
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Error reading CSV: {str(e)}")

    if date_filter and date_filter.lower() != "all":
        try:
            target = _validate_date_str(date_filter)
        except ValueError:
            raise HTTPException(status_code=400, detail="Invalid date format. Use YYYY-MM-DD.")
        return _build_date_records(target, records, cfg, current_dt)

    # Return all CSV rows (newest first), plus today's Pending entries at top if window not finalized
    all_records = list(reversed(records))
    if working:
        end_dt = datetime.combine(current_dt.date(), _parse_hhmm(cfg["end_time"]), tzinfo=IST)
        if current_dt < end_dt:
            recorded_today = {
                r.name for r in records if r.date == today_str and r.status in ("Present", "Absent")
            }
            pending_rows = [
                AttendanceRecord(date=today_str, name=student, time="--", status="Pending")
                for student in get_registered_students()
                if student not in recorded_today
            ]
            return pending_rows + all_records

    return all_records


@app.get("/api/attendance/summary", response_model=AttendanceSummary)
def get_attendance_summary(date_filter: Optional[str] = Query(default=None, alias="date")):
    """Get attendance summary statistics and records for a date (defaults to today IST, or 'all')."""
    cfg = load_config()
    current_dt = now_ist()
    today_str = current_dt.strftime("%Y-%m-%d")

    working_today, _ = is_working_day(current_dt.date(), cfg)
    if working_today:
        end_dt = datetime.combine(current_dt.date(), _parse_hhmm(cfg["end_time"]), tzinfo=IST)
        if current_dt >= end_dt:
            finalize_attendance_for_date(current_dt.date())

    with _CsvLock():
        csv_records = _read_csv_records_unlocked()

    students = get_registered_students()
    total_students = len(students)
    available_dates = sorted({r.date for r in csv_records} | {today_str}, reverse=True)

    target_arg = (date_filter or today_str).strip()
    if target_arg.lower() == "all":
        all_rows = get_attendance(date_filter="all")
        present_count = sum(1 for r in all_rows if r.status == "Present")
        absent_count = sum(1 for r in all_rows if r.status == "Absent")
        pending_count = sum(1 for r in all_rows if r.status == "Pending")
        denom = present_count + absent_count
        pct = round((present_count / denom) * 100, 1) if denom > 0 else 0.0
        win = get_window_state(cfg, current_dt)
        return AttendanceSummary(
            date="all",
            total_students=total_students,
            present_count=present_count,
            absent_count=absent_count,
            pending_count=pending_count,
            attendance_percentage=pct,
            is_working_day=win["is_working_day"],
            holiday_reason=win["holiday_reason"],
            window_status=win["window_status"],
            finalized=_is_today_finalized(today_str, csv_records, students, cfg, current_dt),
            available_dates=available_dates,
            records=all_rows,
        )

    try:
        target_str = _validate_date_str(target_arg)
        target_date = datetime.strptime(target_str, "%Y-%m-%d").date()
    except ValueError:
        raise HTTPException(status_code=400, detail="Invalid date format. Use YYYY-MM-DD or 'all'.")

    date_records = _build_date_records(target_str, csv_records, cfg, current_dt)
    present_count = sum(1 for r in date_records if r.status == "Present")
    absent_count = sum(1 for r in date_records if r.status == "Absent")
    pending_count = sum(1 for r in date_records if r.status == "Pending")
    denom = max(total_students, len(date_records))
    pct = round((present_count / denom) * 100, 1) if denom > 0 else 0.0

    working_target, reason_target = is_working_day(target_date, cfg)
    if target_str == today_str:
        win = get_window_state(cfg, current_dt)
        window_status = win["window_status"]
        finalized = _is_today_finalized(today_str, csv_records, students, cfg, current_dt)
    else:
        window_status = "holiday" if not working_target else "after_deadline"
        finalized = True

    return AttendanceSummary(
        date=target_str,
        total_students=total_students,
        present_count=present_count,
        absent_count=absent_count,
        pending_count=pending_count,
        attendance_percentage=pct,
        is_working_day=working_target,
        holiday_reason=reason_target,
        window_status=window_status,
        finalized=finalized,
        available_dates=available_dates,
        records=date_records,
    )


@app.get("/api/camera/status", response_model=CameraStatus)
def get_camera_status():
    """Get current camera status."""
    global camera_process

    if camera_process is None:
        return CameraStatus(running=False, message="Camera is stopped")

    poll = camera_process.poll()
    if poll is not None:
        camera_process = None
        msg = f"Camera stopped: {last_camera_error}" if last_camera_error else "Camera stopped"
        return CameraStatus(running=False, message=msg)

    return CameraStatus(running=True, message="Camera is running")


@app.post("/api/camera/start", response_model=CameraStatus)
def start_camera():
    """Start the face recognition camera."""
    global camera_process, last_camera_error

    if camera_process is not None and camera_process.poll() is None:
        return CameraStatus(running=True, message="Camera is already running")

    last_camera_error = None
    try:
        cmd = f'"{sys.executable}" "{RECOGNIZE_SCRIPT}" | "{ATTENDANCE_EXE}"'
        if sys.platform == "win32":
            camera_process = subprocess.Popen(
                cmd,
                shell=True,
                cwd=BASE_DIR,
                stdout=subprocess.PIPE,
                stderr=subprocess.PIPE,
                creationflags=subprocess.CREATE_NEW_PROCESS_GROUP,
            )
        else:
            camera_process = subprocess.Popen(
                cmd,
                shell=True,
                cwd=BASE_DIR,
                stdout=subprocess.PIPE,
                stderr=subprocess.PIPE,
                preexec_fn=os.setsid,
            )

        if camera_process.stdout:
            threading.Thread(target=_drain_stream, args=(camera_process.stdout, False), daemon=True).start()
        if camera_process.stderr:
            threading.Thread(target=_drain_stream, args=(camera_process.stderr, True), daemon=True).start()

        cfg = load_config()
        win = get_window_state(cfg)
        if win["window_status"] == "holiday":
            msg = f"Camera started ({win['holiday_reason']} — marking disabled)"
        elif win["window_status"] == "before_window":
            msg = f"Camera started (Window opens at {cfg['start_time']} IST)"
        elif win["window_status"] == "after_deadline":
            msg = f"Camera started (Deadline {cfg['end_time']} IST passed — new marks rejected)"
        else:
            msg = "Camera started successfully"

        return CameraStatus(running=True, message=msg)

    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to start camera: {str(e)}")


@app.post("/api/camera/stop", response_model=CameraStatus)
def stop_camera():
    """Stop the face recognition camera."""
    global camera_process

    if camera_process is None:
        return CameraStatus(running=False, message="Camera is not running")

    try:
        if sys.platform == "win32":
            subprocess.run(
                f"taskkill /F /T /PID {camera_process.pid}",
                shell=True,
                capture_output=True,
            )
        else:
            os.killpg(os.getpgid(camera_process.pid), signal.SIGTERM)

        camera_process = None
        return CameraStatus(running=False, message="Camera stopped successfully")

    except Exception as e:
        camera_process = None
        return CameraStatus(running=False, message=f"Camera stopped with error: {str(e)}")


@app.get("/api/events")
def get_recent_events():
    """Get recent recognition and attendance events."""
    return recent_events[-10:]


if __name__ == "__main__":
    import uvicorn

    uvicorn.run(app, host="0.0.0.0", port=8000)
