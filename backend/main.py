import os, time, random, unicodedata, base64, binascii, re, json, logging, secrets, uuid, threading, hashlib
from contextlib import asynccontextmanager, suppress
from datetime import datetime, timezone, timedelta
from decimal import Decimal, DecimalException, InvalidOperation, localcontext
from typing import Literal
from threading import Lock
from urllib.parse import urlencode

import httpx, jwt
from argon2 import PasswordHasher
from fastapi import FastAPI, Depends, HTTPException, Request, Response, Query
from fastapi.responses import RedirectResponse
from pydantic import BaseModel, EmailStr, Field, field_validator, model_validator
from sqlalchemy import create_engine, select, func, cast, JSON, ForeignKey, Text, DateTime, Boolean, Integer, Float, String, UniqueConstraint, or_
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column, Session

APP_VERSION = os.getenv("APP_VERSION", "2.0.0")
LOGGER = logging.getLogger("ekjam")
if not LOGGER.handlers:
    handler = logging.StreamHandler()
    handler.setFormatter(logging.Formatter("%(asctime)s %(levelname)s %(name)s %(message)s"))
    LOGGER.addHandler(handler)
LOGGER.setLevel(os.getenv("LOG_LEVEL", "INFO").upper())

DB = os.getenv("DATABASE_URL", "sqlite:///dev.db").replace("postgresql://", "postgresql+psycopg://")
PRODUCTION = os.getenv("APP_ENV", "").strip().lower() in {"production", "prod"}
LOCAL = DB.startswith("sqlite") and not PRODUCTION
SECRET_VALUE = os.getenv("SECRET_KEY")
if not SECRET_VALUE and not LOCAL:
    raise RuntimeError("SECRET_KEY must be set outside local development")
SECRET = SECRET_VALUE or "dev-only-secret-change-me-0123456789"
FRONT = os.getenv("FRONTEND_URL", "http://localhost:3000").rstrip("/")
if not LOCAL and not os.getenv("FRONTEND_URL"):
    raise RuntimeError("FRONTEND_URL must be set to the public HTTPS frontend URL")
if FRONT.startswith("http://") and not LOCAL:
    raise RuntimeError("FRONTEND_URL must use HTTPS in production")
engine_options = {"pool_pre_ping": True}
if not DB.startswith("sqlite"):
    engine_options.update(pool_size=int(os.getenv("DB_POOL_SIZE", "5")), max_overflow=int(os.getenv("DB_MAX_OVERFLOW", "10")))
engine = create_engine(DB, **engine_options)
ph = PasswordHasher()
ROLES = ("student", "teacher", "admin", "super_admin")
STAFF_ROLES = ("teacher", "admin", "super_admin")
ADMIN_ROLES = ("admin", "super_admin")
DeliveryMode = Literal["classic", "sequential", "batch", "one_and_all"]
TimingMode = Literal["none", "batch", "question"]
AnswerMode = Literal["editable", "lock_on_submit", "lock_on_answer"]
FeedbackMode = Literal["immediate", "final"]
QuestionOrder = Literal["serial", "random"]
OptionOrder = Literal["original", "random"]
API_PUBLIC_URL = os.getenv("API_PUBLIC_URL", FRONT).rstrip("/")
GOOGLE_CLIENT_ID = os.getenv("GOOGLE_CLIENT_ID", "")
GOOGLE_CLIENT_SECRET = os.getenv("GOOGLE_CLIENT_SECRET", "")
# Use the frontend's same-origin /api rewrite. A cookie set by a callback on
# the Render API host would not be sent to the Vercel frontend after redirect.
GOOGLE_REDIRECT_URI = os.getenv("GOOGLE_REDIRECT_URI") or f"{FRONT}/api/auth/google/callback"
S3_BUCKET = os.getenv("S3_BUCKET", "")
S3_PUBLIC_URL = os.getenv("S3_PUBLIC_URL", "").rstrip("/")
SCHEDULER_INTERVAL = max(5, int(os.getenv("EXPIRY_SWEEP_SECONDS", "30")))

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
    maintenance_mode: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    leaderboard_enabled: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    public_profiles_enabled: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    support_email: Mapped[str | None] = mapped_column(String(320), nullable=True)
    site_name: Mapped[str] = mapped_column(String(120), default="EKJAM", nullable=False)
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
    public_visible: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    show_institute: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    show_class: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    show_bio: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc), nullable=False)

class Collection(Base):
    __tablename__ = "collections"
    id: Mapped[int] = mapped_column(primary_key=True)
    owner: Mapped[int] = mapped_column(ForeignKey("users.id"), index=True)
    title: Mapped[str]
    questions: Mapped[list] = mapped_column(JSON)
    visibility: Mapped[str] = mapped_column(String(20), default="private", nullable=False)
    subject: Mapped[str] = mapped_column(String(120), default="General", nullable=False)
    description: Mapped[str] = mapped_column(Text, default="", nullable=False)
    difficulty: Mapped[str] = mapped_column(String(40), default="Intermediate", nullable=False)
    duration_minutes: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    # Flexible delivery, timing, feedback, and scoring defaults for each exam.
    # Existing collections have an empty object and retain legacy behavior.
    exam_config: Mapped[dict] = mapped_column(JSON, default=dict, nullable=False)
    is_template: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    published: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    is_competition: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    starts_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    ends_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc), nullable=False)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc), onupdate=lambda: datetime.now(timezone.utc), nullable=False)

class ContributionBatch(Base):
    """One uploaded JSON file, reviewed and published as a single unit."""
    __tablename__ = "contribution_batches"
    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    owner: Mapped[int] = mapped_column(ForeignKey("users.id"), index=True, nullable=False)
    status: Mapped[str] = mapped_column(String(20), default="pending", index=True, nullable=False)
    question_count: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    review_note: Mapped[str] = mapped_column(Text, default="", nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc), nullable=False)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc), onupdate=lambda: datetime.now(timezone.utc), nullable=False)


class QuestionBankEntry(Base):
    """Public practice questions and community submissions awaiting review."""
    __tablename__ = "question_bank_entries"
    id: Mapped[int] = mapped_column(primary_key=True)
    exam: Mapped[str] = mapped_column(String(160), index=True, nullable=False)
    year: Mapped[int | None] = mapped_column(Integer, index=True, nullable=True)
    subject: Mapped[str] = mapped_column(String(120), default="General", index=True, nullable=False)
    topic: Mapped[str] = mapped_column(String(160), default="General", index=True, nullable=False)
    sub_topic: Mapped[str | None] = mapped_column(String(300), nullable=True)
    question: Mapped[str] = mapped_column(Text, nullable=False)
    options: Mapped[list] = mapped_column(JSON, nullable=False)
    answer: Mapped[str] = mapped_column(String(500), default="", nullable=False)
    explanation: Mapped[str] = mapped_column(Text, default="", nullable=False)
    reference: Mapped[str | None] = mapped_column(String(300), nullable=True)
    question_kind: Mapped[str] = mapped_column(String(60), default="mcq", nullable=False)
    status: Mapped[str] = mapped_column(String(20), default="pending", index=True, nullable=False)
    source: Mapped[str] = mapped_column(String(100), default="community", nullable=False)
    source_row: Mapped[int | None] = mapped_column(Integer, nullable=True)
    contributor: Mapped[int | None] = mapped_column(ForeignKey("users.id"), nullable=True)
    batch_id: Mapped[str | None] = mapped_column(String(36), ForeignKey("contribution_batches.id"), nullable=True, index=True)
    review_note: Mapped[str] = mapped_column(Text, default="", nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc), nullable=False)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc), onupdate=lambda: datetime.now(timezone.utc), nullable=False)
    __table_args__ = (UniqueConstraint("source", "source_row", name="uq_question_bank_source_row"),)


class Attempt(Base):
    __tablename__ = "attempts"
    id: Mapped[int] = mapped_column(primary_key=True)
    owner: Mapped[int] = mapped_column(ForeignKey("users.id"), index=True)
    collection_id: Mapped[int | None] = mapped_column(ForeignKey("collections.id"), nullable=True, index=True)
    title: Mapped[str]
    snapshot: Mapped[list] = mapped_column(JSON)
    answers: Mapped[dict] = mapped_column(JSON, default=dict)
    deadline: Mapped[float | None]
    result: Mapped[dict | None] = mapped_column(JSON(none_as_null=True))
    # The resolved configuration and server-side progress are snapshotted at
    # start so later collection edits cannot change an active attempt.
    exam_config: Mapped[dict] = mapped_column(JSON, default=dict, nullable=False)
    progress: Mapped[dict] = mapped_column(JSON, default=dict, nullable=False)
    started_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc), nullable=False)
    completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    duration_seconds: Mapped[float | None] = mapped_column(Float, nullable=True)


class OAuthAccount(Base):
    __tablename__ = "oauth_accounts"
    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), index=True, nullable=False)
    provider: Mapped[str] = mapped_column(String(30), nullable=False)
    provider_user_id: Mapped[str] = mapped_column(String(255), nullable=False)
    email: Mapped[str] = mapped_column(nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc), nullable=False)
    __table_args__ = (UniqueConstraint("provider", "provider_user_id", name="uq_oauth_provider_identity"),)


class PasswordReset(Base):
    __tablename__ = "password_resets"
    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), index=True, nullable=False)
    token_hash: Mapped[str] = mapped_column(String(64), unique=True, index=True, nullable=False)
    expires_at: Mapped[float] = mapped_column(Float, nullable=False)
    used_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc), nullable=False)


class RateLimit(Base):
    """Database-backed fixed-window counters shared by every API worker."""
    __tablename__ = "rate_limits"
    key: Mapped[str] = mapped_column(String(255), primary_key=True)
    window_start: Mapped[float] = mapped_column(Float, nullable=False)
    count: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    updated_at: Mapped[float] = mapped_column(Float, nullable=False)


class StoredObject(Base):
    __tablename__ = "stored_objects"
    id: Mapped[int] = mapped_column(primary_key=True)
    owner: Mapped[int] = mapped_column(ForeignKey("users.id"), index=True, nullable=False)
    key: Mapped[str] = mapped_column(String(500), unique=True, index=True, nullable=False)
    content_type: Mapped[str] = mapped_column(String(100), nullable=False)
    size: Mapped[int] = mapped_column(Integer, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc), nullable=False)


class CompetitionRegistration(Base):
    __tablename__ = "competition_registrations"
    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), index=True, nullable=False)
    collection_id: Mapped[int] = mapped_column(ForeignKey("collections.id"), index=True, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc), nullable=False)
    __table_args__ = (UniqueConstraint("user_id", "collection_id", name="uq_competition_registration"),)
# The bootstrap command sets this guard so inspecting/promoting a Neon account
# can never create or alter tables as a side effect of importing the app.
if os.getenv("EKJAM_SKIP_CREATE_ALL") != "1" and (LOCAL or os.getenv("EKJAM_AUTO_CREATE") == "1"):
    # Local development may bootstrap SQLite automatically. Production must
    # run the versioned Alembic migration instead of creating schema implicitly.
    Base.metadata.create_all(engine)

def db():
    with Session(engine) as s: yield s

hits: dict = {}
hits_lock = Lock()
hits_cleaned_at = 0.0


def limit(key, n, seconds=900):
    """Apply a fixed-window limit shared by all workers in production.

    Local development keeps the original in-memory behavior for fast tests.
    Production uses the rate_limits table, so restarts and multiple Render
    workers cannot independently reset an attacker's allowance.
    """
    global hits_cleaned_at
    now = time.time()
    if LOCAL:
        with hits_lock:
            if now - hits_cleaned_at > 60:
                for existing_key in list(hits):
                    recent = [t for t in hits[existing_key] if now - t < 3600]
                    if recent:
                        hits[existing_key] = recent
                    else:
                        del hits[existing_key]
                hits_cleaned_at = now
            recent = [t for t in hits.get(key, []) if now - t < seconds]
            if len(recent) >= n:
                raise HTTPException(429, "Too many tries. Wait a while.")
            hits[key] = recent + [now]
        return

    window_start = int(now // seconds) * seconds
    with hits_lock, Session(engine) as s:
        row = s.get(RateLimit, key, with_for_update=True)
        if row is None or row.window_start != window_start:
            if row is not None:
                s.delete(row)
                s.flush()
            row = RateLimit(key=key, window_start=window_start, count=0, updated_at=now)
            s.add(row)
            try:
                s.commit()
            except IntegrityError:
                # Another worker inserted the same key first.
                s.rollback()
                row = s.get(RateLimit, key, with_for_update=True)
            else:
                s.refresh(row)
        if row is None:
            raise HTTPException(503, "Rate limiting is temporarily unavailable")
        if row.count >= n:
            raise HTTPException(429, "Too many tries. Wait a while.")
        row.count += 1
        row.updated_at = now
        s.commit()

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
    # A role row alone is not enough: verification can be revoked or repaired
    # outside the role editor, and staff access must fail closed in that case.
    if not u.verified or role_for(u, s) not in ADMIN_ROLES:
        raise HTTPException(403, "Admin access required")
    return u


def require_teacher(u: User = Depends(me), s: Session = Depends(db)):
    if not u.verified or role_for(u, s) not in STAFF_ROLES:
        raise HTTPException(403, "Teacher access required")
    return u


def require_super_admin(u: User = Depends(me), s: Session = Depends(db)):
    if not u.verified or role_for(u, s) != "super_admin":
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
    public_visible: bool = False
    show_institute: bool = True
    show_class: bool = True
    show_bio: bool = True

class Registration(ProfileInput):
    email: EmailStr
    password: str = Field(min_length=8, max_length=128)
    token: str | None = None

class RoleUpdate(BaseModel):
    role: Literal["student", "teacher", "admin", "super_admin"]

class SettingsUpdate(BaseModel):
    registration_enabled: bool | None = None
    maintenance_mode: bool | None = None
    leaderboard_enabled: bool | None = None
    public_profiles_enabled: bool | None = None
    support_email: EmailStr | None = None
    site_name: str | None = Field(default=None, min_length=1, max_length=120)

    @field_validator("site_name")
    @classmethod
    def clean_site_name(cls, value):
        if value is None:
            return value
        value = value.strip()
        if not value:
            raise ValueError("Site name cannot be blank")
        return value


class PasswordResetRequest(BaseModel):
    email: EmailStr

class PasswordResetConfirm(BaseModel):
    token: str = Field(min_length=20, max_length=2000)
    password: str = Field(min_length=8, max_length=128)

class AvatarUpload(BaseModel):
    data_url: str = Field(min_length=1, max_length=1_600_000)

USERNAME_RE = re.compile(r"^[A-Za-z0-9_]{3,30}$")
AVATAR_RE = re.compile(r"^data:(image/(?:jpeg|png|webp));base64,([A-Za-z0-9+/]+={0,2})$")
AVATAR_MAX_BYTES = 1_000_000

def validate_avatar(value):
    if value is None or value == "":
        return None
    if isinstance(value, str) and value.startswith("https://"):
        public_url = S3_PUBLIC_URL.rstrip("/")
        if public_url and value.startswith(public_url + "/"):
            return value
        raise HTTPException(422, "Avatar URL must belong to the configured object storage bucket")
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


def storage_configured():
    return bool(S3_BUCKET and S3_PUBLIC_URL and os.getenv("S3_ACCESS_KEY_ID") and os.getenv("S3_SECRET_ACCESS_KEY"))


def store_avatar(data_url, user, session):
    """Persist an avatar in S3-compatible storage, or retain the local data URL."""
    if not data_url.startswith("data:") or not S3_BUCKET:
        return data_url
    if not storage_configured():
        raise HTTPException(503, "Avatar object storage is not fully configured")
    match = AVATAR_RE.fullmatch(data_url)
    if not match:
        raise HTTPException(422, "Invalid avatar data")
    raw = base64.b64decode(match.group(2), validate=True)
    mime = match.group(1)
    extension = {"image/jpeg": "jpg", "image/png": "png", "image/webp": "webp"}[mime]
    key = f"avatars/{user.id}/{uuid.uuid4().hex}.{extension}"
    try:
        import boto3
        client = boto3.client(
            "s3", endpoint_url=os.getenv("S3_ENDPOINT_URL") or None,
            aws_access_key_id=os.getenv("S3_ACCESS_KEY_ID"),
            aws_secret_access_key=os.getenv("S3_SECRET_ACCESS_KEY"),
            region_name=os.getenv("S3_REGION") or None,
        )
        client.put_object(Bucket=S3_BUCKET, Key=key, Body=raw, ContentType=mime,
                          CacheControl="public, max-age=31536000, immutable")
    except Exception as exc:
        raise HTTPException(503, "The avatar could not be stored. Please try again.") from exc
    session.add(StoredObject(owner=user.id, key=key, content_type=mime, size=len(raw)))
    return f"{S3_PUBLIC_URL.rstrip('/')}/{key}"


def clean_profile(data: ProfileInput):
    values = data.model_dump(include={"full_name", "class_name", "institute", "bio", "username", "avatar", "public_visible", "show_institute", "show_class", "show_bio"})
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
    if username and s.scalar(select(Profile).where(
        func.lower(Profile.username) == username, Profile.user_id != user_id
    )):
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
        "public_visible": bool(profile.public_visible),
        "show_institute": bool(profile.show_institute),
        "show_class": bool(profile.show_class),
        "show_bio": bool(profile.show_bio),
        "created_at": profile.created_at.isoformat() if profile.created_at else None,
    }

def profile_payload(u: User, s: Session):
    role = role_for(u, s)
    if not u.verified and role in STAFF_ROLES:
        role = "student"
    return {"email": u.email, "role": role, "profile": profile_view(s.get(Profile, u.id))}

def save_profile(s: Session, u: User, data: ProfileInput):
    values = clean_profile(data)
    profile = s.get(Profile, u.id)
    supplied = data.model_fields_set
    if profile is not None:
        # Older admin/profile clients may omit optional fields. Preserve those
        # values instead of accidentally clearing privacy or avatar settings.
        for key in ("bio", "username", "avatar", "public_visible", "show_institute", "show_class", "show_bio"):
            if key not in supplied:
                values[key] = getattr(profile, key)
    # Only upload a newly supplied/changed avatar. Re-saving an unrelated
    # profile field must not create another object or re-upload an old data URL.
    previous_avatar = profile.avatar if profile is not None else None
    if values["avatar"] and values["avatar"] != previous_avatar:
        values["avatar"] = store_avatar(values["avatar"], u, s)
    ensure_username_available(s, values["username"], u.id)
    if profile is None:
        profile = Profile(user_id=u.id, **values)
        s.add(profile)
    else:
        for key, value in values.items():
            setattr(profile, key, value)
    try:
        s.commit()
    except IntegrityError:
        s.rollback()
        # The unique constraint is the final guard against concurrent username
        # claims; other database failures must remain visible to the caller.
        if values["username"] and s.scalar(select(Profile).where(
            func.lower(Profile.username) == values["username"], Profile.user_id != u.id
        )):
            raise HTTPException(409, "Username is already taken")
        raise
    return profile

def send_email(email, subject, text, local_label="EMAIL"):
    """Send a transactional email without logging credentials or message bodies."""
    key = os.getenv("BREVO_API_KEY")
    if not key:
        if LOCAL:
            print(f"{local_label}:", text, flush=True)
            return
        raise RuntimeError("BREVO_API_KEY is not configured")
    sender = os.getenv("SENDER_EMAIL")
    if not sender:
        raise RuntimeError("SENDER_EMAIL is not configured")
    last_error = None
    for attempt in range(2):
        try:
            response = httpx.post("https://api.brevo.com/v3/smtp/email", headers={"api-key": key}, timeout=15, json={
                "sender": {"email": sender, "name": os.getenv("SITE_NAME", "EKJAM")},
                "to": [{"email": email}], "subject": subject, "textContent": text,
            })
            if response.status_code >= 500 or response.status_code == 429:
                if attempt == 0:
                    time.sleep(0.4)
                    continue
            response.raise_for_status()
            return
        except httpx.HTTPError as exc:
            last_error = exc
            if attempt == 0:
                time.sleep(0.4)
    raise RuntimeError("The email provider could not deliver the message") from last_error


def send_link(email, link):
    send_email(email, "Verify your EKJAM account", f"Open this link and enter your password: {link}", "VERIFY")


def send_reset_link(email, link):
    send_email(email, "Reset your EKJAM password", f"Use this link to choose a new password: {link}", "RESET")


@asynccontextmanager
async def lifespan(_app):
    """Run proactive expiry without relying on an in-memory timer for correctness."""
    if not PRODUCTION or os.getenv("EKJAM_SCHEDULER_DISABLED") == "1":
        yield
        return
    stop = threading.Event()

    def sweep():
        while not stop.wait(SCHEDULER_INTERVAL):
            try:
                with Session(engine) as session:
                    changed = finalize_expired(session)
                if changed:
                    LOGGER.info("finalized_expired_attempts=%s", changed)
            except Exception:
                LOGGER.exception("expiry_sweep_failed")

    worker = threading.Thread(target=sweep, name="ekjam-expiry", daemon=True)
    worker.start()
    try:
        yield
    finally:
        stop.set()
        worker.join(timeout=5)


app = FastAPI(
    title="EKJAM",
    version=APP_VERSION,
    lifespan=lifespan,
    docs_url="/docs" if LOCAL else None,
    redoc_url="/redoc" if LOCAL else None,
    openapi_url="/openapi.json" if LOCAL else None,
)


@app.middleware("http")
async def request_security_and_observability(request: Request, call_next):
    request_id = request.headers.get("X-Request-ID") or str(uuid.uuid4())
    started = time.perf_counter()
    if PRODUCTION and request.method in {"POST", "PUT", "PATCH", "DELETE"} and request.cookies.get("session"):
        origin = request.headers.get("Origin")
        if origin and origin.rstrip("/") != FRONT:
            return Response(status_code=403, content="Cross-origin request blocked")
    if PRODUCTION and request.url.path.startswith("/api/") and request.url.path not in {
        "/api/health", "/api/login", "/api/auth/google/start", "/api/auth/google/callback", "/api/admin/settings"
    }:
        with Session(engine) as session:
            settings = session.get(SiteSettings, 1)
        if settings and settings.maintenance_mode:
            return Response(content='{"detail":"EKJAM is temporarily under maintenance"}', status_code=503,
                            media_type="application/json")
    response = await call_next(request)
    response.headers["X-Request-ID"] = request_id
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["Referrer-Policy"] = "no-referrer"
    LOGGER.info("request method=%s path=%s status=%s duration_ms=%.1f request_id=%s",
                request.method, request.url.path, response.status_code,
                (time.perf_counter() - started) * 1000, request_id)
    return response


def email_configuration_valid():
    return bool(os.getenv("BREVO_API_KEY") and os.getenv("SENDER_EMAIL"))


@app.post("/api/register")
def register(c: Registration, s: Session = Depends(db)):
    email = c.email.lower()
    limit("reg:" + email, 3); limit("reg:all", 50, 3600)
    u = s.scalar(select(User).where(User.email == email))
    settings = s.get(SiteSettings, 1)
    # Closing registration does not block an existing unverified user from resending verification.
    if settings and not settings.registration_enabled and (not u or u.verified):
        raise HTTPException(503, "Registration is currently disabled")
    needs_verification = not u or not u.verified
    if needs_verification and not LOCAL and not email_configuration_valid():
        raise HTTPException(503, "Email verification is not configured. Please contact support.")
    if needs_verification:
        u = u or User(email=email)
        u.password = ph.hash(c.password)
        s.add(u)
        s.flush()
        if s.get(UserRole, u.id) is None:
            s.add(UserRole(user_id=u.id, role="student"))
        save_profile(s, u, c)
        link = f"{FRONT}/login?verify={sign({'uid': u.id, 'kind': 'verify'}, 3600)}"
        try:
            # Send before reporting success. If delivery fails, the unverified
            # account remains available for the existing resend workflow.
            send_link(email, link)
        except RuntimeError as exc:
            raise HTTPException(503, "Your account was saved, but the verification email could not be sent. Register again to retry.") from exc
    return {"message": "Check your email for the verification link."}

@app.post("/api/login")
def login(c: Creds, res: Response, s: Session = Depends(db)):
    email = c.email.lower(); limit("login:" + email, 10)
    u = s.scalar(select(User).where(User.email == email))
    if u is None:
        raise HTTPException(401, "Wrong email or password")
    try: ph.verify(u.password, c.password)
    except Exception: raise HTTPException(401, "Wrong email or password")
    # Verification needs the link AND the password, so a stranger's sign-up can't be activated by you.
    if c.token:
        token_data = unsign(c.token, "verify")
        if token_data.get("uid") != u.id:
            raise HTTPException(401, "Verification link does not belong to this account")
        u.verified = True
        s.commit()
    if not u.verified: raise HTTPException(401, "Verify your email first (register again to resend).")
    u.session = (u.session or 0) + 1
    s.commit()
    set_session_cookie(res, u)
    return {"email": u.email, "role": role_for(u, s)}

@app.post("/api/logout")
def logout(res: Response, u: User = Depends(me), s: Session = Depends(db)):
    s.get(User, u.id).session += 1; s.commit(); res.delete_cookie("session", path="/")
    return {}

# Numeric answers are deliberately bounded. Besides making imports predictable,
# this prevents decimal overflow and pathological exponent arithmetic during
# scoring, including rows written by older versions of the API.
NUMERIC_MAX_DIGITS = 100
NUMERIC_MAX_EXPONENT = 100


def number(v):
    if not isinstance(v, str):
        return None
    try:
        d = Decimal(v.strip())
    except (InvalidOperation, ValueError, TypeError):
        return None
    if not d.is_finite():
        return None
    try:
        parts = d.as_tuple()
        if (len(parts.digits) > NUMERIC_MAX_DIGITS
                or abs(parts.exponent) > NUMERIC_MAX_EXPONENT
                or abs(d.adjusted()) > NUMERIC_MAX_EXPONENT):
            return None
    except (InvalidOperation, ValueError, TypeError):
        return None
    return d


def norm(v): return " ".join(unicodedata.normalize("NFC", v).split()).casefold()


class Option(BaseModel):
    id: str = Field(min_length=1, max_length=100)
    text: str = Field(min_length=1, max_length=1000)

    @field_validator("id", "text")
    @classmethod
    def clean_required(cls, value):
        value = value.strip()
        if not value:
            raise ValueError("Option id and text are required")
        return value


class Question(BaseModel):
    type: Literal["mcq", "text", "numeric"]
    question: str = Field(min_length=1, max_length=5000)
    options: list[Option] = Field(default_factory=list, max_length=10)
    answer: str = Field(min_length=1, max_length=500)
    accepted: list[str] = Field(default_factory=list)
    tolerance: float = Field(0, ge=0, allow_inf_nan=False)
    explanation: str = Field(default="", max_length=5000)
    reference: str | None = Field(default=None, max_length=200)
    # Optional per-question overrides; exam-level defaults still apply when
    # these are omitted. Time is expressed in seconds for precise timers.
    time_seconds: int | None = Field(default=None, ge=1, le=3600)
    answer_mode: AnswerMode | None = None
    topic: str = Field(default="General", min_length=1, max_length=120)
    marks: float = Field(1, gt=0, le=100, allow_inf_nan=False)
    negative_marks: float = Field(0, ge=0, le=100, allow_inf_nan=False)

    @field_validator("question", "answer")
    @classmethod
    def clean_required(cls, value):
        value = value.strip()
        if not value:
            raise ValueError("Question and answer are required")
        return value

    @field_validator("accepted")
    @classmethod
    def clean_accepted(cls, values):
        cleaned = [value.strip() for value in values]
        if any(not value or len(value) > 500 for value in cleaned):
            raise ValueError("Accepted answers must be non-empty and at most 500 characters")
        return cleaned

    @field_validator("explanation")
    @classmethod
    def clean_explanation(cls, value):
        return value.strip()

    @field_validator("reference")
    @classmethod
    def clean_reference(cls, value):
        if value is None:
            return None
        value = value.strip()
        return value or None

    @field_validator("topic")
    @classmethod
    def clean_topic(cls, value):
        value = value.strip()
        if not value:
            raise ValueError("Topic is required")
        return value

    @model_validator(mode="after")
    def check(self):
        ids = [option.id for option in self.options]
        if self.type == "mcq" and (len(ids) < 2 or len(set(ids)) != len(ids) or self.answer not in ids):
            raise ValueError("mcq needs 2+ unique option ids and an answer matching one")
        if self.type == "numeric" and number(self.answer) is None:
            raise ValueError("numeric answer is not a supported finite number")
        return self


class ExamConfig(BaseModel):
    """Creator-controlled behavior for one examination attempt.

    ``classic`` is retained for old collections: one question at a time with
    navigation and one final submission. New exams can choose sequential
    per-question submission, a batch page, or ``one_and_all`` with two
    interactive views in one fixed attempt.
    """

    mode: DeliveryMode = "classic"
    timing: TimingMode = "none"
    batch_minutes: int = Field(default=0, ge=0, le=600)
    question_seconds: int = Field(default=60, ge=1, le=3600)
    question_order: QuestionOrder = "serial"
    option_order: OptionOrder = "original"
    count: int = Field(default=0, ge=0)
    answer_mode: AnswerMode = "editable"
    feedback: FeedbackMode = "final"
    negative_marking: bool = True


class Import(BaseModel):
    schema_version: Literal["1.0"]
    title: str = Field(min_length=1, max_length=200)
    questions: list[Question] = Field(min_length=1, max_length=500)
    subject: str = Field(default="General", min_length=1, max_length=120)
    description: str = Field(default="", max_length=5000)
    difficulty: Literal["Foundation", "Intermediate", "Advanced", "Challenging"] = "Intermediate"
    visibility: Literal["private", "public"] = "private"
    exam_config: ExamConfig | None = None
    published: bool = False
    is_template: bool = False
    is_competition: bool = False
    duration_minutes: int = Field(default=0, ge=0, le=600)
    starts_at: datetime | None = None
    ends_at: datetime | None = None

    @model_validator(mode="after")
    def check_schedule(self):
        if self.starts_at and self.ends_at and self.ends_at <= self.starts_at:
            raise ValueError("Competition end must be after its start")
        if self.is_competition and not self.starts_at:
            raise ValueError("Competitions require a start time")
        return self

    @field_validator("title", "subject")
    @classmethod
    def clean_title(cls, value):
        value = value.strip()
        if not value:
            raise ValueError("Collection title and subject are required")
        return value

    @field_validator("description")
    @classmethod
    def clean_description(cls, value):
        return value.strip()

class ContributionInput(BaseModel):
    exam: str = Field(min_length=1, max_length=160)
    year: int = Field(ge=1900, le=2100)
    subject: str = Field(min_length=1, max_length=120)
    topic: str = Field(min_length=1, max_length=160)
    sub_topic: str = Field(default="", max_length=300)
    question: Question

    @field_validator("exam", "subject", "topic", "sub_topic")
    @classmethod
    def clean_contribution_metadata(cls, value):
        return value.strip()

    @model_validator(mode="after")
    def check_contribution(self):
        if self.question.type != "mcq":
            raise ValueError("Community contributions currently accept MCQ questions")
        if not self.exam or not self.subject or not self.topic:
            raise ValueError("Exam, subject, and topic are required")
        return self


class BulkContributionInput(BaseModel):
    questions: list[ContributionInput] = Field(min_length=1, max_length=5000)


class ContributionReview(BaseModel):
    action: Literal["approve", "reject"]
    review_note: str = Field(default="", max_length=1000)

    @field_validator("review_note")
    @classmethod
    def clean_review_note(cls, value):
        return value.strip()


def can_publish(u: User, s: Session):
    # Role rows are not sufficient when verification has been revoked.
    return u.verified and role_for(u, s) in STAFF_ROLES


def collection_metadata(data: Import):
    published = data.published or data.visibility == "public" or data.is_competition
    return {
        "subject": data.subject,
        "description": data.description,
        "difficulty": data.difficulty,
        "visibility": "public" if published else data.visibility,
        "published": published,
        "is_template": data.is_template,
        "is_competition": data.is_competition,
        "duration_minutes": data.duration_minutes,
        "exam_config": data.exam_config.model_dump() if data.exam_config is not None else {},
        "starts_at": data.starts_at,
        "ends_at": data.ends_at,
    }


@app.post("/api/collections")
def create(data: Import, u: User = Depends(me), s: Session = Depends(db)):
    metadata = collection_metadata(data)
    if (metadata["published"] or metadata["is_template"] or metadata["is_competition"]) and not can_publish(u, s):
        raise HTTPException(403, "Teacher access is required to publish content")
    col = Collection(owner=u.id, title=data.title, questions=[q.model_dump() for q in data.questions], **metadata)
    s.add(col)
    s.commit()
    return {"id": col.id}

def collection_question_count_expression():
    if engine.dialect.name == "sqlite":
        return func.json_array_length(Collection.questions)
    if engine.dialect.name == "postgresql":
        return func.jsonb_array_length(cast(Collection.questions, JSONB))
    return None


def collection_question_total(s: Session):
    """Count JSON questions without hydrating every collection row."""
    count_expression = collection_question_count_expression()
    if count_expression is not None:
        return s.scalar(select(func.coalesce(func.sum(count_expression), 0))) or 0
    return sum(len(questions or []) for questions in s.scalars(select(Collection.questions)).all())


def attempt_score_expression():
    if engine.dialect.name == "sqlite":
        return func.json_extract(Attempt.result, "$.score")
    if engine.dialect.name == "postgresql":
        return Attempt.result["score"].as_float()
    return None


@app.get("/api/leaderboard")
def leaderboard(period: str = "all", collection_id: int | None = None, s: Session = Depends(db)):
    """Anonymous rankings derived only from completed, server-scored attempts."""
    settings = s.get(SiteSettings, 1)
    if settings and not settings.leaderboard_enabled:
        return {"students": []}
    if period not in {"all", "weekly", "monthly"}:
        raise HTTPException(422, "Period must be all, weekly, or monthly")
    finalize_expired(s)
    conditions = [Attempt.result.is_not(None)]
    if collection_id is not None:
        conditions.append(Attempt.collection_id == collection_id)
    if period != "all":
        cutoff = datetime.now(timezone.utc) - timedelta(days=7 if period == "weekly" else 30)
        conditions.append(Attempt.completed_at >= cutoff)
    score_expression = attempt_score_expression()
    if score_expression is not None and period == "all" and collection_id is None:
        score_value = func.coalesce(score_expression, 0)
        rows = s.execute(
            select(Attempt.owner, func.count(Attempt.id), func.sum(score_value), func.max(score_value))
            .where(*conditions).group_by(Attempt.owner)
            .order_by(func.max(score_value).desc(), func.sum(score_value).desc(), Attempt.owner)
            .limit(50)
        ).all()
        ranked = [{
            "id": owner, "name": f"Student #{owner}", "attempts": attempts,
            "score": float(score or 0), "best": float(best or 0),
        } for owner, attempts, score, best in rows]
    else:
        attempts = s.scalars(select(Attempt).where(*conditions)).all()
        rows_by_owner = {}
        for attempt in attempts:
            row = rows_by_owner.setdefault(attempt.owner, {
                "id": attempt.owner, "name": f"Student #{attempt.owner}",
                "attempts": 0, "score": 0.0, "best": float("-inf"),
            })
            value = float((attempt.result or {}).get("score") or 0)
            row["attempts"] += 1
            row["score"] += value
            row["best"] = max(row["best"], value)
        ranked = sorted(rows_by_owner.values(), key=lambda row: (-row["best"], -row["score"], row["id"]))[:50]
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

_UNSET = object()


def pagination_metadata(total, page, page_size):
    return {"page": page, "page_size": page_size, "total": total,
            "pages": max(1, (total + page_size - 1) // page_size)}


def admin_user_view(u: User, s: Session, profile=_UNSET, role=None):
    if profile is _UNSET:
        profile = s.get(Profile, u.id)
    if role is None:
        role = role_for(u, s)
    return {
        "id": u.id,
        "email": u.email,
        "verified": u.verified,
        "role": role,
        "full_name": profile.full_name if profile else None,
        "class_name": profile.class_name if profile else None,
        "institute": profile.institute if profile else None,
    }


def admin_collection_view(c: Collection, s: Session, include_questions=False, owner=_UNSET):
    if owner is _UNSET:
        owner = s.get(User, c.owner)
    data = {
        "id": c.id,
        "owner_id": c.owner,
        "owner_email": owner.email if owner else "Unknown user",
        "title": c.title,
        "count": len(c.questions or []),
        "subject": c.subject,
        "description": c.description,
        "difficulty": c.difficulty,
        "duration_minutes": c.duration_minutes,
        "visibility": c.visibility,
        "exam_config": c.exam_config or {},
        "published": c.published,
        "is_template": c.is_template,
        "is_competition": c.is_competition,
        "starts_at": c.starts_at.isoformat() if c.starts_at else None,
        "ends_at": c.ends_at.isoformat() if c.ends_at else None,
    }
    if include_questions:
        data["questions"] = c.questions or []
    return data

def admin_audit_view(entry: AdminAudit, s: Session, actor=_UNSET):
    if actor is _UNSET:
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
    finalize_expired(s)
    users = s.execute(select(User.id, User.verified)).all()
    role_rows = s.scalars(select(UserRole)).all()
    roles_by_user = {row.user_id: row.role for row in role_rows}
    roles = {role: 0 for role in ROLES}
    for user_id, _verified in users:
        role = roles_by_user.get(user_id, "student")
        roles[role if role in ROLES else "student"] += 1
    return {"counts": {
        "users": len(users),
        "verified_users": sum(bool(verified) for _user_id, verified in users),
        "collections": s.scalar(select(func.count(Collection.id))) or 0,
        "attempts": s.scalar(select(func.count(Attempt.id))) or 0,
        "completed_attempts": s.scalar(select(func.count(Attempt.id)).where(Attempt.result.is_not(None))) or 0,
    }, "roles": roles}

@app.get("/api/admin/users")
def admin_users(page: int = Query(1, ge=1), page_size: int = Query(100, ge=1, le=200), q: str = "",
                u: User = Depends(require_admin), s: Session = Depends(db)):
    conditions = []
    if q.strip():
        conditions.append(User.email.ilike(f"%{q.strip()}%"))
    total = s.scalar(select(func.count(User.id)).where(*conditions)) or 0
    users = s.scalars(select(User).where(*conditions).order_by(User.id)
                      .offset((page - 1) * page_size).limit(page_size)).all()
    user_ids = [user.id for user in users]
    profiles = {profile.user_id: profile for profile in s.scalars(
        select(Profile).where(Profile.user_id.in_(user_ids))
    ).all()} if user_ids else {}
    role_rows = s.scalars(select(UserRole).where(UserRole.user_id.in_(user_ids))).all() if user_ids else []
    roles = {row.user_id: row.role if row.role in ROLES else "student" for row in role_rows}
    return {"users": [admin_user_view(
        user, s, profile=profiles.get(user.id), role=roles.get(user.id, "student")
    ) for user in users], "pagination": pagination_metadata(total, page, page_size)}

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

role_change_lock = Lock()


@app.patch("/api/admin/users/{user_id}/role")
def change_user_role(user_id: int, data: RoleUpdate, u: User = Depends(require_super_admin), s: Session = Depends(db)):
    # SQLite ignores SELECT FOR UPDATE, so serialize the check-and-write in
    # this process as well as using row locks on PostgreSQL.
    with role_change_lock:
        return update_user_role(user_id, data, u, s)


def update_user_role(user_id: int, data: RoleUpdate, u: User, s: Session):
    target = s.get(User, user_id)
    if not target:
        raise HTTPException(404, "User not found")
    if data.role in STAFF_ROLES and not target.verified:
        raise HTTPException(409, "Verify the user before granting staff access")
    previous = role_for(target, s)
    if previous == "super_admin" and data.role != "super_admin":
        super_admins = s.scalars(select(UserRole).where(UserRole.role == "super_admin").order_by(UserRole.user_id).with_for_update()).all()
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
def admin_collections(page: int = Query(1, ge=1), page_size: int = Query(100, ge=1, le=200), q: str = "",
                      u: User = Depends(require_admin), s: Session = Depends(db)):
    conditions = [Collection.title.ilike(f"%{q.strip()}%")] if q.strip() else []
    total = s.scalar(select(func.count(Collection.id)).where(*conditions)) or 0
    count_expression = collection_question_count_expression()
    if count_expression is not None:
        rows = s.execute(select(
            Collection.id, Collection.owner, Collection.title, func.coalesce(count_expression, 0)
        ).where(*conditions).order_by(Collection.id.desc())
          .offset((page - 1) * page_size).limit(page_size)).all()
        collections = [{"id": row.id, "owner_id": row.owner, "title": row.title, "count": row[3]} for row in rows]
    else:
        stored = s.scalars(select(Collection).where(*conditions).order_by(Collection.id.desc())
                           .offset((page - 1) * page_size).limit(page_size)).all()
        collections = [admin_collection_view(collection, s) for collection in stored]
    owner_ids = list({collection["owner_id"] for collection in collections})
    owners = {owner.id: owner for owner in s.scalars(
        select(User).where(User.id.in_(owner_ids))
    ).all()} if owner_ids else {}
    return {"collections": [{
        **collection,
        "owner_email": owners[collection["owner_id"]].email if collection["owner_id"] in owners else "Unknown user",
    } for collection in collections], "pagination": pagination_metadata(total, page, page_size)}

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
    supplied = data.model_dump(exclude_unset=True)
    for key in ("subject", "description", "difficulty", "visibility", "published", "is_template", "is_competition", "duration_minutes", "exam_config", "starts_at", "ends_at"):
        if key in supplied:
            if key == "exam_config" and supplied[key] is None:
                continue
            setattr(collection, key, supplied[key])
    if collection.published:
        collection.visibility = "public"
    collection.updated_at = datetime.now(timezone.utc)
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
def admin_attempts(page: int = Query(1, ge=1), page_size: int = Query(100, ge=1, le=200), q: str = "",
                   u: User = Depends(require_admin), s: Session = Depends(db)):
    finalize_expired(s)
    conditions = [Attempt.title.ilike(f"%{q.strip()}%")] if q.strip() else []
    total = s.scalar(select(func.count(Attempt.id)).where(*conditions)) or 0
    score_expression = attempt_score_expression()
    if score_expression is not None:
        attempt_rows = s.execute(select(
            Attempt.id, Attempt.owner, Attempt.title, Attempt.result.is_not(None), score_expression
        ).where(*conditions).order_by(Attempt.id.desc())
          .offset((page - 1) * page_size).limit(page_size)).all()
        attempts = [{
            "id": row.id, "owner_id": row.owner, "title": row.title,
            "completed": bool(row[3]), "score": float(row[4]) if row[3] and row[4] is not None else None,
        } for row in attempt_rows]
    else:
        stored_attempts = s.scalars(select(Attempt).where(*conditions).order_by(Attempt.id.desc())
                                    .offset((page - 1) * page_size).limit(page_size)).all()
        attempts = [{
            "id": attempt.id, "owner_id": attempt.owner, "title": attempt.title,
            "completed": attempt.result is not None,
            "score": attempt.result.get("score") if attempt.result else None,
        } for attempt in stored_attempts]
    owner_ids = list({attempt["owner_id"] for attempt in attempts})
    owners = {owner.id: owner for owner in s.scalars(
        select(User).where(User.id.in_(owner_ids))
    ).all()} if owner_ids else {}
    return {"attempts": [{
        **attempt,
        "owner_email": owners[attempt["owner_id"]].email if attempt["owner_id"] in owners else "Unknown user",
    } for attempt in attempts], "pagination": pagination_metadata(total, page, page_size)}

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

def settings_view(settings):
    if not settings:
        return {"registration_enabled": True, "maintenance_mode": False, "leaderboard_enabled": True,
                "public_profiles_enabled": False, "support_email": None, "site_name": "EKJAM"}
    return {
        "registration_enabled": settings.registration_enabled,
        "maintenance_mode": settings.maintenance_mode,
        "leaderboard_enabled": settings.leaderboard_enabled,
        "public_profiles_enabled": settings.public_profiles_enabled,
        "support_email": settings.support_email,
        "site_name": settings.site_name,
    }


@app.get("/api/admin/settings")
def admin_settings(u: User = Depends(require_admin), s: Session = Depends(db)):
    return settings_view(s.get(SiteSettings, 1))


@app.put("/api/admin/settings")
def admin_update_settings(data: SettingsUpdate, u: User = Depends(require_admin), s: Session = Depends(db)):
    settings = s.get(SiteSettings, 1)
    previous = settings_view(settings)
    if settings is None:
        settings = SiteSettings(id=1)
        s.add(settings)
    supplied = data.model_dump(exclude_unset=True)
    for key, value in supplied.items():
        if key == "support_email":
            # An explicit null clears the optional contact address; an omitted
            # field remains unchanged through exclude_unset.
            settings.support_email = str(value) if value is not None else None
        elif value is not None:
            setattr(settings, key, value)
    settings.updated_at = datetime.now(timezone.utc)
    write_audit(s, u, "settings.updated", "settings", "platform", {"from": previous, "to": settings_view(settings)})
    s.commit()
    return settings_view(settings)

@app.get("/api/admin/audit")
def admin_audit(page: int = Query(1, ge=1), page_size: int = Query(100, ge=1, le=200),
                u: User = Depends(require_admin), s: Session = Depends(db)):
    total = s.scalar(select(func.count(AdminAudit.id))) or 0
    entries = s.scalars(select(AdminAudit).order_by(AdminAudit.id.desc())
                        .offset((page - 1) * page_size).limit(page_size)).all()
    actor_ids = list({entry.actor for entry in entries})
    actors = {actor.id: actor for actor in s.scalars(
        select(User).where(User.id.in_(actor_ids))
    ).all()} if actor_ids else {}
    return {"audit": [admin_audit_view(entry, s, actor=actors.get(entry.actor)) for entry in entries],
            "pagination": pagination_metadata(total, page, page_size)}

@app.get("/api/stats")
def stats(s: Session = Depends(db)):
    """Aggregate platform counts without exposing user or examination content."""
    finalize_expired(s)
    examinations = s.scalar(select(func.count(Collection.id))) or 0
    completed_attempts = s.scalar(select(func.count(Attempt.id)).where(Attempt.result.is_not(None))) or 0
    students = s.scalar(select(func.count(User.id)).where(User.verified == True)) or 0  # noqa: E712
    practice_questions = s.scalar(select(func.count(QuestionBankEntry.id)).where(QuestionBankEntry.status == "public")) or 0  # noqa: E712
    return {
        "examinations": examinations,
        "questions": collection_question_total(s) + practice_questions,
        "students": students,
        "attempts": completed_attempts,
    }

@app.get("/api/home")
def home(u: User = Depends(me), s: Session = Depends(db)):
    finalize_expired(s, owner=u.id)
    cols = s.scalars(select(Collection).where(Collection.owner == u.id)).all()
    atts = s.scalars(select(Attempt).where(Attempt.owner == u.id).order_by(Attempt.id.desc()).limit(20)).all()
    return {"collections": [{
        "id": c.id, "title": c.title, "count": len(c.questions or []),
        "subject": c.subject, "description": c.description, "difficulty": c.difficulty,
        "duration_minutes": c.duration_minutes, "visibility": c.visibility,
        "exam_config": c.exam_config or {},
        "published": c.published, "is_template": c.is_template, "is_competition": c.is_competition,
        "starts_at": c.starts_at.isoformat() if c.starts_at else None,
        "ends_at": c.ends_at.isoformat() if c.ends_at else None,
    } for c in cols],
            "attempts": [{"id": a.id, "collection_id": a.collection_id, "title": a.title,
                          "score": (a.result or {}).get("score"),
                          "completed_at": a.completed_at.isoformat() if a.completed_at else None,
                          "duration_seconds": a.duration_seconds} for a in atts]}

def resolve_exam_config(collection, start):
    """Merge saved creator defaults with the legacy and new start payloads."""
    stored = dict(collection.exam_config or {})
    supplied = start.exam_config
    if supplied is not None:
        stored.update(supplied.model_dump(exclude_unset=True))
    legacy = not stored and supplied is None
    if not legacy:
        stored.setdefault("batch_minutes", collection.duration_minutes or 0)
    config = ExamConfig.model_validate(stored or {})
    if legacy:
        # Old API clients expect one-question navigation, a random order by
        # default, and the collection's duration when no explicit minutes are
        # supplied. New clients use the structured configuration above.
        config.mode = "classic"
        config.batch_minutes = collection.duration_minutes or 0
        config.timing = "batch" if config.batch_minutes else "none"
        config.question_order = "random"
        config.option_order = "random"
    if start.minutes is not None:
        config.batch_minutes = start.minutes
        if supplied is None or "timing" not in supplied.model_fields_set:
            config.timing = "batch" if start.minutes > 0 else "none"
    if start.shuffle is not None:
        config.question_order = "random" if start.shuffle else "serial"
        if supplied is None or "option_order" not in supplied.model_fields_set:
            config.option_order = "random" if start.shuffle else "original"
    if start.count is not None:
        config.count = start.count
    if config.mode == "classic" and config.timing == "question":
        raise HTTPException(422, "Per-question timers require sequential, batch, or one_and_all delivery")
    if config.timing == "batch" and config.batch_minutes <= 0:
        raise HTTPException(422, "Batch timing requires a positive duration")
    return config


def new_exam_progress():
    return {
        "current_index": 0,
        "submitted": [],
        "locked": [],
        "question_results": {},
        "question_deadlines": {},
        "expired": [],
        "last_submitted": None,
    }


def attempt_config(attempt):
    raw = attempt.exam_config or {}
    if not raw:
        return ExamConfig(
            mode="classic",
            timing="batch" if attempt.deadline is not None else "none",
        )
    try:
        return ExamConfig.model_validate(raw)
    except Exception:
        # A malformed legacy JSON object must not make an existing attempt
        # unreadable. New writes are validated before they reach this column.
        return ExamConfig(
            mode="classic",
            timing="batch" if attempt.deadline is not None else "none",
        )


def attempt_progress(attempt):
    progress = dict(attempt.progress or {})
    defaults = new_exam_progress()
    for key, value in defaults.items():
        progress.setdefault(key, value)
    for key in ("submitted", "locked", "expired"):
        progress[key] = sorted({int(index) for index in progress.get(key, [])})
    progress["question_results"] = dict(progress.get("question_results") or {})
    progress["question_deadlines"] = {
        str(index): float(deadline)
        for index, deadline in (progress.get("question_deadlines") or {}).items()
    }
    progress["current_index"] = int(progress.get("current_index") or 0)
    return progress


def question_duration(question, config):
    return int(question.get("time_seconds") or config.question_seconds)


def current_question_index(attempt, progress):
    questions = attempt.snapshot or []
    if not questions:
        return 0
    config = attempt_config(attempt)
    submitted = set(progress.get("submitted", []))
    if config.mode == "sequential":
        current = progress.get("current_index", 0)
        if 0 <= current < len(questions) and current not in submitted:
            return current
        for index in range(len(questions)):
            if index not in submitted:
                return index
        return len(questions) - 1
    # Classic, batch, and One & All views can navigate independently of submission state.
    answers = attempt.answers or {}
    for index in range(len(questions)):
        if not answers.get(str(index)):
            return index
    return 0


def question_remaining(attempt, progress, now):
    submitted = set(progress.get("submitted", []))
    return {
        str(index): max(0.0, float(deadline) - now)
        for index, deadline in (progress.get("question_deadlines") or {}).items()
        if int(index) not in submitted
    }


def numeric_matches(given, expected, tolerance):
    given_number, expected_number = number(given), number(expected)
    if given_number is None or expected_number is None:
        return False
    try:
        allowed = Decimal(str(tolerance))
        if not allowed.is_finite() or allowed < 0:
            return False
        # Use enough precision for the bounded values instead of the default
        # 28 digits, while containing decimal arithmetic failures as an
        # incorrect answer rather than a server error.
        with localcontext() as context:
            context.prec = max(28, len(given_number.as_tuple().digits)
                               + len(expected_number.as_tuple().digits) + 10)
            return abs(given_number - expected_number) <= allowed
    except (DecimalException, ValueError, TypeError):
        return False


def correct_answer_text(question):
    if question.get("type") == "mcq":
        for option in question.get("options") or []:
            if option.get("id") == question.get("answer"):
                return option.get("text") or question.get("answer") or ""
    return question.get("answer") or ""


def score_question(question, given, negative_marking=True):
    given = str(given or "").strip()
    if not given:
        status, got = "unanswered", Decimal(0)
    else:
        if question["type"] == "mcq":
            ok = given == question["answer"]
        elif question["type"] == "text":
            ok = norm(given) in [norm(x) for x in [question["answer"], *(question.get("accepted") or [])]]
        else:
            ok = numeric_matches(given, question["answer"], question.get("tolerance", 0))
        status = "correct" if ok else "incorrect"
        if ok:
            got = Decimal(str(question["marks"]))
        elif negative_marking:
            got = -Decimal(str(question.get("negative_marks") or 0))
        else:
            got = Decimal(0)
    return {"status": status, "marks": float(got), "topic": question.get("topic") or "General"}


def score(a):
    total, rows = Decimal(0), []
    answers = a.answers or {}
    snapshot = a.snapshot or []
    negative_marking = attempt_config(a).negative_marking
    for i, q in enumerate(snapshot):
        row = score_question(q, answers.get(str(i), ""), negative_marking)
        total += Decimal(str(row["marks"]))
        rows.append(row)
    return {"score": float(total), "max": sum(q["marks"] for q in snapshot), "rows": rows}


def mark_completed(attempt):
    # Final submission locks every question, including questions left blank or
    # not reached in a sequential attempt.
    progress = attempt_progress(attempt)
    progress["submitted"] = list(range(len(attempt.snapshot or [])))
    progress["locked"] = list(range(len(attempt.snapshot or [])))
    progress["question_deadlines"] = {}
    progress["current_index"] = max(0, len(attempt.snapshot or []) - 1)
    attempt.progress = progress
    attempt.result = score(attempt)
    now = datetime.now(timezone.utc)
    # If a timed attempt was finalized lazily or by the scheduler after its
    # deadline, analytics must measure the examination window, not the later
    # database read/sweep time.
    completed_at = now
    if attempt.deadline is not None and time.time() >= attempt.deadline:
        completed_at = datetime.fromtimestamp(attempt.deadline, timezone.utc)
    attempt.completed_at = completed_at
    if attempt.started_at:
        started = attempt.started_at
        if started.tzinfo is None:
            started = started.replace(tzinfo=timezone.utc)
        attempt.duration_seconds = max(0, (completed_at - started).total_seconds())


def submit_question_state(attempt, index, automatic=False, now=None):
    """Lock and score one question, advancing sequential attempts when needed."""
    if attempt.result:
        return
    progress = attempt_progress(attempt)
    if index in progress["submitted"] or not 0 <= index < len(attempt.snapshot or []):
        return
    config = attempt_config(attempt)
    now = time.time() if now is None else now
    question = attempt.snapshot[index]
    row = score_question(
        question,
        (attempt.answers or {}).get(str(index), ""),
        config.negative_marking,
    )
    progress["question_results"][str(index)] = row
    progress["submitted"] = sorted(set(progress["submitted"] + [index]))
    progress["locked"] = sorted(set(progress["locked"] + [index]))
    if automatic:
        progress["expired"] = sorted(set(progress["expired"] + [index]))
    progress["last_submitted"] = index
    progress["question_deadlines"].pop(str(index), None)
    attempt.progress = progress

    if config.mode == "sequential":
        if len(progress["submitted"]) >= len(attempt.snapshot) or index == len(attempt.snapshot) - 1:
            mark_completed(attempt)
        else:
            next_index = index + 1
            progress["current_index"] = next_index
            if config.timing == "question":
                progress["question_deadlines"][str(next_index)] = now + question_duration(
                    attempt.snapshot[next_index], config
                )
            attempt.progress = progress
    # Batch, classic, and One & All question checks provide per-question
    # feedback/locking only. They never finalize the attempt implicitly: the
    # exam has one explicit final submission (or an overall timer expiry).


def expire_attempt(attempt, now=None):
    """Apply overall and per-question deadlines to one persisted attempt."""
    if attempt.result:
        return False
    now = time.time() if now is None else now
    if attempt.deadline is not None and now >= attempt.deadline:
        mark_completed(attempt)
        return True
    config = attempt_config(attempt)
    if config.timing != "question":
        return False
    progress = attempt_progress(attempt)
    changed = False
    if config.mode == "sequential":
        index = current_question_index(attempt, progress)
        deadline = progress["question_deadlines"].get(str(index))
        if deadline is not None and now >= deadline:
            submit_question_state(attempt, index, automatic=True, now=now)
            changed = True
    else:
        due = [
            int(index) for index, deadline in progress["question_deadlines"].items()
            if int(index) not in progress["submitted"] and now >= deadline
        ]
        for index in sorted(due):
            if attempt.result:
                break
            if index in attempt_progress(attempt)["submitted"]:
                continue
            submit_question_state(attempt, index, automatic=True, now=now)
            changed = True
    return changed


def finalize_expired(s: Session, owner=None):
    """Persist overall and per-question expirations across workers/restarts."""
    # Per-question attempts intentionally have no single overall deadline, so
    # scanning incomplete attempts is necessary for portable SQL/JSON storage.
    query = select(Attempt).where(Attempt.result.is_(None)).with_for_update()
    if owner is not None:
        query = query.where(Attempt.owner == owner)
    now = time.time()
    changed = 0
    for attempt in s.scalars(query).all():
        if expire_attempt(attempt, now):
            changed += 1
    if changed:
        s.commit()
    return changed


def load(id, u, s):
    a = s.get(Attempt, id, with_for_update=True)
    if not a or a.owner != u.id:
        raise HTTPException(404, "Not found")
    # Server deadlines are authoritative: late answers cannot be changed.
    if not a.result and expire_attempt(a):
        s.commit()
    return a


PUBLIC_QUESTION_FIELDS = {
    "type", "question", "options", "topic", "marks", "negative_marks",
    "reference", "time_seconds", "answer_mode", "exam", "year", "subject", "sub_topic",
}


def public_question(question):
    """Return only fields needed to render a question before submission.

    An allowlist is intentional: legacy rows may contain extra answer/solution
    fields which must never become part of a public or active-attempt payload.
    """
    return {key: value for key, value in question.items() if key in PUBLIC_QUESTION_FIELDS}


def question_feedback(attempt, index, progress):
    question = attempt.snapshot[index]
    row = progress["question_results"].get(str(index)) or score_question(
        question,
        (attempt.answers or {}).get(str(index), ""),
        attempt_config(attempt).negative_marking,
    )
    return {
        "status": row["status"],
        "marks": row["marks"],
        "correct_answer": correct_answer_text(question),
        "explanation": question.get("explanation") or "",
        "reference": question.get("reference"),
    }


def view(a):
    config = attempt_config(a)
    progress = attempt_progress(a)
    now = time.time()
    questions = [dict(q) for q in a.snapshot] if a.result else [public_question(q) for q in a.snapshot]
    feedbacks = {}
    if not a.result and config.feedback == "immediate":
        # Only submitted questions may reveal an answer or explanation.
        feedbacks = {
            str(index): question_feedback(a, index, progress)
            for index in progress["submitted"]
        }
    return {
        "id": a.id, "collection_id": a.collection_id, "title": a.title,
        "answers": a.answers or {}, "result": a.result,
        "remaining": None if a.deadline is None else max(0, a.deadline - now),
        "started_at": a.started_at.isoformat() if a.started_at else None,
        "completed_at": a.completed_at.isoformat() if a.completed_at else None,
        "duration_seconds": a.duration_seconds,
        "questions": questions,
        "exam_config": config.model_dump(),
        "current_index": current_question_index(a, progress),
        "submitted": progress["submitted"],
        "locked": progress["locked"],
        "question_remaining": {} if a.result else question_remaining(a, progress, now),
        "feedbacks": feedbacks,
    }


class Start(BaseModel):
    collection_id: int
    # Optional legacy fields remain compatible with existing API clients.
    count: int | None = Field(default=None, ge=0)
    minutes: int | None = Field(default=None, ge=0, le=600)
    shuffle: bool | None = None
    exam_config: ExamConfig | None = None


class PracticeStart(BaseModel):
    exam: str | None = None
    subject: str | None = None
    topic: str | None = None
    year: int | None = Field(default=None, ge=1900, le=2100)
    q: str = ""
    count: int = Field(default=20, ge=1, le=500)
    minutes: int = Field(default=0, ge=0, le=600)
    shuffle: bool = True


def utc_timestamp(value):
    if value is None:
        return None
    if value.tzinfo is None:
        value = value.replace(tzinfo=timezone.utc)
    return value.timestamp()


@app.post("/api/attempts")
def start(c: Start, u: User = Depends(me), s: Session = Depends(db)):
    col = s.get(Collection, c.collection_id)
    if not col:
        raise HTTPException(404, "Not found")
    is_owner = col.owner == u.id
    is_public = col.published and col.visibility == "public"
    if not is_owner and not is_public:
        raise HTTPException(404, "Not found")
    if not is_owner and col.exam_config and (
        c.exam_config is not None or c.minutes is not None
        or c.shuffle is not None or c.count is not None
    ):
        raise HTTPException(403, "Exam settings are controlled by the collection creator")
    if not u.verified:
        raise HTTPException(403, "Verify your account before starting an examination")
    if col.is_competition:
        now = time.time()
        if utc_timestamp(col.starts_at) is None or now < utc_timestamp(col.starts_at):
            raise HTTPException(409, "This competition has not started")
        if utc_timestamp(col.ends_at) is not None and now >= utc_timestamp(col.ends_at):
            raise HTTPException(409, "This competition has ended")
        registration = s.scalar(select(CompetitionRegistration).where(
            CompetitionRegistration.user_id == u.id, CompetitionRegistration.collection_id == col.id
        ))
        if not is_owner and registration is None:
            raise HTTPException(403, "Register for this competition first")
    config = resolve_exam_config(col, c)
    qs = [dict(q) for q in (col.questions or [])]
    if not qs:
        raise HTTPException(422, "This collection has no questions")
    if config.count > len(qs):
        raise HTTPException(422, "Question count exceeds the collection size")
    if config.question_order == "random":
        random.shuffle(qs)
    qs = qs[:config.count or len(qs)]
    if config.option_order == "random":
        for q in qs:
            q["options"] = random.sample(q["options"], len(q["options"]))

    now = time.time()
    progress = new_exam_progress()
    deadline = None
    if config.timing == "batch":
        deadline = now + config.batch_minutes * 60
    elif config.timing == "question":
        if config.mode == "sequential":
            progress["question_deadlines"]["0"] = now + question_duration(qs[0], config)
        else:
            # Every question is available in batch and One & All views, so
            # all individual timers start when the attempt starts.
            for index, question in enumerate(qs):
                progress["question_deadlines"][str(index)] = now + question_duration(question, config)
    a = Attempt(
        owner=u.id, collection_id=col.id, title=col.title,
        snapshot=qs, answers={}, started_at=datetime.now(timezone.utc),
        deadline=deadline, exam_config=config.model_dump(), progress=progress,
    )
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
    if a.result or b.index >= len(a.snapshot):
        raise HTTPException(409, "Attempt is closed")
    config = attempt_config(a)
    progress = attempt_progress(a)
    if b.index in progress["submitted"] or b.index in progress["locked"]:
        raise HTTPException(409, "This answer is locked")
    if config.mode == "sequential" and b.index != current_question_index(a, progress):
        raise HTTPException(409, "Submit the current question before moving to another")
    question = a.snapshot[b.index]
    answer_mode = question.get("answer_mode") or config.answer_mode
    if answer_mode == "lock_on_answer" and question.get("type") == "mcq" and (a.answers or {}).get(str(b.index)):
        raise HTTPException(409, "This answer is locked")
    a.answers = {**(a.answers or {}), str(b.index): b.value}
    if answer_mode == "lock_on_answer" and question.get("type") == "mcq":
        progress["locked"] = sorted(set(progress["locked"] + [b.index]))
        a.progress = progress
    s.commit()
    return {}


@app.post("/api/attempts/{id}/questions/{index}/submit")
def submit_question(id: int, index: int, u: User = Depends(me), s: Session = Depends(db)):
    a = load(id, u, s)
    if a.result:
        return view(a)
    if not 0 <= index < len(a.snapshot):
        raise HTTPException(404, "Question not found")
    config = attempt_config(a)
    progress = attempt_progress(a)
    if index in progress["submitted"]:
        return view(a)
    if config.mode == "sequential" and index != current_question_index(a, progress):
        raise HTTPException(409, "Submit the current question before moving to another")
    submit_question_state(a, index)
    s.commit()
    return view(a)


@app.post("/api/attempts/{id}/submit")
def submit(id: int, u: User = Depends(me), s: Session = Depends(db)):
    a = load(id, u, s)
    if not a.result:
        mark_completed(a)
        s.commit()
    return view(a)


# ---------------------------------------------------------------------------
# Public question banks, filtered practice, and community contributions
# ---------------------------------------------------------------------------

def practice_conditions(exam=None, subject=None, topic=None, year=None, q=""):
    conditions = [QuestionBankEntry.status == "public"]  # noqa: E712
    if exam and exam != "All":
        conditions.append(QuestionBankEntry.exam == exam)
    if subject and subject != "All":
        conditions.append(QuestionBankEntry.subject == subject)
    if topic and topic != "All":
        conditions.append(QuestionBankEntry.topic == topic)
    if year is not None:
        conditions.append(QuestionBankEntry.year == year)
    if q.strip():
        term = f"%{q.strip()}%"
        conditions.append(or_(
            QuestionBankEntry.question.ilike(term),
            QuestionBankEntry.exam.ilike(term),
            QuestionBankEntry.subject.ilike(term),
            QuestionBankEntry.topic.ilike(term),
            QuestionBankEntry.sub_topic.ilike(term),
            QuestionBankEntry.reference.ilike(term),
        ))
    return conditions


def practice_facets(s: Session):
    public = [QuestionBankEntry.status == "public"]  # noqa: E712
    exams = s.scalars(select(QuestionBankEntry.exam).where(*public).distinct()).all()
    subjects = s.scalars(select(QuestionBankEntry.subject).where(*public).distinct()).all()
    topics = s.scalars(select(QuestionBankEntry.topic).where(*public).distinct()).all()
    years = s.scalars(select(QuestionBankEntry.year).where(*public, QuestionBankEntry.year.is_not(None)).distinct()).all()
    return {
        "exams": sorted((value for value in exams if value), key=str.casefold),
        "subjects": sorted((value for value in subjects if value), key=str.casefold),
        "topics": sorted((value for value in topics if value), key=str.casefold),
        "years": sorted((int(value) for value in years if value is not None), reverse=True),
    }


def practice_bank_rows(s: Session):
    rows = s.execute(
        select(
            QuestionBankEntry.exam,
            func.count(QuestionBankEntry.id),
            func.min(QuestionBankEntry.year),
            func.max(QuestionBankEntry.year),
        )
        .where(QuestionBankEntry.status == "public")  # noqa: E712
        .group_by(QuestionBankEntry.exam)
        .order_by(QuestionBankEntry.exam)
    ).all()
    return [{
        "exam": exam,
        "count": int(count or 0),
        "year_min": int(year_min) if year_min is not None else None,
        "year_max": int(year_max) if year_max is not None else None,
    } for exam, count, year_min, year_max in rows]


def bank_entry_view(entry, s: Session, include_answer=False):
    data = {
        "id": entry.id,
        "exam": entry.exam,
        "year": entry.year,
        "subject": entry.subject,
        "topic": entry.topic,
        "sub_topic": entry.sub_topic,
        "question": entry.question,
        "options": entry.options or [],
        "question_kind": entry.question_kind,
        "reference": entry.reference,
        "status": entry.status,
        "batch_id": entry.batch_id,
        "review_note": entry.review_note,
        "created_at": entry.created_at.isoformat() if entry.created_at else None,
    }
    if include_answer:
        contributor = s.get(User, entry.contributor) if entry.contributor else None
        data.update({
            "answer": entry.answer,
            "explanation": entry.explanation,
            "contributor_email": contributor.email if contributor else ("CSV import" if entry.source.startswith("csv:") else None),
        })
    return data


def contribution_batch_view(batch, s: Session, include_questions=False):
    rows = s.scalars(
        select(QuestionBankEntry)
        .where(QuestionBankEntry.batch_id == batch.id)
        .order_by(QuestionBankEntry.source_row)
    ).all()
    owner = s.get(User, batch.owner)
    data = {
        "id": batch.id,
        "status": batch.status,
        "question_count": batch.question_count or len(rows),
        "contributor_email": owner.email if owner else "Deleted user",
        "review_note": batch.review_note,
        "created_at": batch.created_at.isoformat() if batch.created_at else None,
        "updated_at": batch.updated_at.isoformat() if batch.updated_at else None,
    }
    if include_questions:
        data["questions"] = [bank_entry_view(row, s, include_answer=True) for row in rows]
    else:
        data["preview"] = [bank_entry_view(row, s) for row in rows[:3]]
    return data


@app.get("/api/practice/banks")
def practice_banks(s: Session = Depends(db)):
    """Public bank summaries and facets for the home and practice browsers."""
    return {"banks": practice_bank_rows(s), "facets": practice_facets(s)}


@app.get("/api/practice/questions")
def practice_questions(
    exam: str | None = None,
    subject: str | None = None,
    topic: str | None = None,
    year: int | None = Query(default=None, ge=1900, le=2100),
    q: str = "",
    page: int = Query(1, ge=1),
    page_size: int = Query(12, ge=1, le=50),
    s: Session = Depends(db),
):
    conditions = practice_conditions(exam, subject, topic, year, q)
    total = s.scalar(select(func.count(QuestionBankEntry.id)).where(*conditions)) or 0
    rows = s.scalars(
        select(QuestionBankEntry)
        .where(*conditions)
        .order_by(QuestionBankEntry.year.desc(), QuestionBankEntry.id)
        .offset((page - 1) * page_size)
        .limit(page_size)
    ).all()
    return {
        "questions": [bank_entry_view(row, s) for row in rows],
        "pagination": pagination_metadata(total, page, page_size),
        "facets": practice_facets(s),
    }


@app.post("/api/practice/attempts")
def start_practice(data: PracticeStart, u: User = Depends(me), s: Session = Depends(db)):
    """Create a normal server-scored attempt from any combination of public filters."""
    if not u.verified:
        raise HTTPException(403, "Verify your account before starting practice")
    conditions = practice_conditions(data.exam, data.subject, data.topic, data.year, data.q)
    rows = s.scalars(select(QuestionBankEntry).where(*conditions)).all()
    if not rows:
        raise HTTPException(422, "No public questions match these filters")
    if data.shuffle:
        random.shuffle(rows)
    else:
        rows.sort(key=lambda row: (row.year or 0, row.id), reverse=True)
    rows = rows[:data.count]
    snapshot = [{
        "type": "mcq",
        "question": row.question,
        "options": row.options or [],
        "answer": row.answer,
        "accepted": [],
        "tolerance": 0,
        "explanation": row.explanation or "",
        "reference": row.reference or (f"{row.exam} · {row.year}" if row.year else row.exam),
        "topic": row.topic or row.subject or "General",
        "marks": 1,
        "negative_marks": 0,
        "answer_mode": "editable",
        "exam": row.exam,
        "year": row.year,
        "subject": row.subject,
        "sub_topic": row.sub_topic,
    } for row in rows]
    config = ExamConfig(
        mode="batch",
        timing="batch" if data.minutes else "none",
        batch_minutes=data.minutes,
        question_order="random" if data.shuffle else "serial",
        option_order="original",
        count=len(snapshot),
        answer_mode="editable",
        feedback="final",
        negative_marking=False,
    )
    now = time.time()
    attempt = Attempt(
        owner=u.id,
        collection_id=None,
        title=f"Practice · {data.exam or 'Overall'}",
        snapshot=snapshot,
        answers={},
        started_at=datetime.now(timezone.utc),
        deadline=now + data.minutes * 60 if data.minutes else None,
        exam_config=config.model_dump(),
        progress=new_exam_progress(),
    )
    s.add(attempt)
    s.commit()
    return view(attempt)


@app.post("/api/contributions")
def create_contribution(data: ContributionInput, u: User = Depends(me), s: Session = Depends(db)):
    if not u.verified:
        raise HTTPException(403, "Verify your account before contributing")
    question = data.question.model_dump()
    entry = QuestionBankEntry(
        exam=data.exam.strip(),
        year=data.year,
        subject=data.subject.strip(),
        topic=data.topic.strip(),
        sub_topic=data.sub_topic.strip() or None,
        question=question["question"],
        options=question["options"],
        answer=question["answer"],
        explanation=question.get("explanation") or "",
        reference=question.get("reference"),
        question_kind="community",
        status="pending",
        source="community",
        contributor=u.id,
        review_note="Awaiting moderator review",
    )
    s.add(entry)
    s.commit()
    return {"id": entry.id, "status": entry.status, "message": "Question submitted for moderator review."}


@app.post("/api/contributions/bulk")
def create_bulk_contribution(data: BulkContributionInput, u: User = Depends(me), s: Session = Depends(db)):
    if not u.verified:
        raise HTTPException(403, "Verify your account before contributing")
    batch_id = uuid.uuid4().hex
    batch = ContributionBatch(
        id=batch_id,
        owner=u.id,
        status="pending",
        question_count=len(data.questions),
        review_note="Awaiting moderator review",
    )
    s.add(batch)
    for index, contribution in enumerate(data.questions, start=1):
        question = contribution.question.model_dump()
        s.add(QuestionBankEntry(
            exam=contribution.exam.strip(),
            year=contribution.year,
            subject=contribution.subject.strip(),
            topic=contribution.topic.strip(),
            sub_topic=contribution.sub_topic.strip() or None,
            question=question["question"],
            options=question["options"],
            answer=question["answer"],
            explanation=question.get("explanation") or "",
            reference=question.get("reference"),
            question_kind="community",
            status="pending",
            source=f"community-batch:{batch_id}",
            source_row=index,
            contributor=u.id,
            batch_id=batch_id,
            review_note="Awaiting moderator review",
        ))
    s.commit()
    count = len(data.questions)
    return {
        "batch_id": batch_id,
        "status": batch.status,
        "count": count,
        "message": f"{count} questions submitted as one batch for moderator review.",
    }


@app.get("/api/contributions/mine")
def my_contributions(u: User = Depends(me), s: Session = Depends(db)):
    rows = s.scalars(
        select(QuestionBankEntry)
        .where(QuestionBankEntry.contributor == u.id)
        .order_by(QuestionBankEntry.id.desc())
    ).all()
    batches = s.scalars(
        select(ContributionBatch)
        .where(ContributionBatch.owner == u.id)
        .order_by(ContributionBatch.created_at.desc())
    ).all()
    return {
        "contributions": [bank_entry_view(row, s, include_answer=True) for row in rows],
        "batches": [contribution_batch_view(batch, s) for batch in batches],
    }


@app.get("/api/admin/contributions")
def admin_contributions(
    status: str = "pending",
    page: int = Query(1, ge=1),
    page_size: int = Query(50, ge=1, le=100),
    u: User = Depends(require_admin),
    s: Session = Depends(db),
):
    if status != "all" and status not in {"pending", "review", "public", "rejected"}:
        raise HTTPException(422, "Unknown contribution status")
    conditions = [QuestionBankEntry.batch_id.is_(None)]
    if status != "all":
        conditions.append(QuestionBankEntry.status == status)
    total = s.scalar(select(func.count(QuestionBankEntry.id)).where(*conditions)) or 0
    rows = s.scalars(
        select(QuestionBankEntry)
        .where(*conditions)
        .order_by(QuestionBankEntry.id.desc())
        .offset((page - 1) * page_size)
        .limit(page_size)
    ).all()
    return {
        "contributions": [bank_entry_view(row, s, include_answer=True) for row in rows],
        "pagination": pagination_metadata(total, page, page_size),
    }


def validate_contribution_publication(entry, label=""):
    prefix = f"{label}: " if label else ""
    exam = (entry.exam or "").strip()
    subject = (entry.subject or "").strip()
    topic = (entry.topic or "").strip()
    if not exam or not subject or not topic:
        raise HTTPException(422, prefix + "Complete the exam, subject, and topic before approval")
    if subject.casefold() == "unclassified" or topic.casefold() == "needs review":
        raise HTTPException(422, prefix + "Classify the subject and topic before approval")
    if entry.year is None:
        raise HTTPException(422, prefix + "A valid exam year is required before approval")
    try:
        Question.model_validate({
            "type": "mcq",
            "question": entry.question,
            "options": entry.options or [],
            "answer": entry.answer,
            "accepted": [],
            "tolerance": 0,
            "explanation": entry.explanation or "",
            "reference": entry.reference,
            "topic": entry.topic or entry.subject or "General",
            "marks": 1,
            "negative_marks": 0,
        })
    except Exception as exc:
        raise HTTPException(422, prefix + f"This row needs correction before approval: {exc}") from exc


@app.get("/api/admin/contribution-batches")
def admin_contribution_batches(
    status: str = "pending",
    page: int = Query(1, ge=1),
    page_size: int = Query(20, ge=1, le=50),
    u: User = Depends(require_admin),
    s: Session = Depends(db),
):
    if status != "all" and status not in {"pending", "review", "public", "rejected"}:
        raise HTTPException(422, "Unknown contribution status")
    conditions = [] if status == "all" else [ContributionBatch.status == status]
    total = s.scalar(select(func.count(ContributionBatch.id)).where(*conditions)) or 0
    rows = s.scalars(
        select(ContributionBatch)
        .where(*conditions)
        .order_by(ContributionBatch.created_at.desc())
        .offset((page - 1) * page_size)
        .limit(page_size)
    ).all()
    return {
        "batches": [contribution_batch_view(batch, s) for batch in rows],
        "pagination": pagination_metadata(total, page, page_size),
    }


@app.get("/api/admin/contribution-batches/{batch_id}")
def admin_contribution_batch(batch_id: str, u: User = Depends(require_admin), s: Session = Depends(db)):
    batch = s.get(ContributionBatch, batch_id)
    if not batch:
        raise HTTPException(404, "Contribution batch not found")
    return contribution_batch_view(batch, s, include_questions=True)


@app.patch("/api/admin/contribution-batches/{batch_id}")
def review_contribution_batch(batch_id: str, data: ContributionReview, u: User = Depends(require_admin), s: Session = Depends(db)):
    batch = s.get(ContributionBatch, batch_id)
    if not batch:
        raise HTTPException(404, "Contribution batch not found")
    entries = s.scalars(
        select(QuestionBankEntry)
        .where(QuestionBankEntry.batch_id == batch_id)
        .order_by(QuestionBankEntry.source_row)
    ).all()
    if not entries:
        raise HTTPException(422, "This batch has no questions to review")
    if data.action == "approve":
        # Validate every row before changing any row, making the batch atomic.
        for index, entry in enumerate(entries, start=1):
            validate_contribution_publication(entry, f"Question {index}")
    status = "public" if data.action == "approve" else "rejected"
    note = data.review_note or ("Approved by moderator" if data.action == "approve" else "Rejected by moderator")
    now = datetime.now(timezone.utc)
    for entry in entries:
        entry.status = status
        entry.review_note = note
        entry.updated_at = now
    batch.status = status
    batch.review_note = note
    batch.updated_at = now
    s.commit()
    return contribution_batch_view(batch, s, include_questions=True)


@app.patch("/api/admin/contributions/{entry_id}")
def review_contribution(entry_id: int, data: ContributionReview, u: User = Depends(require_admin), s: Session = Depends(db)):
    entry = s.get(QuestionBankEntry, entry_id)
    if not entry:
        raise HTTPException(404, "Contribution not found")
    if entry.batch_id:
        raise HTTPException(422, "This question belongs to a batch. Review the whole batch instead.")
    if data.action == "approve":
        validate_contribution_publication(entry)
        entry.status = "public"
        entry.review_note = data.review_note or "Approved by moderator"
    else:
        entry.status = "rejected"
        entry.review_note = data.review_note or "Rejected by moderator"
    entry.updated_at = datetime.now(timezone.utc)
    s.commit()
    return bank_entry_view(entry, s, include_answer=True)


# ---------------------------------------------------------------------------
# Production account, integration, catalog, and observability endpoints
# ---------------------------------------------------------------------------

def set_session_cookie(response: Response, user: User):
    response.set_cookie(
        "session", sign({"uid": user.id, "v": user.session or 0, "kind": "session"}, 604800),
        max_age=604800, httponly=True, samesite="lax",
        secure=PRODUCTION or FRONT.startswith("https"), path="/",
    )


@app.get("/api/auth/google/start")
def google_start():
    if not GOOGLE_CLIENT_ID or not GOOGLE_CLIENT_SECRET:
        raise HTTPException(503, "Google sign-in is not configured")
    state = sign({"kind": "oauth_state", "nonce": secrets.token_urlsafe(18)}, 600)
    params = {
        "client_id": GOOGLE_CLIENT_ID,
        "redirect_uri": GOOGLE_REDIRECT_URI,
        "response_type": "code",
        "scope": "openid email profile",
        "state": state,
        "access_type": "offline",
        "prompt": "consent",
    }
    return {"authorization_url": "https://accounts.google.com/o/oauth2/v2/auth?" + urlencode(params)}


@app.get("/api/auth/google/callback")
def google_callback(code: str | None = None, state: str | None = None, error: str | None = None):
    if error or not code or not state:
        return RedirectResponse("/login?oauth=error", status_code=303)
    try:
        unsign(state, "oauth_state")
        token_response = httpx.post("https://oauth2.googleapis.com/token", data={
            "code": code, "client_id": GOOGLE_CLIENT_ID, "client_secret": GOOGLE_CLIENT_SECRET,
            "redirect_uri": GOOGLE_REDIRECT_URI, "grant_type": "authorization_code",
        }, timeout=15)
        token_response.raise_for_status()
        access_token = token_response.json()["access_token"]
        info_response = httpx.get("https://openidconnect.googleapis.com/v1/userinfo",
                                  headers={"Authorization": f"Bearer {access_token}"}, timeout=15)
        info_response.raise_for_status()
        info = info_response.json()
        email = str(info.get("email", "")).lower()
        if not email or info.get("email_verified") is not True or not info.get("sub"):
            raise ValueError("Google did not return a verified identity")
        with Session(engine) as session:
            account = session.scalar(select(OAuthAccount).where(
                OAuthAccount.provider == "google", OAuthAccount.provider_user_id == str(info["sub"])
            ))
            user = session.get(User, account.user_id) if account else None
            if user is None:
                user = session.scalar(select(User).where(func.lower(User.email) == email))
            if user is None:
                user = User(email=email, password=ph.hash(secrets.token_urlsafe(32)), verified=True)
                session.add(user)
                session.flush()
                session.add(UserRole(user_id=user.id, role="student"))
            user.verified = True
            if session.get(Profile, user.id) is None:
                # Keep the generated username unique even if an operator already
                # reserved a similar profile name.
                base_username = f"google_{user.id}"
                username = base_username
                suffix = 1
                while session.scalar(select(Profile).where(func.lower(Profile.username) == username)):
                    suffix += 1
                    username = f"{base_username}_{suffix}"
                session.add(Profile(
                    user_id=user.id, full_name=str(info.get("name") or email.split("@")[0])[:120],
                    class_name="Not provided", institute="Not provided", bio="", username=username,
                ))
            if account is None:
                session.add(OAuthAccount(user_id=user.id, provider="google",
                                         provider_user_id=str(info["sub"]), email=email))
            else:
                # Repair a stale link if an account was deleted/recreated.
                account.user_id = user.id
                account.email = email
            # Rotate the version for every OAuth login, including legacy rows
            # whose session column is null, before issuing the cookie.
            user.session = (user.session or 0) + 1
            session.commit()
            response = RedirectResponse("/login?oauth=success", status_code=303)
            set_session_cookie(response, user)
            return response
    except Exception as exc:
        # Do not log authorization codes, access tokens, or provider headers.
        LOGGER.error("google_oauth_callback_failed error_type=%s", type(exc).__name__)
        return RedirectResponse("/login?oauth=error", status_code=303)


@app.post("/api/auth/forgot-password")
def forgot_password(data: PasswordResetRequest, s: Session = Depends(db)):
    email = str(data.email).lower()
    limit("reset:" + email, 5)
    limit("reset:all", 30, 3600)
    user = s.scalar(select(User).where(User.email == email))
    if user:
        raw_token = secrets.token_urlsafe(32)
        token_hash = hashlib.sha256(raw_token.encode()).hexdigest()
        s.add(PasswordReset(user_id=user.id, token_hash=token_hash, expires_at=time.time() + 1800))
        s.commit()
        link = f"{FRONT}/login?reset={raw_token}"
        try:
            send_reset_link(email, link)
        except Exception as exc:
            # Do not reveal whether an email address belongs to an account,
            # including when an unexpected provider/client error occurs.
            LOGGER.error("password_reset_delivery_failed error_type=%s", type(exc).__name__)
    return {"message": "If an account matches that email, a reset link has been requested."}


@app.post("/api/auth/reset-password")
def reset_password(data: PasswordResetConfirm, s: Session = Depends(db)):
    token_hash = hashlib.sha256(data.token.encode()).hexdigest()
    reset = s.scalar(select(PasswordReset).where(
        PasswordReset.token_hash == token_hash, PasswordReset.used_at.is_(None)
    ))
    if not reset or reset.expires_at < time.time():
        raise HTTPException(400, "This password reset link is invalid or expired")
    user = s.get(User, reset.user_id)
    if not user:
        raise HTTPException(400, "This password reset link is invalid or expired")
    user.password = ph.hash(data.password)
    user.session = (user.session or 0) + 1
    now = datetime.now(timezone.utc)
    reset.used_at = now
    for other in s.scalars(select(PasswordReset).where(
        PasswordReset.user_id == user.id, PasswordReset.used_at.is_(None), PasswordReset.id != reset.id
    )).all():
        other.used_at = now
    s.commit()
    return {"message": "Your password has been updated. Sign in with the new password."}


@app.post("/api/uploads/avatar")
def upload_avatar(data: AvatarUpload, u: User = Depends(me), s: Session = Depends(db)):
    validate_avatar(data.data_url)
    url = store_avatar(data.data_url, u, s)
    s.commit()
    return {"url": url}


@app.get("/api/health")
def health(s: Session = Depends(db)):
    s.execute(select(1))
    return {"status": "ok", "version": APP_VERSION, "database": engine.dialect.name,
            "time": datetime.now(timezone.utc).isoformat()}


@app.get("/api/admin/health")
def admin_health(u: User = Depends(require_admin), s: Session = Depends(db)):
    return {
        "status": "ok", "version": APP_VERSION,
        "email_configured": email_configuration_valid(),
        "google_configured": bool(GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET),
        "storage_configured": storage_configured(),
        "scheduler_enabled": PRODUCTION and os.getenv("EKJAM_SCHEDULER_DISABLED") != "1",
        "database": engine.dialect.name,
    }


def iso_date(value):
    return value.isoformat() if value else None


def collection_public_view(collection, s: Session, include_questions=False, registered=False):
    owner = s.get(User, collection.owner)
    profile = s.get(Profile, collection.owner) if owner else None
    questions = []
    if include_questions:
        for question in collection.questions or []:
            questions.append(public_question(question))
    now = time.time()
    starts = utc_timestamp(collection.starts_at)
    ends = utc_timestamp(collection.ends_at)
    status = "published"
    if starts is not None and now < starts:
        status = "upcoming"
    elif ends is not None and now >= ends:
        status = "ended"
    return {
        "id": collection.id, "title": collection.title, "subject": collection.subject,
        "description": collection.description, "difficulty": collection.difficulty,
        "duration_minutes": collection.duration_minutes, "count": len(collection.questions or []),
        "visibility": collection.visibility, "published": collection.published,
        "exam_config": collection.exam_config or {},
        "is_template": collection.is_template, "is_competition": collection.is_competition,
        "starts_at": iso_date(collection.starts_at), "ends_at": iso_date(collection.ends_at),
        "status": status, "owner_name": profile.full_name if profile else (owner.email.split("@")[0] if owner else "EKJAM"),
        "registered": registered, "questions": questions if include_questions else [],
    }


def optional_user(request: Request, s: Session):
    try:
        return me(request, s)
    except HTTPException:
        return None


def catalog_conditions(q: str, subject: str | None, kind: str | None):
    conditions = [Collection.published == True, Collection.visibility == "public"]  # noqa: E712
    if q:
        term = f"%{q.strip()}%"
        conditions.append(or_(Collection.title.ilike(term), Collection.subject.ilike(term), Collection.description.ilike(term)))
    if subject and subject != "All":
        conditions.append(Collection.subject == subject)
    if kind == "template":
        conditions.append(Collection.is_template == True)  # noqa: E712
    elif kind == "competition":
        conditions.append(Collection.is_competition == True)  # noqa: E712
    elif kind == "exam":
        conditions.append(Collection.is_template == False)  # noqa: E712
        conditions.append(Collection.is_competition == False)  # noqa: E712
    return conditions


def catalog_page(s: Session, q: str, subject: str | None, kind: str | None, page: int, page_size: int):
    conditions = catalog_conditions(q, subject, kind)
    total = s.scalar(select(func.count(Collection.id)).where(*conditions)) or 0
    rows = s.scalars(select(Collection).where(*conditions).order_by(Collection.id.desc())
                     .offset((page - 1) * page_size).limit(page_size)).all()
    return [collection_public_view(row, s) for row in rows], {
        "page": page, "page_size": page_size, "total": total,
        "pages": max(1, (total + page_size - 1) // page_size),
    }


@app.get("/api/exams")
def public_exams(request: Request, q: str = "", subject: str | None = None,
                 page: int = Query(1, ge=1), page_size: int = Query(12, ge=1, le=100),
                 s: Session = Depends(db)):
    items, pagination = catalog_page(s, q, subject, "exam", page, page_size)
    return {"examinations": items, "pagination": pagination}


@app.get("/api/exams/{exam_id}")
def public_exam(exam_id: int, s: Session = Depends(db)):
    collection = s.get(Collection, exam_id)
    if not collection or not collection.published or collection.visibility != "public":
        raise HTTPException(404, "Examination not found")
    return collection_public_view(collection, s, include_questions=True)


@app.get("/api/templates")
def public_templates(q: str = "", subject: str | None = None,
                     page: int = Query(1, ge=1), page_size: int = Query(12, ge=1, le=100),
                     s: Session = Depends(db)):
    items, pagination = catalog_page(s, q, subject, "template", page, page_size)
    return {"templates": items, "pagination": pagination}


@app.get("/api/competitions")
def public_competitions(request: Request, q: str = "", subject: str | None = None,
                        page: int = Query(1, ge=1), page_size: int = Query(12, ge=1, le=100),
                        s: Session = Depends(db)):
    items, pagination = catalog_page(s, q, subject, "competition", page, page_size)
    user = optional_user(request, s)
    if user:
        registered = set(s.scalars(select(CompetitionRegistration.collection_id).where(
            CompetitionRegistration.user_id == user.id
        )).all())
        for item in items:
            item["registered"] = item["id"] in registered
    return {"competitions": items, "pagination": pagination}


@app.post("/api/competitions/{collection_id}/register")
def register_competition(collection_id: int, u: User = Depends(me), s: Session = Depends(db)):
    if not u.verified:
        raise HTTPException(403, "Verify your account before registering")
    collection = s.get(Collection, collection_id)
    if not collection or not collection.published or not collection.is_competition or collection.visibility != "public":
        raise HTTPException(404, "Competition not found")
    if utc_timestamp(collection.ends_at) is not None and time.time() >= utc_timestamp(collection.ends_at):
        raise HTTPException(409, "Registration has ended")
    existing = s.scalar(select(CompetitionRegistration).where(
        CompetitionRegistration.user_id == u.id, CompetitionRegistration.collection_id == collection.id
    ))
    if existing:
        return {"registered": True, "collection_id": collection.id, "created_at": iso_date(existing.created_at)}
    registration = CompetitionRegistration(user_id=u.id, collection_id=collection.id)
    s.add(registration)
    try:
        s.commit()
    except IntegrityError:
        s.rollback()
    return {"registered": True, "collection_id": collection.id}


@app.put("/api/collections/{collection_id}")
def update_owned_collection(collection_id: int, data: Import, u: User = Depends(me), s: Session = Depends(db)):
    collection = s.get(Collection, collection_id)
    if not collection or collection.owner != u.id:
        raise HTTPException(404, "Collection not found")
    metadata = collection_metadata(data)
    if data.exam_config is None:
        # Partial legacy updates must not erase flexible exam settings.
        metadata.pop("exam_config", None)
    if (metadata["published"] or metadata["is_template"] or metadata["is_competition"]) and not can_publish(u, s):
        raise HTTPException(403, "Teacher access is required to publish content")
    collection.title = data.title
    collection.questions = [question.model_dump() for question in data.questions]
    for key, value in metadata.items():
        setattr(collection, key, value)
    collection.updated_at = datetime.now(timezone.utc)
    s.commit()
    return collection_public_view(collection, s)


@app.get("/api/teacher/overview")
def teacher_overview(u: User = Depends(require_teacher), s: Session = Depends(db)):
    collections = s.scalar(select(func.count(Collection.id)).where(Collection.owner == u.id)) or 0
    published = s.scalar(select(func.count(Collection.id)).where(
        Collection.owner == u.id, Collection.published == True  # noqa: E712
    )) or 0
    attempts = s.scalar(select(func.count(Attempt.id)).join(Collection, Attempt.collection_id == Collection.id).where(
        Collection.owner == u.id
    )) or 0
    return {"collections": collections, "published": published, "attempts": attempts}


@app.get("/api/teacher/collections")
def teacher_collections(u: User = Depends(require_teacher), s: Session = Depends(db)):
    rows = s.scalars(select(Collection).where(Collection.owner == u.id).order_by(Collection.id.desc())).all()
    return {"collections": [collection_public_view(row, s) for row in rows]}


@app.get("/api/analytics")
def analytics(u: User = Depends(me), s: Session = Depends(db)):
    finalize_expired(s, owner=u.id)
    attempts = s.scalars(select(Attempt).where(
        Attempt.owner == u.id, Attempt.result.is_not(None)
    ).order_by(Attempt.id.desc()).limit(100)).all()
    topics = {}
    scores = []
    durations = []
    trend = []
    for attempt in attempts:
        result = attempt.result or {}
        score_value = result.get("score")
        if isinstance(score_value, (int, float)):
            scores.append(float(score_value))
        if attempt.duration_seconds is not None:
            durations.append(float(attempt.duration_seconds))
        trend.append({
            "id": attempt.id, "title": attempt.title, "score": score_value,
            "completed_at": iso_date(attempt.completed_at), "duration_seconds": attempt.duration_seconds,
        })
        rows = result.get("rows") or []
        for index, question in enumerate(attempt.snapshot or []):
            row = rows[index] if index < len(rows) else {}
            topic = question.get("topic") or row.get("topic") or "General"
            bucket = topics.setdefault(topic, {"topic": topic, "questions": 0, "answered": 0, "correct": 0, "earned": 0.0, "possible": 0.0})
            bucket["questions"] += 1
            bucket["possible"] += float(question.get("marks") or 0)
            status = row.get("status")
            if status != "unanswered":
                bucket["answered"] += 1
            if status == "correct":
                bucket["correct"] += 1
            bucket["earned"] += float(row.get("marks") or 0)
    topic_rows = []
    for bucket in topics.values():
        bucket["accuracy"] = round(100 * bucket["correct"] / bucket["answered"], 1) if bucket["answered"] else 0
        bucket["earned"] = round(bucket["earned"], 2)
        bucket["possible"] = round(bucket["possible"], 2)
        topic_rows.append(bucket)
    topic_rows.sort(key=lambda row: (row["accuracy"], -row["questions"], row["topic"]))
    return {
        "summary": {
            "completed": len(scores), "average_score": round(sum(scores) / len(scores), 2) if scores else None,
            "best_score": max(scores) if scores else None,
            "average_duration_seconds": round(sum(durations) / len(durations), 1) if durations else None,
            "total_questions": sum(row["questions"] for row in topic_rows),
        },
        "topics": topic_rows,
        "trend": list(reversed(trend)),
    }


@app.get("/api/public/profiles/{username}")
def public_profile(username: str, s: Session = Depends(db)):
    settings = s.get(SiteSettings, 1)
    if not settings or not settings.public_profiles_enabled:
        raise HTTPException(404, "Public profile not found")
    profile = s.scalar(select(Profile).where(func.lower(Profile.username) == username.lower()))
    if not profile or not profile.public_visible:
        raise HTTPException(404, "Public profile not found")
    user = s.get(User, profile.user_id)
    if not user or not user.verified:
        raise HTTPException(404, "Public profile not found")
    # Opting in to a public profile must not disclose titles or results from
    # private examinations. Only attempts tied to currently public collections
    # contribute to the public aggregate and recent-result list.
    attempts = s.scalars(select(Attempt).join(
        Collection, Attempt.collection_id == Collection.id
    ).where(
        Attempt.owner == user.id,
        Attempt.result.is_not(None),
        Collection.published == True,  # noqa: E712
        Collection.visibility == "public",
    ).order_by(Attempt.id.desc()).limit(10)).all()
    scores = [float((attempt.result or {}).get("score") or 0) for attempt in attempts]
    return {
        "profile": {
            "full_name": profile.full_name, "username": profile.username, "avatar": profile.avatar,
            "bio": profile.bio if profile.show_bio else "",
            "institute": profile.institute if profile.show_institute else None,
            "class_name": profile.class_name if profile.show_class else None,
            "created_at": iso_date(profile.created_at),
        },
        "stats": {"completed_attempts": len(scores), "best_score": max(scores) if scores else None,
                  "average_score": round(sum(scores) / len(scores), 2) if scores else None},
        "recent_attempts": [{"title": attempt.title, "score": (attempt.result or {}).get("score"),
                             "completed_at": iso_date(attempt.completed_at)} for attempt in attempts],
    }
