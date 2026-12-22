/*
 * Attendance Core Module
 *
 * This C program handles attendance decision logic:
 * - Reads recognized person name from STDIN (format: name,confidence)
 * - Loads attendance schedule/holiday config from backend/attendance_config.json
 * - Enforces Asia/Kolkata (UTC+05:30) attendance time window and holiday rules
 * - Prevents duplicate attendance for the same person on the same date
 * - Uses cross-process file locking to prevent concurrent CSV write corruption
 * - Records attendance to CSV file: YYYY-MM-DD,person_name,HH:MM:SS,Present
 *
 * Compile: gcc c_core/attendance.c -o c_core/attendance.exe
 * Usage: python ml/recognize.py | c_core/attendance.exe
 */

#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <ctype.h>
#include <time.h>

#ifdef _WIN32
#include <windows.h>
#else
#include <fcntl.h>
#include <unistd.h>
#include <sys/stat.h>
#endif

#define MAX_LINE_LENGTH 512
#define MAX_NAME_LENGTH 100
#define CONFIG_BUFFER_SIZE 16384
#define IST_OFFSET_SECONDS 19800 /* Asia/Kolkata = UTC+05:30 */

#define CSV_FILE "c_core/attendance.csv"
#define LOCK_FILE "c_core/attendance.lock"
#define CONFIG_FILE "backend/attendance_config.json"

typedef struct {
    int start_minutes;
    int end_minutes;
    char start_str[32];
    char end_str[32];
    int is_working_day;
    char holiday_reason[128];
} AttendanceConfig;

/* Get current Asia/Kolkata (IST) struct tm */
void get_ist_tm(struct tm *out_tm) {
    time_t ist_now = time(NULL) + IST_OFFSET_SECONDS;
    struct tm *gm = gmtime(&ist_now);
    if (gm != NULL) {
        *out_tm = *gm;
    }
}

void format_date(const struct tm *tm_info, char *date_str, size_t size) {
    strftime(date_str, size, "%Y-%m-%d", tm_info);
}

void format_time(const struct tm *tm_info, char *time_str, size_t size) {
    strftime(time_str, size, "%H:%M:%S", tm_info);
}

/* Parse HH:MM into minutes since midnight; returns -1 on failure */
int parse_hhmm(const char *str) {
    int h = 0, m = 0;
    if (sscanf(str, "%d:%d", &h, &m) == 2 && h >= 0 && h <= 23 && m >= 0 && m <= 59) {
        return h * 60 + m;
    }
    return -1;
}

/* Extract JSON string field value for a given key */
int extract_json_string(const char *json, const char *key, char *out, size_t out_size) {
    char pattern[128];
    snprintf(pattern, sizeof(pattern), "\"%s\"", key);
    const char *p = strstr(json, pattern);
    if (!p) return 0;
    p = strchr(p + strlen(pattern), ':');
    if (!p) return 0;
    p = strchr(p, '"');
    if (!p) return 0;
    p++;
    const char *end = strchr(p, '"');
    if (!end) return 0;
    size_t len = (size_t)(end - p);
    if (len >= out_size) len = out_size - 1;
    memcpy(out, p, len);
    out[len] = '\0';
    return 1;
}

/* Check if today's Python weekday (0=Mon..6=Sun) is in non_working_weekdays array */
int is_non_working_weekday_in_json(const char *json, int py_weekday) {
    const char *p = strstr(json, "\"non_working_weekdays\"");
    if (!p) return (py_weekday == 6); /* Default Sunday non-working */
    const char *arr_start = strchr(p, '[');
    const char *arr_end = arr_start ? strchr(arr_start, ']') : NULL;
    if (!arr_start || !arr_end) return 0;

    const char *cur = arr_start + 1;
    while (cur < arr_end) {
        while (cur < arr_end && !isdigit((unsigned char)*cur)) cur++;
        if (cur >= arr_end) break;
        int day = atoi(cur);
        if (day == py_weekday) return 1;
        while (cur < arr_end && isdigit((unsigned char)*cur)) cur++;
    }
    return 0;
}

/* Check if today_date (YYYY-MM-DD) is inside holidays array */
int is_holiday_in_json(const char *json, const char *today_date) {
    const char *p = strstr(json, "\"holidays\"");
    if (!p) return 0;
    const char *arr_start = strchr(p, '[');
    const char *arr_end = arr_start ? strchr(arr_start, ']') : NULL;
    if (!arr_start || !arr_end) return 0;

    char quoted_date[32];
    snprintf(quoted_date, sizeof(quoted_date), "\"%s\"", today_date);
    const char *match = strstr(arr_start, quoted_date);
    return (match != NULL && match < arr_end);
}

/* Load schedule config from backend/attendance_config.json */
void load_attendance_config(AttendanceConfig *cfg, const struct tm *ist_tm, const char *today_date) {
    /* Defaults: 09:00 - 09:30, Sunday non-working */
    cfg->start_minutes = 9 * 60;
    cfg->end_minutes = 9 * 60 + 30;
    strcpy(cfg->start_str, "09:00");
    strcpy(cfg->end_str, "09:30");
    int py_weekday = (ist_tm->tm_wday + 6) % 7; /* 0=Mon .. 6=Sun */
    cfg->is_working_day = (py_weekday != 6);
    cfg->holiday_reason[0] = '\0';

    FILE *f = fopen(CONFIG_FILE, "r");
    if (!f) {
        if (!cfg->is_working_day) {
            strcpy(cfg->holiday_reason, "Non-working day");
        }
        return;
    }

    char buf[CONFIG_BUFFER_SIZE];
    size_t n = fread(buf, 1, sizeof(buf) - 1, f);
    buf[n] = '\0';
    fclose(f);

    char val[32];
    if (extract_json_string(buf, "start_time", val, sizeof(val))) {
        int m = parse_hhmm(val);
        if (m >= 0) {
            cfg->start_minutes = m;
            snprintf(cfg->start_str, sizeof(cfg->start_str), "%s", val);
        }
    }
    if (extract_json_string(buf, "end_time", val, sizeof(val))) {
        int m = parse_hhmm(val);
        if (m >= 0) {
            cfg->end_minutes = m;
            snprintf(cfg->end_str, sizeof(cfg->end_str), "%s", val);
        }
    }

    int non_working_wd = is_non_working_weekday_in_json(buf, py_weekday);
    int holiday_date = is_holiday_in_json(buf, today_date);
    if (holiday_date) {
        cfg->is_working_day = 0;
        snprintf(cfg->holiday_reason, sizeof(cfg->holiday_reason), "Holiday (%s)", today_date);
    } else if (non_working_wd) {
        cfg->is_working_day = 0;
        strcpy(cfg->holiday_reason, "Non-working weekday");
    } else {
        cfg->is_working_day = 1;
        cfg->holiday_reason[0] = '\0';
    }
}

/* Acquire exclusive cross-process file lock */
int acquire_lock(void) {
    for (int attempt = 0; attempt < 500; attempt++) {
#ifdef _WIN32
        HANDLE h = CreateFileA(
            LOCK_FILE,
            GENERIC_WRITE,
            0,
            NULL,
            CREATE_NEW,
            FILE_ATTRIBUTE_NORMAL,
            NULL
        );
        if (h != INVALID_HANDLE_VALUE) {
            CloseHandle(h);
            return 1;
        }
        /* Clean up stale lock older than 10 seconds */
        if (attempt > 0 && attempt % 100 == 0) {
            WIN32_FILE_ATTRIBUTE_DATA fad;
            if (GetFileAttributesExA(LOCK_FILE, GetFileExInfoStandard, &fad)) {
                FILETIME now_ft;
                GetSystemTimeAsFileTime(&now_ft);
                ULARGE_INTEGER t_file, t_now;
                t_file.LowPart = fad.ftLastWriteTime.dwLowDateTime;
                t_file.HighPart = fad.ftLastWriteTime.dwHighDateTime;
                t_now.LowPart = now_ft.dwLowDateTime;
                t_now.HighPart = now_ft.dwHighDateTime;
                if (t_now.QuadPart - t_file.QuadPart > 100000000ULL) { /* 10s in 100ns units */
                    DeleteFileA(LOCK_FILE);
                }
            }
        }
        Sleep(10);
#else
        int fd = open(LOCK_FILE, O_CREAT | O_EXCL | O_WRONLY, 0600);
        if (fd >= 0) {
            close(fd);
            return 1;
        }
        usleep(10000);
#endif
    }
    return 0;
}

void release_lock(void) {
#ifdef _WIN32
    DeleteFileA(LOCK_FILE);
#else
    unlink(LOCK_FILE);
#endif
}

/* Trim leading/trailing whitespace */
void trim_inplace(char *s) {
    char *start = s;
    while (*start && isspace((unsigned char)*start)) start++;
    if (start != s) memmove(s, start, strlen(start) + 1);
    size_t len = strlen(s);
    while (len > 0 && isspace((unsigned char)s[len - 1])) {
        s[--len] = '\0';
    }
}

/* Check if finalized attendance (Present or Absent) is already marked for this person today */
int is_already_marked(const char *name, const char *today_date) {
    FILE *file = fopen(CSV_FILE, "r");
    if (file == NULL) {
        return 0;
    }

    char line[MAX_LINE_LENGTH];
    while (fgets(line, sizeof(line), file) != NULL) {
        line[strcspn(line, "\r\n")] = '\0';
        if (strlen(line) == 0) continue;

        char file_date[32] = "";
        char file_name[MAX_NAME_LENGTH] = "";
        char file_time[32] = "";
        char file_status[32] = "Present";

        int fields = sscanf(line, "%31[^,],%99[^,],%31[^,],%31[^,]",
                            file_date, file_name, file_time, file_status);
        if (fields >= 2) {
            trim_inplace(file_date);
            trim_inplace(file_name);
            trim_inplace(file_status);
            if (strcmp(file_date, "Date") == 0) continue;
            if (strcmp(file_date, today_date) == 0 && strcmp(file_name, name) == 0) {
                if (fields < 4 || strcmp(file_status, "Pending") != 0) {
                    fclose(file);
                    return 1;
                }
            }
        }
    }

    fclose(file);
    return 0;
}

/* Mark Present attendance for a recognized person */
int mark_attendance(const char *name) {
    struct tm ist_tm;
    get_ist_tm(&ist_tm);

    char today_date[20];
    char current_time[20];
    format_date(&ist_tm, today_date, sizeof(today_date));
    format_time(&ist_tm, current_time, sizeof(current_time));

    AttendanceConfig cfg;
    load_attendance_config(&cfg, &ist_tm, today_date);

    /* 1. Reject on holidays / non-working days */
    if (!cfg.is_working_day) {
        printf("REJECTED: Today is a %s - attendance disabled\n", cfg.holiday_reason);
        fflush(stdout);
        return 0;
    }

    /* 2. Check Asia/Kolkata time window [start_time, end_time) */
    int now_seconds = ist_tm.tm_hour * 3600 + ist_tm.tm_min * 60 + ist_tm.tm_sec;
    int start_seconds = cfg.start_minutes * 60;
    int end_seconds = cfg.end_minutes * 60;

    if (now_seconds < start_seconds) {
        printf("REJECTED: Attendance window has not started yet (starts at %s IST)\n", cfg.start_str);
        fflush(stdout);
        return 0;
    }
    if (now_seconds >= end_seconds) {
        printf("REJECTED: Attendance deadline has passed (ended at %s IST)\n", cfg.end_str);
        fflush(stdout);
        return 0;
    }

    /* 3. Acquire lock before checking & writing CSV */
    if (!acquire_lock()) {
        fprintf(stderr, "Error: Could not acquire attendance lock\n");
        return -1;
    }

    if (is_already_marked(name, today_date)) {
        release_lock();
        printf("Already marked attendance for %s today\n", name);
        fflush(stdout);
        return 0;
    }

    /* Check if CSV needs header or trailing newline */
    int needs_header = 0;
    int needs_newline = 0;
    FILE *check = fopen(CSV_FILE, "rb");
    if (check == NULL) {
        needs_header = 1;
    } else {
        fseek(check, 0, SEEK_END);
        long sz = ftell(check);
        if (sz == 0) {
            needs_header = 1;
        } else {
            fseek(check, -1, SEEK_END);
            int last_ch = fgetc(check);
            if (last_ch != '\n') {
                needs_newline = 1;
            }
        }
        fclose(check);
    }

    FILE *file = fopen(CSV_FILE, "a");
    if (file == NULL) {
        release_lock();
        fprintf(stderr, "Error: Could not open %s for writing\n", CSV_FILE);
        return -1;
    }

    if (needs_header) {
        fprintf(file, "Date,Name,Time,Status\n");
    } else if (needs_newline) {
        fprintf(file, "\n");
    }
    fprintf(file, "%s,%s,%s,Present\n", today_date, name, current_time);
    fclose(file);

    release_lock();

    printf("ATTENDANCE: marked %s at %s\n", name, current_time);
    fflush(stdout);
    return 1;
}

/* Parse input line and extract name */
int parse_input(const char *line, char *name, float *confidence) {
    char temp_name[MAX_NAME_LENGTH];
    float temp_conf;

    if (sscanf(line, "%99[^,],%f", temp_name, &temp_conf) == 2) {
        trim_inplace(temp_name);
        if (strlen(temp_name) == 0) return 0;
        strcpy(name, temp_name);
        *confidence = temp_conf;
        return 1;
    }
    return 0;
}

int main(void) {
    char input_line[MAX_LINE_LENGTH];
    char name[MAX_NAME_LENGTH];
    float confidence;

    printf("Attendance system started. Waiting for input...\n");
    fflush(stdout);

    while (fgets(input_line, sizeof(input_line), stdin) != NULL) {
        input_line[strcspn(input_line, "\r\n")] = '\0';
        if (strlen(input_line) == 0) {
            continue;
        }

        if (parse_input(input_line, name, &confidence)) {
            mark_attendance(name);
        } else {
            fprintf(stderr, "Warning: Invalid input format: %s\n", input_line);
        }
    }

    printf("Attendance system stopped.\n");
    return 0;
}
