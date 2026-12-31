import os, time, random, unicodedata, base64, binascii, re
from datetime import datetime, timezone
from decimal import Decimal, InvalidOperation
from typing import Literal
import httpx, jwt
from argon2 import PasswordHasher
from fastapi import FastAPI, Depends, HTTPException, Request, Response, BackgroundTasks
from pydantic import BaseModel, EmailStr, Field, model_validator
from sqlalchemy import create_engine, select, JSON, ForeignKey, Text, DateTime
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column, Session

DB = os.getenv("DATABASE_URL", "sqlite:///dev.db").replace("postgresql://", "postgresql+psycopg://")
LOCAL = DB.startswith("sqlite")
SECRET = os.getenv("SECRET_KEY") or ("dev-only-secret-change-me-0123456789" if LOCAL else os.environ["SECRET_KEY"])
FRONT = os.getenv("FRONTEND_URL", "http://localhost:3000")
engine = create_engine(DB, pool_pre_ping=True)
ph = PasswordHasher()
ROLES = ("student", "admin", "super_admin")
STAFF_ROLES = ("admin", "super_admin")

class Base(DeclarativeBase): pass
class User(Base):
    __tablename__ = "users"
    id: Mapped[int] = mapped_column(primary_key=True)
    email: Mapped[str] = mapped_column(unique=True)
    password: Mapped[str]
    verified: Mapped[bool] = mapped_column(default=False)
    session: Mapped[int] = mapped_column(default=0)

class UserRole(Base):
    """Separate role storage keeps existing users rows and manual columns untouched."""
    __tablename__ = "user_roles"
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), primary_key=True)
    role: Mapped[str] = mapped_column(nullable=False, default="student")
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc), onupdate=lambda: datetime.now(timezone.utc), nullable=False)

class AdminAudit(Base):
    __tablename__ = "admin_audit"
    id: Mapped[int] = mapped_column(primary_key=True)
    actor: Mapped[int] = mapped_column(ForeignKey("users.id"), index=True, nullable=False)
    action: Mapped[str] = mapped_column(nullable=False)
    target_type: Mapped[str] = mapped_column(nullable=False)
    target_id: Mapped[str | None] = mapped_column(nullable=True)
    details: Mapped[dict] = mapped_column(JSON, default=dict, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc), nullable=False)

class SiteSettings(Base):
    __tablename__ = "site_settings"
    id: Mapped[int] = mapped_column(primary_key=True)
    registration_enabled: Mapped[bool] = mapped_column(default=True, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc), onupdate=lambda: datetime.now(timezone.utc), nullable=False)

class Profile(Base):
    """Detailed academic identity, kept separate from the existing users table."""
    __tablename__ = "profiles"
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), primary_key=True)
    full_name: Mapped[str] = mapped_column(nullable=False)
    class_name: Mapped[str] = mapped_column(nullable=False)
    institute: Mapped[str] = mapped_column(nullable=False)
    bio: Mapped[str] = mapped_column(Text, default="", nullable=False)
    username: Mapped[str | None] = mapped_column(unique=True, nullable=True)
    avatar: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc), nullable=False)

class Collection(Base):
    __tablename__ = "collections"
    id: Mapped[int] = mapped_column(primary_key=True)
    owner: Mapped[int] = mapped_column(ForeignKey("users.id"), index=True)
    title: Mapped[str]
    questions: Mapped[list] = mapped_column(JSON)
class Attempt(Base):
    __tablename__ = "attempts"
    id: Mapped[int] = mapped_column(primary_key=True)
    owner: Mapped[int] = mapped_column(ForeignKey("users.id"), index=True)
    title: Mapped[str]
    snapshot: Mapped[list] = mapped_column(JSON)
    answers: Mapped[dict] = mapped_column(JSON, default=dict)
    deadline: Mapped[float | None]
    result: Mapped[dict | None] = mapped_column(JSON(none_as_null=True))
Base.metadata.create_all(engine)

def db():
    with Session(engine) as s: yield s

hits: dict = {}
def limit(key, n, seconds=900):
    now = time.time()
    recent = [t for t in hits.get(key, []) if now - t < seconds]
    if len(recent) >= n: raise HTTPException(429, "Too many tries. Wait a while.")
    hits[key] = recent + [now]

def sign(data, ttl): return jwt.encode({**data, "exp": int(time.time()) + ttl}, SECRET, "HS256")
def unsign(token, kind):
    try: d = jwt.decode(token or "", SECRET, ["HS256"])
    except jwt.PyJWTError: raise HTTPException(401, "Invalid or expired session or link")
    if d.get("kind") != kind: raise HTTPException(401, "Wrong token")
    return d

def me(req: Request, s: Session = Depends(db)):
    d = unsign(req.cookies.get("session"), "session")
    u = s.get(User, d["uid"])
    if not u or u.session != d["v"]: raise HTTPException(401, "Signed out")
    return u

def role_for(u: User, s: Session):
    row = s.get(UserRole, u.id)
    # Unknown or missing role data always fails closed to student access.
    return row.role if row and row.role in ROLES else "student"

def require_admin(u: User = Depends(me), s: Session = Depends(db)):
    if role_for(u, s) not in STAFF_ROLES:
        raise HTTPException(403, "Admin access required")
    return u

def require_super_admin(u: User = Depends(me), s: Session = Depends(db)):
    if role_for(u, s) != "super_admin":
        raise HTTPException(403, "Super admin access required")
    return u

def write_audit(s: Session, actor: User, action: str, target_type: str, target_id=None, details=None):
    s.add(AdminAudit(actor=actor.id, action=action, target_type=target_type,
                     target_id=str(target_id) if target_id is not None else None,
                     details=details or {}))

class Creds(BaseModel):
    email: EmailStr
    password: str = Field(min_length=8, max_length=128)
    token: str | None = None

class ProfileInput(BaseModel):
    full_name: str = Field(min_length=1, max_length=120)
    class_name: str = Field(min_length=1, max_length=120)
    institute: str = Field(min_length=1, max_length=200)
    bio: str = Field(default="", max_length=1000)
    username: str | None = Field(default=None, max_length=30)
    avatar: str | None = Field(default=None, max_length=1_600_000)

class Registration(ProfileInput):
    email: EmailStr
    password: str = Field(min_length=8, max_length=128)
    token: str | None = None

class RoleUpdate(BaseModel):
    role: Literal["student", "admin", "super_admin"]

class SettingsUpdate(BaseModel):
    registration_enabled: bool

USERNAME_RE = re.compile(r"^[A-Za-z0-9_]{3,30}$")
AVATAR_RE = re.compile(r"^data:(image/(?:jpeg|png|webp));base64,([A-Za-z0-9+/]+={0,2})$")
AVATAR_MAX_BYTES = 1_000_000

def validate_avatar(value):
    if value is None or value == "":
        return None
    match = AVATAR_RE.fullmatch(value)
    if not match:
        raise HTTPException(422, "Avatar must be a base64 JPEG, PNG, or WebP data URL")
    try:
        raw = base64.b64decode(match.group(2), validate=True)
    except (binascii.Error, ValueError):
        raise HTTPException(422, "Avatar contains invalid base64 data")
    if not raw or len(raw) > AVATAR_MAX_BYTES:
        raise HTTPException(422, "Avatar must be smaller than 1 MB")
    mime = match.group(1)
    valid_signature = (
        (mime == "image/jpeg" and raw.startswith(b"\xff\xd8\xff"))
        or (mime == "image/png" and raw.startswith(b"\x89PNG\r\n\x1a\n"))
        or (mime == "image/webp" and raw[:4] == b"RIFF" and raw[8:12] == b"WEBP")
    )
    if not valid_signature:
        raise HTTPException(422, "Avatar file signature does not match its type")
    return value

def clean_profile(data: ProfileInput):
    values = data.model_dump(include={"full_name", "class_name", "institute", "bio", "username", "avatar"})
    for key, label in (("full_name", "Full name"), ("class_name", "Class"), ("institute", "Institute")):
        values[key] = values[key].strip()
        if not values[key]:
            raise HTTPException(422, f"{label} is required")
    values["bio"] = values["bio"].strip()
    username = (values["username"] or "").strip().lower()
    if username and not USERNAME_RE.fullmatch(username):
        raise HTTPException(422, "Username must be 3–30 letters, numbers, or underscores")
    values["username"] = username or None
    values["avatar"] = validate_avatar(values["avatar"])
    return values

def ensure_username_available(s: Session, username, user_id):
    if username and s.scalar(select(Profile).where(Profile.username == username, Profile.user_id != user_id)):
        raise HTTPException(409, "Username is already taken")

def profile_view(profile):
    if not profile:
        return None
    return {
        "full_name": profile.full_name,
        "class_name": profile.class_name,
        "institute": profile.institute,
        "bio": profile.bio or "",
        "username": profile.username,
        "avatar": profile.avatar,
        "created_at": profile.created_at.isoformat() if profile.created_at else None,
    }

def profile_payload(u: User, s: Session):
    return {"email": u.email, "role": role_for(u, s), "profile": profile_view(s.get(Profile, u.id))}

def save_profile(s: Session, u: User, data: ProfileInput):
    values = clean_profile(data)
    ensure_username_available(s, values["username"], u.id)
    profile = s.get(Profile, u.id)
    if profile is None:
        profile = Profile(user_id=u.id, **values)
        s.add(profile)
    else:
        for key, value in values.items():
            setattr(profile, key, value)
    s.commit()
    return profile

def send_link(email, link):
    key = os.getenv("BREVO_API_KEY")
    if not key:
        if LOCAL: print("VERIFY:", link, flush=True)
        return
    httpx.post("https://api.brevo.com/v3/smtp/email", headers={"api-key": key}, timeout=15, json={
        "sender": {"email": os.environ["SENDER_EMAIL"], "name": "EKJAM"}, "to": [{"email": email}],
        "subject": "Verify your EKJAM account",
        "textContent": f"Open this link and enter your password: {link}"}).raise_for_status()

app = FastAPI(title="EKJAM")

@app.post("/api/register")
def register(c: Registration, bg: BackgroundTasks, s: Session = Depends(db)):
    email = c.email.lower()
    limit("reg:" + email, 3); limit("reg:all", 50, 3600)
    u = s.scalar(select(User).where(User.email == email))
    settings = s.get(SiteSettings, 1)
    # Closing registration does not block an existing unverified user from resending verification.
    if settings and not settings.registration_enabled and (not u or u.verified):
        raise HTTPException(503, "Registration is currently disabled")
    if not u or not u.verified:
        u = u or User(email=email)
        u.password = ph.hash(c.password)
        s.add(u)
        s.flush()
        if s.get(UserRole, u.id) is None:
            s.add(UserRole(user_id=u.id, role="student"))
        save_profile(s, u, c)
        bg.add_task(send_link, email, f"{FRONT}/login?verify={sign({'uid': u.id, 'kind': 'verify'}, 3600)}")
    return {"message": "Check your email for the verification link."}

@app.post("/api/login")
def login(c: Creds, res: Response, s: Session = Depends(db)):
    email = c.email.lower(); limit("login:" + email, 10)
    u = s.scalar(select(User).where(User.email == email))
    try: ph.verify(u.password, c.password)
    except Exception: raise HTTPException(401, "Wrong email or password")
    # Verification needs the link AND the password, so a stranger's sign-up can't be activated by you.
    if c.token and unsign(c.token, "verify")["uid"] == u.id: u.verified = True; s.commit()
    if not u.verified: raise HTTPException(401, "Verify your email first (register again to resend).")
    res.set_cookie("session", sign({"uid": u.id, "v": u.session, "kind": "session"}, 604800),
        max_age=604800, httponly=True, samesite="lax", secure=FRONT.startswith("https"))
    return {"email": u.email, "role": role_for(u, s)}

@app.post("/api/logout")
def logout(res: Response, u: User = Depends(me), s: Session = Depends(db)):
    s.get(User, u.id).session += 1; s.commit(); res.delete_cookie("session")
    return {}

class Option(BaseModel):
    id: str
    text: str = Field(min_length=1)
class Question(BaseModel):
    type: Literal["mcq", "text", "numeric"]
    question: str = Field(min_length=1, max_length=5000)
    options: list[Option] = Field(default=[], max_length=10)
    answer: str = Field(min_length=1)
    accepted: list[str] = []
    tolerance: float = Field(0, ge=0)
    explanation: str = ""
    marks: float = Field(1, gt=0, le=100)
    negative_marks: float = Field(0, ge=0, le=100)
    @model_validator(mode="after")
    def check(self):
        ids = [o.id for o in self.options]
        if self.type == "mcq" and (len(ids) < 2 or len(set(ids)) != len(ids) or self.answer not in ids):
            raise ValueError("mcq needs 2+ unique option ids and an answer matching one")
        if self.type == "numeric" and number(self.answer) is None:
            raise ValueError("numeric answer is not a number")
        return self
class Import(BaseModel):
    schema_version: Literal["1.0"]
    title: str = Field(min_length=1, max_length=200)
    questions: list[Question] = Field(min_length=1, max_length=500)

def number(v):
    try: d = Decimal(v.strip())
    except InvalidOperation: return None
    return d if d.is_finite() else None
def norm(v): return " ".join(unicodedata.normalize("NFC", v).split()).casefold()

@app.post("/api/collections")
def create(data: Import, u: User = Depends(me), s: Session = Depends(db)):
    col = Collection(owner=u.id, title=data.title, questions=[q.model_dump() for q in data.questions])
    s.add(col); s.commit()
    return {"id": col.id}

@app.get("/api/leaderboard")
def leaderboard(s: Session = Depends(db)):
    """Anonymous rankings derived only from completed, server-scored attempts."""
    attempts = s.scalars(select(Attempt)).all()
    rows = {}
    for attempt in attempts:
        if not attempt.result:
            continue
        row = rows.setdefault(attempt.owner, {
            "id": attempt.owner, "name": f"Student #{attempt.owner}",
            "attempts": 0, "score": 0.0, "best": float("-inf"),
        })
        row["attempts"] += 1
        row["score"] += float(attempt.result.get("score", 0))
        row["best"] = max(row["best"], float(attempt.result.get("score", 0)))
    ranked = sorted(rows.values(), key=lambda row: (-row["best"], -row["score"], row["id"]))[:50]
    for row in ranked:
        row["score"] = round(row["score"], 2)
        row["best"] = round(row["best"], 2)
    return {"students": ranked}

@app.get("/api/me")
def current_user(u: User = Depends(me), s: Session = Depends(db)):
    return profile_payload(u, s)

@app.get("/api/profile")
def get_profile(u: User = Depends(me), s: Session = Depends(db)):
    return profile_payload(u, s)

@app.put("/api/profile")
def update_profile(data: ProfileInput, u: User = Depends(me), s: Session = Depends(db)):
    save_profile(s, u, data)
    return profile_payload(u, s)

def admin_user_view(u: User, s: Session):
    profile = s.get(Profile, u.id)
    return {
        "id": u.id,
        "email": u.email,
        "verified": u.verified,
        "role": role_for(u, s),
        "full_name": profile.full_name if profile else None,
        "class_name": profile.class_name if profile else None,
        "institute": profile.institute if profile else None,
    }

def admin_collection_view(c: Collection, s: Session, include_questions=False):
    owner = s.get(User, c.owner)
    data = {
        "id": c.id,
        "owner_id": c.owner,
        "owner_email": owner.email if owner else "Unknown user",
        "title": c.title,
        "count": len(c.questions or []),
    }
    if include_questions:
        data["questions"] = c.questions or []
    return data

def admin_audit_view(entry: AdminAudit, s: Session):
    actor = s.get(User, entry.actor)
    return {
        "id": entry.id,
        "actor_id": entry.actor,
        "actor_email": actor.email if actor else "Deleted user",
        "action": entry.action,
        "target_type": entry.target_type,
        "target_id": entry.target_id,
        "details": entry.details or {},
        "created_at": entry.created_at.isoformat() if entry.created_at else None,
    }

@app.get("/api/admin/overview")
def admin_overview(u: User = Depends(require_admin), s: Session = Depends(db)):
    users = s.scalars(select(User)).all()
    collections = s.scalars(select(Collection)).all()
    attempts = s.scalars(select(Attempt)).all()
    roles = {role: sum(role_for(user, s) == role for user in users) for role in ROLES}
    return {"counts": {
        "users": len(users),
        "verified_users": sum(user.verified for user in users),
        "collections": len(collections),
        "attempts": len(attempts),
        "completed_attempts": sum(attempt.result is not None for attempt in attempts),
    }, "roles": roles}

@app.get("/api/admin/users")
def admin_users(u: User = Depends(require_admin), s: Session = Depends(db)):
    users = s.scalars(select(User).order_by(User.id)).all()
    return {"users": [admin_user_view(user, s) for user in users]}

@app.get("/api/admin/users/{user_id}/profile")
def admin_user_profile(user_id: int, u: User = Depends(require_admin), s: Session = Depends(db)):
    target = s.get(User, user_id)
    if not target:
        raise HTTPException(404, "User not found")
    return {"user": admin_user_view(target, s), "profile": profile_view(s.get(Profile, target.id))}

@app.put("/api/admin/users/{user_id}/profile")
def admin_update_user_profile(user_id: int, data: ProfileInput, u: User = Depends(require_admin), s: Session = Depends(db)):
    target = s.get(User, user_id)
    if not target:
        raise HTTPException(404, "User not found")
    write_audit(s, u, "user.profile_updated", "user", target.id,
                {"full_name": data.full_name.strip(), "class_name": data.class_name.strip(), "institute": data.institute.strip()})
    profile = save_profile(s, target, data)
    return {"user": admin_user_view(target, s), "profile": profile_view(profile)}

@app.post("/api/admin/users/{user_id}/session")
def admin_revoke_user_session(user_id: int, u: User = Depends(require_admin), s: Session = Depends(db)):
    target = s.get(User, user_id)
    if not target:
        raise HTTPException(404, "User not found")
    if target.id == u.id:
        raise HTTPException(409, "Use Sign out for your own session")
    target.session += 1
    write_audit(s, u, "user.session_revoked", "user", target.id, {})
    s.commit()
    return {}

@app.patch("/api/admin/users/{user_id}/role")
def change_user_role(user_id: int, data: RoleUpdate, u: User = Depends(require_super_admin), s: Session = Depends(db)):
    target = s.get(User, user_id)
    if not target:
        raise HTTPException(404, "User not found")
    if data.role in STAFF_ROLES and not target.verified:
        raise HTTPException(409, "Verify the user before granting staff access")
    previous = role_for(target, s)
    if previous == "super_admin" and data.role != "super_admin":
        super_admins = s.scalars(select(UserRole).where(UserRole.role == "super_admin")).all()
        if len(super_admins) <= 1:
            raise HTTPException(409, "Keep at least one super admin")
    if previous != data.role:
        row = s.get(UserRole, target.id)
        if row is None:
            row = UserRole(user_id=target.id, role=data.role)
            s.add(row)
        else:
            row.role = data.role
            row.updated_at = datetime.now(timezone.utc)
        write_audit(s, u, "user.role_changed", "user", target.id, {"from": previous, "to": data.role})
        s.commit()
    return admin_user_view(target, s)

@app.get("/api/admin/collections")
def admin_collections(u: User = Depends(require_admin), s: Session = Depends(db)):
    collections = s.scalars(select(Collection).order_by(Collection.id.desc())).all()
    return {"collections": [admin_collection_view(collection, s) for collection in collections]}

@app.get("/api/admin/collections/{collection_id}")
def admin_collection_detail(collection_id: int, u: User = Depends(require_admin), s: Session = Depends(db)):
    collection = s.get(Collection, collection_id)
    if not collection:
        raise HTTPException(404, "Collection not found")
    return admin_collection_view(collection, s, include_questions=True)

@app.put("/api/admin/collections/{collection_id}")
def admin_update_collection(collection_id: int, data: Import, u: User = Depends(require_admin), s: Session = Depends(db)):
    collection = s.get(Collection, collection_id)
    if not collection:
        raise HTTPException(404, "Collection not found")
    write_audit(s, u, "collection.updated", "collection", collection.id,
                {"previous_title": collection.title, "title": data.title, "question_count": len(data.questions)})
    collection.title = data.title
    collection.questions = [question.model_dump() for question in data.questions]
    s.commit()
    return admin_collection_view(collection, s, include_questions=True)

@app.delete("/api/admin/collections/{collection_id}")
def admin_delete_collection(collection_id: int, u: User = Depends(require_admin), s: Session = Depends(db)):
    collection = s.get(Collection, collection_id)
    if not collection:
        raise HTTPException(404, "Collection not found")
    write_audit(s, u, "collection.deleted", "collection", collection.id,
                {"title": collection.title, "question_count": len(collection.questions or [])})
    s.delete(collection)
    s.commit()
    return {}

@app.get("/api/admin/attempts")
def admin_attempts(u: User = Depends(require_admin), s: Session = Depends(db)):
    attempts = s.scalars(select(Attempt).order_by(Attempt.id.desc())).all()
    rows = []
    for attempt in attempts:
        owner = s.get(User, attempt.owner)
        rows.append({
            "id": attempt.id,
            "owner_id": attempt.owner,
            "owner_email": owner.email if owner else "Unknown user",
            "title": attempt.title,
            "completed": attempt.result is not None,
            "score": attempt.result.get("score") if attempt.result else None,
        })
    return {"attempts": rows}

@app.delete("/api/admin/attempts/{attempt_id}")
def admin_delete_attempt(attempt_id: int, u: User = Depends(require_admin), s: Session = Depends(db)):
    attempt = s.get(Attempt, attempt_id)
    if not attempt:
        raise HTTPException(404, "Attempt not found")
    write_audit(s, u, "attempt.deleted", "attempt", attempt.id,
                {"title": attempt.title, "owner_id": attempt.owner})
    s.delete(attempt)
    s.commit()
    return {}

@app.get("/api/admin/settings")
def admin_settings(u: User = Depends(require_admin), s: Session = Depends(db)):
    settings = s.get(SiteSettings, 1)
    return {"registration_enabled": settings.registration_enabled if settings else True}

@app.put("/api/admin/settings")
def admin_update_settings(data: SettingsUpdate, u: User = Depends(require_admin), s: Session = Depends(db)):
    settings = s.get(SiteSettings, 1)
    previous = settings.registration_enabled if settings else True
    if settings is None:
        settings = SiteSettings(id=1, registration_enabled=data.registration_enabled)
        s.add(settings)
    else:
        settings.registration_enabled = data.registration_enabled
        settings.updated_at = datetime.now(timezone.utc)
    write_audit(s, u, "settings.updated", "settings", "platform",
                {"registration_enabled": {"from": previous, "to": data.registration_enabled}})
    s.commit()
    return {"registration_enabled": settings.registration_enabled}

@app.get("/api/admin/audit")
def admin_audit(u: User = Depends(require_admin), s: Session = Depends(db)):
    entries = s.scalars(select(AdminAudit).order_by(AdminAudit.id.desc()).limit(100)).all()
    return {"audit": [admin_audit_view(entry, s) for entry in entries]}

@app.get("/api/stats")
def stats(s: Session = Depends(db)):
    """Aggregate platform counts without exposing user or examination content."""
    collections = s.scalars(select(Collection)).all()
    attempts = s.scalars(select(Attempt)).all()
    students = s.scalars(select(User).where(User.verified == True)).all()  # noqa: E712
    return {
        "examinations": len(collections),
        "questions": sum(len(c.questions or []) for c in collections),
        "students": len(students),
        "attempts": sum(a.result is not None for a in attempts),
    }

@app.get("/api/home")
def home(u: User = Depends(me), s: Session = Depends(db)):
    cols = s.scalars(select(Collection).where(Collection.owner == u.id)).all()
    atts = s.scalars(select(Attempt).where(Attempt.owner == u.id).order_by(Attempt.id.desc()).limit(20)).all()
    return {"collections": [{"id": c.id, "title": c.title, "count": len(c.questions)} for c in cols],
            "attempts": [{"id": a.id, "title": a.title, "score": a.result and a.result["score"]} for a in atts]}

def score(a):
    total, rows = Decimal(0), []
    for i, q in enumerate(a.snapshot):
        given = a.answers.get(str(i), "").strip()
        if not given: status, got = "unanswered", Decimal(0)
        else:
            if q["type"] == "mcq": ok = given == q["answer"]
            elif q["type"] == "text": ok = norm(given) in [norm(x) for x in [q["answer"], *q["accepted"]]]
            else:
                n = number(given)
                ok = n is not None and abs(n - number(q["answer"])) <= Decimal(str(q["tolerance"]))
            status = "correct" if ok else "incorrect"
            got = Decimal(str(q["marks"])) if ok else -Decimal(str(q["negative_marks"]))
        total += got
        rows.append({"status": status, "marks": float(got)})
    return {"score": float(total), "max": sum(q["marks"] for q in a.snapshot), "rows": rows}

def load(id, u, s):
    a = s.get(Attempt, id, with_for_update=True)
    if not a or a.owner != u.id: raise HTTPException(404, "Not found")
    # The server deadline is authoritative: late answers cannot be changed or scored.
    if not a.result and a.deadline is not None and time.time() >= a.deadline:
        a.result = score(a); s.commit()
    return a

def view(a):
    hidden = () if a.result else ("answer", "accepted", "explanation", "tolerance")
    return {"id": a.id, "title": a.title, "answers": a.answers, "result": a.result,
            "remaining": None if a.deadline is None else max(0, a.deadline - time.time()),
            "questions": [{k: v for k, v in q.items() if k not in hidden} for q in a.snapshot]}

class Start(BaseModel):
    collection_id: int
    count: int = Field(0, ge=0)
    minutes: int = Field(0, ge=0, le=600)
    shuffle: bool = True

@app.post("/api/attempts")
def start(c: Start, u: User = Depends(me), s: Session = Depends(db)):
    col = s.get(Collection, c.collection_id)
    if not col or col.owner != u.id: raise HTTPException(404, "Not found")
    qs = [dict(q) for q in col.questions]
    if c.shuffle:
        random.shuffle(qs)
        for q in qs: q["options"] = random.sample(q["options"], len(q["options"]))
    a = Attempt(owner=u.id, title=col.title, snapshot=qs[:c.count or len(qs)], answers={},
                deadline=time.time() + c.minutes * 60 if c.minutes else None)
    s.add(a); s.commit()
    return view(a)

@app.get("/api/attempts/{id}")
def get(id: int, u: User = Depends(me), s: Session = Depends(db)):
    return view(load(id, u, s))

class Answer(BaseModel):
    index: int = Field(ge=0)
    value: str = Field(max_length=500)

@app.put("/api/attempts/{id}/answer")
def answer(id: int, b: Answer, u: User = Depends(me), s: Session = Depends(db)):
    a = load(id, u, s)
    if a.result or b.index >= len(a.snapshot): raise HTTPException(409, "Attempt is closed")
    a.answers = {**a.answers, str(b.index): b.value}; s.commit()
    return {}

@app.post("/api/attempts/{id}/submit")
def submit(id: int, u: User = Depends(me), s: Session = Depends(db)):
    a = load(id, u, s)
    if not a.result: a.result = score(a); s.commit()
    return view(a)
