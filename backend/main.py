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

class Base(DeclarativeBase): pass
class User(Base):
    __tablename__ = "users"
    id: Mapped[int] = mapped_column(primary_key=True)
    email: Mapped[str] = mapped_column(unique=True)
    password: Mapped[str]
    verified: Mapped[bool] = mapped_column(default=False)
    session: Mapped[int] = mapped_column(default=0)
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
    return {"email": u.email, "profile": profile_view(s.get(Profile, u.id))}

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
    if not u or not u.verified:
        u = u or User(email=email)
        u.password = ph.hash(c.password)
        s.add(u)
        s.flush()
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
    return {"email": u.email}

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
