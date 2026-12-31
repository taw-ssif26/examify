import os
from urllib.parse import parse_qs, urlparse

os.environ["DATABASE_URL"] = "sqlite:////tmp/examify_test.db"
if os.path.exists("/tmp/examify_test.db"):
    os.remove("/tmp/examify_test.db")

import pytest
from fastapi.testclient import TestClient

import main

PASSWORD = "password123"
AVATAR = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII="


def profile_data(**overrides):
    data = {
        "full_name": "Test Student",
        "class_name": "HSC",
        "institute": "Test Institute",
        "bio": "Focused on academic mastery.",
        "username": None,
        "avatar": None,
    }
    data.update(overrides)
    return data


@pytest.fixture(autouse=True)
def clean_state():
    """Keep each test independent without changing the application's schema."""
    with main.Session(main.engine) as session:
        for table in reversed(main.Base.metadata.sorted_tables):
            session.execute(table.delete())
        session.commit()
    main.hits.clear()


@pytest.fixture
def link_sink(monkeypatch):
    links = {}
    monkeypatch.setattr(main, "send_link", lambda email, link: links.__setitem__(email, link))
    return links


@pytest.fixture
def client_factory(link_sink):
    clients = []

    def make_verified_client(email, **profile_overrides):
        client = TestClient(main.app)
        clients.append(client)
        profile = profile_data(**profile_overrides)
        if "username" not in profile_overrides:
            profile["username"] = f"student_{len(clients)}"
        registration = {"email": email, "password": PASSWORD, **profile}
        response = client.post("/api/register", json=registration)
        assert response.status_code == 200, response.text
        token = parse_qs(urlparse(link_sink[email]).query)["verify"][0]
        credentials = {"email": email, "password": PASSWORD}
        response = client.post("/api/login", json={**credentials, "token": token})
        assert response.status_code == 200, response.text
        return client

    yield make_verified_client
    for client in clients:
        client.close()


def make_collection(client, title, questions):
    response = client.post("/api/collections", json={
        "schema_version": "1.0", "title": title, "questions": questions,
    })
    assert response.status_code == 200, response.text
    return response.json()["id"]


def start_attempt(client, collection_id, minutes=0):
    response = client.post("/api/attempts", json={
        "collection_id": collection_id, "minutes": minutes, "shuffle": False,
    })
    assert response.status_code == 200, response.text
    return response.json()


def mcq(answer="B", negative_marks=0.25):
    return {
        "type": "mcq", "question": "Unit of force?", "answer": answer,
        "options": [{"id": "A", "text": "J"}, {"id": "B", "text": "N"}],
        "accepted": [], "tolerance": 0, "explanation": "Newton is the SI unit.",
        "marks": 1, "negative_marks": negative_marks,
    }


def test_flow(client_factory, link_sink):
    client = client_factory("a@example.com")
    collection_id = make_collection(client, "Physics", [mcq()])
    attempt = start_attempt(client, collection_id, minutes=1)
    assert "answer" not in attempt["questions"][0]
    url = f"/api/attempts/{attempt['id']}"

    assert client.put(url + "/answer", json={"index": 0, "value": "A"}).status_code == 200
    assert client.post(url + "/submit").json()["result"]["score"] == -0.25
    assert client.post(url + "/submit").json()["result"]["score"] == -0.25
    assert client.put(url + "/answer", json={"index": 0, "value": "B"}).status_code == 409


def test_timer_expiry_scores_on_server_reload(client_factory, link_sink):
    client = client_factory("timer@example.com")
    collection_id = make_collection(client, "Timed physics", [mcq(answer="B", negative_marks=0)])
    attempt = start_attempt(client, collection_id, minutes=1)
    attempt_id = attempt["id"]
    url = f"/api/attempts/{attempt_id}"
    assert client.put(url + "/answer", json={"index": 0, "value": "B"}).status_code == 200
    recovered = client.get(url).json()
    assert recovered["answers"]["0"] == "B"
    assert "answer" not in recovered["questions"][0]

    # Move the persisted deadline into the past instead of sleeping in the test.
    with main.Session(main.engine) as session:
        stored = session.get(main.Attempt, attempt_id)
        stored.deadline = main.time.time() - 4
        session.commit()

    response = client.get(url)
    assert response.status_code == 200, response.text
    expired = response.json()
    assert expired["remaining"] == 0
    assert expired["result"]["score"] == 1
    assert expired["result"]["rows"][0]["status"] == "correct"
    assert "answer" in expired["questions"][0]
    assert client.put(url + "/answer", json={"index": 0, "value": "A"}).status_code == 409
    assert client.post(url + "/submit").json()["result"]["score"] == 1
    assert client.get("/api/home").json()["attempts"][0]["score"] == 1


def test_deadline_rejects_late_answers_and_submission_scores(client_factory, link_sink):
    client = client_factory("deadline@example.com")
    collection_id = make_collection(client, "Deadline physics", [mcq(answer="B", negative_marks=0)])
    attempt = start_attempt(client, collection_id, minutes=1)
    url = f"/api/attempts/{attempt['id']}"
    assert client.put(url + "/answer", json={"index": 0, "value": "B"}).status_code == 200

    with main.Session(main.engine) as session:
        stored = session.get(main.Attempt, attempt["id"])
        stored.deadline = main.time.time() - 1
        session.commit()

    # A late answer must not change the result, even inside the old grace window.
    assert client.put(url + "/answer", json={"index": 0, "value": "A"}).status_code == 409
    result = client.post(url + "/submit", json={}).json()
    assert result["result"]["score"] == 1
    assert result["result"]["rows"][0]["status"] == "correct"
    assert client.put(url + "/answer", json={"index": 0, "value": "A"}).status_code == 409


def test_text_and_numeric_scoring(client_factory, link_sink):
    client = client_factory("scoring@example.com")
    questions = [
        {
            "type": "text", "question": "Which city is the capital of Bangladesh?",
            "options": [], "answer": "Dhaka", "accepted": ["Dhaka city"],
            "tolerance": 0, "explanation": "Dhaka is the capital.", "marks": 2,
            "negative_marks": 0.5,
        },
        {
            "type": "numeric", "question": "What is 40 + 2.5?", "options": [],
            "answer": "42.5", "accepted": [], "tolerance": 0.5,
            "explanation": "40 + 2.5 = 42.5.", "marks": 3, "negative_marks": 1,
        },
    ]
    collection_id = make_collection(client, "Mixed scoring", questions)
    attempt = start_attempt(client, collection_id)
    url = f"/api/attempts/{attempt['id']}"
    assert client.put(url + "/answer", json={"index": 0, "value": "  dHaKa   CiTy  "}).status_code == 200
    assert client.put(url + "/answer", json={"index": 1, "value": "42.7"}).status_code == 200
    result = client.post(url + "/submit").json()["result"]
    assert result["score"] == 5
    assert [row["status"] for row in result["rows"]] == ["correct", "correct"]

    second = start_attempt(client, collection_id)
    second_url = f"/api/attempts/{second['id']}"
    client.put(second_url + "/answer", json={"index": 0, "value": "Chattogram"})
    client.put(second_url + "/answer", json={"index": 1, "value": "not-a-number"})
    result = client.post(second_url + "/submit").json()["result"]
    assert result["score"] == -1.5
    assert [row["status"] for row in result["rows"]] == ["incorrect", "incorrect"]


def test_attempt_and_collection_access_is_owner_only(client_factory, link_sink):
    owner = client_factory("owner@example.com")
    other = client_factory("other@example.com")
    collection_id = make_collection(owner, "Private collection", [mcq()])
    attempt = start_attempt(owner, collection_id)
    attempt_url = f"/api/attempts/{attempt['id']}"

    assert other.get(attempt_url).status_code == 404
    assert other.put(attempt_url + "/answer", json={"index": 0, "value": "B"}).status_code == 404
    assert other.post(attempt_url + "/submit", json={}).status_code == 404
    response = other.post("/api/attempts", json={"collection_id": collection_id, "shuffle": False})
    assert response.status_code == 404
    assert other.get("/api/home").json() == {"collections": [], "attempts": []}
    assert owner.get(attempt_url).status_code == 200


def test_detailed_profile_registration_and_edit(client_factory):
    client = client_factory(
        "profile@example.com",
        full_name="Amina Rahman",
        class_name="Class 12",
        institute="Feni College",
        bio="Preparing for university admission.",
        username="amina_r",
        avatar=AVATAR,
    )
    me = client.get("/api/me").json()
    assert me["email"] == "profile@example.com"
    assert me["profile"]["full_name"] == "Amina Rahman"
    assert me["profile"]["class_name"] == "Class 12"
    assert me["profile"]["institute"] == "Feni College"
    assert me["profile"]["username"] == "amina_r"
    assert me["profile"]["avatar"] == AVATAR
    assert me["profile"]["created_at"]

    updated = client.put("/api/profile", json=profile_data(
        full_name="Amina R. Rahman",
        class_name="HSC",
        institute="Feni Science College",
        bio="Updated academic profile.",
        username="amina_updated",
        avatar=None,
    ))
    assert updated.status_code == 200, updated.text
    assert updated.json()["profile"]["full_name"] == "Amina R. Rahman"
    assert updated.json()["profile"]["institute"] == "Feni Science College"
    assert updated.json()["profile"]["username"] == "amina_updated"
    assert updated.json()["profile"]["avatar"] is None

    invalid_avatar = client.put("/api/profile", json=profile_data(
        username="amina_updated", avatar="data:image/svg+xml;base64,PHN2Zz4=",
    ))
    assert invalid_avatar.status_code == 422

    other = client_factory("profile-other@example.com")
    duplicate = other.put("/api/profile", json=profile_data(username="amina_updated"))
    assert duplicate.status_code == 409


def test_existing_user_can_create_missing_profile(client_factory):
    client = client_factory("legacy@example.com")
    with main.Session(main.engine) as session:
        user = session.scalar(main.select(main.User).where(main.User.email == "legacy@example.com"))
        session.delete(session.get(main.Profile, user.id))
        session.commit()

    assert client.get("/api/me").json()["profile"] is None
    response = client.put("/api/profile", json=profile_data(
        full_name="Legacy Student",
        class_name="Class 11",
        institute="Legacy Institute",
        username="legacy_student",
    ))
    assert response.status_code == 200, response.text
    assert response.json()["profile"]["full_name"] == "Legacy Student"
    assert client.get("/api/profile").json()["profile"]["institute"] == "Legacy Institute"


def test_registration_requires_academic_details(link_sink):
    client = TestClient(main.app)
    try:
        response = client.post("/api/register", json={"email": "incomplete@example.com", "password": PASSWORD})
        assert response.status_code == 422
    finally:
        client.close()
