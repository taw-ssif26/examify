import os
from urllib.parse import parse_qs, urlparse

os.environ["DATABASE_URL"] = "sqlite:////tmp/examify_test.db"
if os.path.exists("/tmp/examify_test.db"):
    os.remove("/tmp/examify_test.db")

import pytest
from fastapi.testclient import TestClient

import main

PASSWORD = "password123"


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

    def make_verified_client(email):
        client = TestClient(main.app)
        clients.append(client)
        credentials = {"email": email, "password": PASSWORD}
        response = client.post("/api/register", json=credentials)
        assert response.status_code == 200, response.text
        token = parse_qs(urlparse(link_sink[email]).query)["verify"][0]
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
