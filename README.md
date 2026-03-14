# EduVerse Backend API

A **Node.js + Express** REST API that powers all EduVerse features using the **Firebase Admin SDK**. It mirrors every Firestore operation the frontend makes — adding server-side validation, role-based access control, and security.

---

## Prerequisites

| Tool | Version |
|---|---|
| Node.js | ≥ 18.x |
| npm | ≥ 9.x |
| Firebase project | With Auth (Email/Password) + Firestore enabled |

---

## Setup

### 1. Install dependencies
```bash
cd EduVerse/backend
npm install
```

### 2. Get a Firebase service account key
1. Go to [Firebase Console](https://console.firebase.google.com) → your project
2. **Project Settings** → **Service accounts** tab
3. Click **Generate new private key** → download `serviceAccountKey.json`
4. Place the file inside `EduVerse/backend/` *(already in `.gitignore`!)*

### 3. Configure environment
```bash
cp .env.example .env
```
Edit `.env` — the defaults work if `serviceAccountKey.json` is present:
```
PORT=5000
GOOGLE_APPLICATION_CREDENTIALS=./serviceAccountKey.json
ALLOWED_ORIGINS=http://localhost:3000,http://127.0.0.1:5500
```

### 4. Start the server
```bash
# Development (auto-restarts on save)
npm run dev

# Production
npm start
```

Server starts at `http://localhost:5000`. Confirm with:
```
GET http://localhost:5000/api/health
```

---

## Deploy Firestore Rules & Indexes

Deploy the security rules and composite indexes to your Firebase project:

```bash
# Install Firebase CLI (once)
npm install -g firebase-tools
firebase login

# From the EduVerse/backend/ folder:
firebase deploy --only firestore:rules --project YOUR_PROJECT_ID
firebase deploy --only firestore:indexes --project YOUR_PROJECT_ID
```

---

## API Reference

All endpoints are prefixed with `/api`. Protected endpoints require:
```
Authorization: Bearer <Firebase ID token>
```

### 🔑 Auth  `/api/auth`

| Method | Endpoint | Auth | Body | Description |
|---|---|---|---|---|
| `POST` | `/register` | ❌ | `{name, email, password, role, course?, yearOfStudy?, subject?}` | Register student or teacher |
| `POST` | `/login` | ❌ | `{idToken}` | Verify Firebase ID token, return profile |
| `GET` | `/me` | ✅ | — | Get current user's Firestore profile |

### 👤 Users  `/api/users`

| Method | Endpoint | Auth | Description |
|---|---|---|---|
| `GET` | `/:uid` | ✅ | Get user profile (own or teacher viewing student) |
| `PATCH` | `/:uid` | ✅ | Update own profile (`name`, `course`, `yearOfStudy`, `subject`) |

### 🏫 Classrooms  `/api/classrooms`

| Method | Endpoint | Auth | Role | Description |
|---|---|---|---|---|
| `POST` | `/` | ✅ | Teacher | Create classroom; returns `joinCode` |
| `GET` | `/` | ✅ | Any | List teacher's classrooms (`?teacherId=`) |
| `GET` | `/code/:joinCode` | ✅ | Any | Find classroom by 6-char code |
| `GET` | `/:id` | ✅ | Any | Get single classroom |
| `PATCH` | `/:id` | ✅ | Owner teacher | Update `subject / topic / schedule / active` |
| `DELETE` | `/:id` | ✅ | Owner teacher | Delete classroom |

### 📋 Enrollments  `/api/enrollments`

| Method | Endpoint | Auth | Role | Description |
|---|---|---|---|---|
| `POST` | `/` | ✅ | Student | Enroll in classroom (idempotent) — Body: `{classroomId}` |
| `GET` | `/` | ✅ | Any | Query: `?classroomId=` or `?studentId=` |

### ✅ Attendance  `/api/attendance`

| Method | Endpoint | Auth | Role | Description |
|---|---|---|---|---|
| `POST` | `/` | ✅ | Student | Log today's attendance (idempotent) — Body: `{classroomId?}` |
| `GET` | `/` | ✅ | Any | Query: `?studentId=`, `?classroomId=`, `?date=YYYY-MM-DD` |

### 📖 Syllabus  `/api/syllabus`

| Method | Endpoint | Auth | Role | Description |
|---|---|---|---|---|
| `POST` | `/` | ✅ | Teacher | Add topic — Body: `{topic, classroomId?}` |
| `GET` | `/` | ✅ | Any | List topics (`?teacherId=`) ordered by `order` |
| `PATCH` | `/:id` | ✅ | Owner teacher | Toggle `done`, update `topic` text |
| `DELETE` | `/:id` | ✅ | Owner teacher | Delete topic |

### 📅 Exams  `/api/exams`

| Method | Endpoint | Auth | Role | Description |
|---|---|---|---|---|
| `POST` | `/` | ✅ | Teacher | Schedule exam — Body: `{subject, date: YYYY-MM-DD, syllabus?}` |
| `GET` | `/` | ✅ | Any | List exams (`?teacherId=`) ordered by date |
| `DELETE` | `/:id` | ✅ | Owner teacher | Remove exam |

### 💬 Messages  `/api/messages`

| Method | Endpoint | Auth | Description |
|---|---|---|---|
| `POST` | `/` | ✅ | Send message — Body: `{classroomId, message}` |
| `GET` | `/` | ✅ | Paginated fetch — `?classroomId=&limit=30` (max 100) |
| `DELETE` | `/:id` | ✅ | Delete — own message or classroom teacher only |

---

## Firestore Data Schema

```
users/{uid}
  name, email, role, course?, yearOfStudy?, subject?,
  attendanceCount, totalClasses, createdAt, lastLoginAt

classrooms/{id}
  subject, topic, schedule, teacherId, teacherName,
  joinCode (6-char), active, createdAt

enrollments/{id}
  studentId, studentName, course, classroomId, joinCode, joinedAt

attendance/{uid_date_classroomId}
  studentId, studentName, course, classroomId, date, status, loginTime

syllabus/{id}
  teacherId, classroomId?, topic, done, order, createdAt

exams/{id}
  teacherId, subject, date (YYYY-MM-DD), syllabus, createdAt

messages/{id}
  classroomId, senderId, senderName, role, message, timestamp
```

---

## Project Structure

```
backend/
├── server.js               ← Express entry point (port 5000)
├── package.json
├── .env.example            ← Copy → .env
├── serviceAccountKey.json  ← YOUR key goes here (gitignored)
├── firestore.rules         ← Deploy to Firebase
├── firestore.indexes.json  ← Deploy to Firebase
├── middleware/
│   ├── auth.js             ← verifyToken (Firebase ID token check)
│   └── role.js             ← requireRole('student'|'teacher')
└── routes/
    ├── auth.js
    ├── users.js
    ├── classrooms.js
    ├── enrollments.js
    ├── attendance.js
    ├── syllabus.js
    ├── exams.js
    └── messages.js
```

---

## Security Notes

- **Never commit** `serviceAccountKey.json` or `.env` to version control
- Add both to `.gitignore` (template below)
- The `firestore.rules` file prevents unauthenticated reads/writes directly from the browser
- ID tokens expire after 1 hour; the client SDK auto-refreshes them

### Recommended `.gitignore` additions
```
backend/.env
backend/serviceAccountKey.json
backend/node_modules/
```
