import os
import sqlite3
import subprocess
import sys
import threading
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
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


def set_role(email, role):
    with main.Session(main.engine) as session:
        user = session.scalar(main.select(main.User).where(main.User.email == email))
        assert user is not None
        user_id = user.id
        row = session.get(main.UserRole, user_id)
        if row is None:
            row = main.UserRole(user_id=user_id, role=role)
            session.add(row)
        else:
            row.role = role
        session.commit()
        return user_id


def mcq(answer="B", negative_marks=0.25):
    return {
        "type": "mcq", "question": "Unit of force?", "answer": answer,
        "options": [{"id": "A", "text": "J"}, {"id": "B", "text": "N"}],
        "accepted": [], "tolerance": 0, "explanation": "Newton is the SI unit.",
        "marks": 1, "negative_marks": negative_marks,
    }


def flex_config(**overrides):
    config = {
        "mode": "batch", "timing": "none", "batch_minutes": 0,
        "question_seconds": 60, "question_order": "serial",
        "option_order": "original", "count": 0, "answer_mode": "editable",
        "feedback": "final", "negative_marking": True,
    }
    config.update(overrides)
    return config


def make_flex_collection(client, questions, config):
    response = client.post("/api/collections", json={
        "schema_version": "1.0", "title": "Flexible exam",
        "questions": questions, "exam_config": config,
    })
    assert response.status_code == 200, response.text
    return response.json()["id"]


def start_flex_attempt(client, collection_id, config):
    response = client.post("/api/attempts", json={
        "collection_id": collection_id, "exam_config": config,
    })
    assert response.status_code == 200, response.text
    return response.json()


def test_batch_exam_supports_references_subset_and_disabled_negative_marking(client_factory):
    client = client_factory("batch-flex@example.com")
    questions = [mcq(answer="B", negative_marks=0.5), mcq(answer="A", negative_marks=0.5)]
    questions[0]["reference"] = "CTG Board 26"
    config = flex_config(count=1, negative_marking=False)
    collection_id = make_flex_collection(client, questions, config)
    attempt = start_flex_attempt(client, collection_id, config)
    assert len(attempt["questions"]) == 1
    assert attempt["questions"][0]["reference"] == "CTG Board 26"
    assert "answer" not in attempt["questions"][0]
    assert attempt["exam_config"]["negative_marking"] is False
    url = f"/api/attempts/{attempt['id']}"
    assert client.put(url + "/answer", json={"index": 0, "value": "A"}).status_code == 200
    result = client.post(url + "/submit").json()
    assert result["result"]["score"] == 0
    assert result["result"]["rows"][0]["status"] == "incorrect"
    assert result["questions"][0]["reference"] == "CTG Board 26"


def test_sequential_submission_locks_answers_and_releases_only_submitted_feedback(client_factory):
    client = client_factory("sequential-flex@example.com")
    questions = [mcq(answer="B"), mcq(answer="A")]
    config = flex_config(
        mode="sequential", feedback="immediate", answer_mode="lock_on_answer",
    )
    collection_id = make_flex_collection(client, questions, config)
    attempt = start_flex_attempt(client, collection_id, config)
    assert attempt["current_index"] == 0
    url = f"/api/attempts/{attempt['id']}"
    assert client.put(url + "/answer", json={"index": 0, "value": "A"}).status_code == 200
    assert client.put(url + "/answer", json={"index": 0, "value": "B"}).status_code == 409
    checked = client.post(url + "/questions/0/submit")
    assert checked.status_code == 200, checked.text
    data = checked.json()
    assert data["current_index"] == 1
    assert data["submitted"] == [0]
    assert data["feedbacks"]["0"]["correct_answer"] == "N"
    assert "answer" not in data["questions"][1]
    assert client.put(url + "/answer", json={"index": 0, "value": "B"}).status_code == 409
    finished = client.post(url + "/questions/1/submit").json()
    assert finished["result"] is not None
    assert finished["result"]["rows"][0]["status"] == "incorrect"


def test_sequential_question_timer_automatically_submits_and_advances(client_factory):
    client = client_factory("question-timer-flex@example.com")
    config = flex_config(mode="sequential", timing="question", question_seconds=60)
    collection_id = make_flex_collection(client, [mcq(), mcq(answer="A")], config)
    attempt = start_flex_attempt(client, collection_id, config)
    url = f"/api/attempts/{attempt['id']}"
    with main.Session(main.engine) as session:
        stored = session.get(main.Attempt, attempt["id"])
        progress = main.attempt_progress(stored)
        progress["question_deadlines"]["0"] = main.time.time() - 1
        stored.progress = progress
        session.commit()
    advanced = client.get(url)
    assert advanced.status_code == 200, advanced.text
    data = advanced.json()
    assert data["result"] is None
    assert data["current_index"] == 1
    assert data["submitted"] == [0]
    assert data["result"] is None
    with main.Session(main.engine) as session:
        stored = session.get(main.Attempt, attempt["id"])
        progress = main.attempt_progress(stored)
        progress["question_deadlines"]["1"] = main.time.time() - 1
        stored.progress = progress
        session.commit()
    finished = client.get(url).json()
    assert finished["result"] is not None
    assert finished["result"]["rows"][0]["status"] == "unanswered"


def test_batch_question_timers_expire_independently(client_factory):
    client = client_factory("batch-question-timer@example.com")
    config = flex_config(mode="batch", timing="question", feedback="immediate")
    collection_id = make_flex_collection(client, [mcq(), mcq(answer="A")], config)
    attempt = start_flex_attempt(client, collection_id, config)
    url = f"/api/attempts/{attempt['id']}"
    with main.Session(main.engine) as session:
        stored = session.get(main.Attempt, attempt["id"])
        progress = main.attempt_progress(stored)
        progress["question_deadlines"]["0"] = main.time.time() - 1
        stored.progress = progress
        session.commit()
    data = client.get(url).json()
    assert data["result"] is None
    assert data["submitted"] == [0]
    assert "0" in data["feedbacks"]
    assert data["question_remaining"]["1"] > 0
    assert client.post(url + "/submit").json()["result"] is not None


def test_flexible_exam_rejects_incompatible_timer_configuration(client_factory):
    client = client_factory("invalid-flex@example.com")
    collection_id = make_flex_collection(client, [mcq()], flex_config())
    response = client.post("/api/attempts", json={
        "collection_id": collection_id,
        "exam_config": flex_config(mode="classic", timing="question"),
    })
    assert response.status_code == 422
    response = client.post("/api/attempts", json={
        "collection_id": collection_id,
        "exam_config": flex_config(timing="batch", batch_minutes=0),
    })
    assert response.status_code == 422


def test_public_attempt_cannot_override_creator_exam_config(client_factory):
    teacher = client_factory("config-teacher@example.com")
    student = client_factory("config-student@example.com")
    set_role("config-teacher@example.com", "teacher")
    config = flex_config(mode="batch", question_order="serial")
    questions = [mcq(), mcq(answer="A")]
    questions[0]["question"] = "First serial question"
    questions[1]["question"] = "Second serial question"
    response = teacher.post("/api/collections", json={
        "schema_version": "1.0", "title": "Creator controlled public exam",
        "questions": questions, "exam_config": config,
        "published": True, "visibility": "public",
    })
    assert response.status_code == 200, response.text
    collection_id = response.json()["id"]
    forbidden = student.post("/api/attempts", json={
        "collection_id": collection_id,
        "exam_config": flex_config(mode="sequential"),
    })
    assert forbidden.status_code == 403
    started = student.post("/api/attempts", json={"collection_id": collection_id})
    assert started.status_code == 200, started.text
    assert started.json()["exam_config"]["mode"] == "batch"
    assert [question["question"] for question in started.json()["questions"]] == [
        "First serial question", "Second serial question",
    ]


def test_one_and_all_supports_both_views_without_early_finalization(client_factory):
    client = client_factory("one-and-all-flex@example.com")
    questions = [mcq(answer="B", negative_marks=0), mcq(answer="A", negative_marks=0)]
    config = flex_config(mode="one_and_all", feedback="immediate")
    collection_id = make_flex_collection(client, questions, config)
    attempt = start_flex_attempt(client, collection_id, config)
    assert attempt["exam_config"]["mode"] == "one_and_all"
    url = f"/api/attempts/{attempt['id']}"

    # The scrolling view can answer a later question before the single-view
    # current question is checked. Both views use the same answer snapshot.
    assert client.put(url + "/answer", json={"index": 1, "value": "A"}).status_code == 200
    assert client.put(url + "/answer", json={"index": 0, "value": "B"}).status_code == 200
    first_check = client.post(url + "/questions/0/submit")
    assert first_check.status_code == 200, first_check.text
    data = first_check.json()
    assert data["result"] is None
    assert data["submitted"] == [0]
    assert data["answers"]["1"] == "A"
    assert data["feedbacks"]["0"]["status"] == "correct"
    assert "1" not in data["feedbacks"]

    second_check = client.post(url + "/questions/1/submit").json()
    assert second_check["result"] is None
    assert second_check["submitted"] == [0, 1]
    assert client.put(url + "/answer", json={"index": 0, "value": "A"}).status_code == 409
    finished = client.post(url + "/submit").json()
    assert finished["result"]["score"] == 2
    assert [row["status"] for row in finished["result"]["rows"]] == ["correct", "correct"]


def test_batch_question_checks_do_not_finalize_exam(client_factory):
    client = client_factory("batch-final-submission@example.com")
    config = flex_config(mode="batch", feedback="immediate")
    collection_id = make_flex_collection(client, [mcq(answer="B"), mcq(answer="A")], config)
    attempt = start_flex_attempt(client, collection_id, config)
    url = f"/api/attempts/{attempt['id']}"
    assert client.put(url + "/answer", json={"index": 0, "value": "B"}).status_code == 200
    assert client.put(url + "/answer", json={"index": 1, "value": "A"}).status_code == 200
    assert client.post(url + "/questions/0/submit").json()["result"] is None
    checked_all = client.post(url + "/questions/1/submit").json()
    assert checked_all["result"] is None
    assert checked_all["submitted"] == [0, 1]
    assert client.post(url + "/submit").json()["result"]["score"] == 2


def test_one_and_all_question_timers_expire_independently(client_factory):
    client = client_factory("one-and-all-timer@example.com")
    config = flex_config(mode="one_and_all", timing="question", question_seconds=60, feedback="immediate")
    collection_id = make_flex_collection(client, [mcq(), mcq(answer="A")], config)
    attempt = start_flex_attempt(client, collection_id, config)
    assert set(attempt["question_remaining"]) == {"0", "1"}
    url = f"/api/attempts/{attempt['id']}"
    with main.Session(main.engine) as session:
        stored = session.get(main.Attempt, attempt["id"])
        progress = main.attempt_progress(stored)
        progress["question_deadlines"]["0"] = main.time.time() - 1
        stored.progress = progress
        session.commit()
    data = client.get(url).json()
    assert data["result"] is None
    assert data["submitted"] == [0]
    assert "0" not in data["question_remaining"]
    assert data["question_remaining"]["1"] > 0
    assert data["feedbacks"]["0"]["status"] == "unanswered"
    assert client.post(url + "/submit").json()["result"] is not None


def test_editable_answers_can_switch_before_submission(client_factory):
    client = client_factory("editable-switch@example.com")
    config = flex_config(mode="batch", answer_mode="editable", feedback="final")
    collection_id = make_flex_collection(client, [mcq(answer="B", negative_marks=0)], config)
    attempt = start_flex_attempt(client, collection_id, config)
    url = f"/api/attempts/{attempt['id']}"
    assert client.put(url + "/answer", json={"index": 0, "value": "A"}).status_code == 200
    assert client.put(url + "/answer", json={"index": 0, "value": "B"}).status_code == 200
    assert client.get(url).json()["answers"]["0"] == "B"
    assert client.post(url + "/submit").json()["result"]["score"] == 1


def test_lock_on_answer_leaves_text_editable_until_submission(client_factory):
    client = client_factory("text-lock-on-answer@example.com")
    question = mcq(answer="B")
    question.update({"type": "text", "options": [], "answer": "expected", "answer_mode": "lock_on_answer"})
    config = flex_config(mode="batch", answer_mode="lock_on_answer")
    collection_id = make_flex_collection(client, [question], config)
    attempt = start_flex_attempt(client, collection_id, config)
    url = f"/api/attempts/{attempt['id']}"
    assert client.put(url + "/answer", json={"index": 0, "value": "draft"}).status_code == 200
    assert client.put(url + "/answer", json={"index": 0, "value": "expected"}).status_code == 200
    assert client.get(url).json()["answers"]["0"] == "expected"
    assert client.post(url + "/submit").json()["result"]["score"] == 1


def test_final_only_feedback_and_serial_subset(client_factory):
    client = client_factory("final-feedback-subset@example.com")
    questions = [mcq(answer="B"), mcq(answer="A")]
    questions[0]["question"] = "First serial question"
    questions[0]["explanation"] = "This explanation must stay hidden."
    questions[1]["question"] = "Second serial question"
    config = flex_config(mode="batch", feedback="final", count=1, question_order="serial")
    collection_id = make_flex_collection(client, questions, config)
    attempt = start_flex_attempt(client, collection_id, config)
    assert [question["question"] for question in attempt["questions"]] == ["First serial question"]
    assert "answer" not in attempt["questions"][0]
    assert "explanation" not in attempt["questions"][0]
    assert attempt["feedbacks"] == {}
    url = f"/api/attempts/{attempt['id']}"
    assert client.put(url + "/answer", json={"index": 0, "value": "B"}).status_code == 200
    checked = client.post(url + "/questions/0/submit").json()
    assert checked["result"] is None
    assert checked["feedbacks"] == {}
    assert "answer" not in checked["questions"][0]
    finished = client.post(url + "/submit").json()
    assert finished["result"]["score"] == 1
    assert finished["questions"][0]["answer"] == "B"
    assert finished["questions"][0]["explanation"] == "This explanation must stay hidden."


def test_random_question_order_is_captured_in_attempt_snapshot(client_factory, monkeypatch):
    client = client_factory("random-order-snapshot@example.com")
    questions = [mcq(answer="B"), mcq(answer="A"), mcq(answer="B")]
    for index, question in enumerate(questions):
        question["question"] = f"Question {index}"
    config = flex_config(mode="batch", question_order="random", option_order="original")
    collection_id = make_flex_collection(client, questions, config)
    monkeypatch.setattr(main.random, "shuffle", lambda values: values.reverse())
    attempt = start_flex_attempt(client, collection_id, config)
    assert [question["question"] for question in attempt["questions"]] == [
        "Question 2", "Question 1", "Question 0",
    ]
    assert attempt["exam_config"]["question_order"] == "random"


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


def test_expired_attempt_duration_ends_at_deadline(client_factory):
    client = client_factory("duration-deadline@example.com")
    collection_id = make_collection(client, "Deadline duration", [mcq(answer="B", negative_marks=0)])
    attempt = start_attempt(client, collection_id, minutes=1)
    deadline = main.time.time() - 60
    with main.Session(main.engine) as session:
        stored = session.get(main.Attempt, attempt["id"])
        stored.deadline = deadline
        stored.started_at = main.datetime.fromtimestamp(deadline - 60, main.timezone.utc)
        session.commit()
    response = client.get(f"/api/attempts/{attempt['id']}")
    assert response.status_code == 200, response.text
    data = response.json()
    assert 58 <= data["duration_seconds"] <= 62
    completed = main.datetime.fromisoformat(data["completed_at"])
    assert abs(completed.timestamp() - deadline) < 2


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


def test_public_registration_cannot_choose_role(client_factory):
    client = client_factory("escalation@example.com", role="super_admin")
    assert client.get("/api/me").json()["role"] == "student"
    assert client.get("/api/admin/overview").status_code == 403


def test_admin_permissions_content_management_and_audit(client_factory):
    super_client = client_factory("super@example.com")
    admin_client = client_factory("admin@example.com")
    student_client = client_factory("student@example.com")
    super_id = set_role("super@example.com", "super_admin")
    admin_id = set_role("admin@example.com", "admin")
    student_id = set_role("student@example.com", "student")

    assert super_client.get("/api/me").json()["role"] == "super_admin"
    assert admin_client.get("/api/me").json()["role"] == "admin"
    assert student_client.get("/api/admin/users").status_code == 403
    assert student_client.get("/api/admin/collections").status_code == 403
    assert admin_client.get("/api/admin/users").status_code == 200
    assert admin_client.patch(f"/api/admin/users/{student_id}/role", json={"role": "admin"}).status_code == 403

    collection_id = make_collection(student_client, "Student physics", [mcq()])
    start_attempt(student_client, collection_id)
    detail = admin_client.get(f"/api/admin/collections/{collection_id}")
    assert detail.status_code == 200
    assert detail.json()["owner_email"] == "student@example.com"
    assert len(detail.json()["questions"]) == 1

    updated = admin_client.put(f"/api/admin/collections/{collection_id}", json={
        "schema_version": "1.0", "title": "Moderated physics",
        "questions": [mcq(answer="B", negative_marks=0)],
    })
    assert updated.status_code == 200, updated.text
    assert updated.json()["title"] == "Moderated physics"
    assert admin_client.get("/api/admin/attempts").json()["attempts"][0]["owner_email"] == "student@example.com"

    promoted = super_client.patch(f"/api/admin/users/{student_id}/role", json={"role": "admin"})
    assert promoted.status_code == 200, promoted.text
    assert promoted.json()["role"] == "admin"
    assert student_client.get("/api/me").json()["role"] == "admin"
    assert student_client.get("/api/admin/overview").status_code == 200

    # A role change cannot remove the final super admin.
    assert super_client.patch(f"/api/admin/users/{super_id}/role", json={"role": "student"}).status_code == 409
    assert super_client.patch(f"/api/admin/users/{admin_id}/role", json={"role": "owner"}).status_code == 422

    assert admin_client.delete(f"/api/admin/collections/{collection_id}").status_code == 200
    assert admin_client.get(f"/api/admin/collections/{collection_id}").status_code == 404
    # Attempt snapshots survive collection moderation.
    assert len(admin_client.get("/api/admin/attempts").json()["attempts"]) == 1

    actions = {entry["action"] for entry in super_client.get("/api/admin/audit").json()["audit"]}
    assert {"collection.updated", "collection.deleted", "user.role_changed"} <= actions


def test_staff_role_requires_verified_account(client_factory):
    super_client = client_factory("super-verified@example.com")
    client_factory("unverified-staff@example.com")
    set_role("super-verified@example.com", "super_admin")
    target_id = set_role("unverified-staff@example.com", "student")
    with main.Session(main.engine) as session:
        target = session.scalar(main.select(main.User).where(main.User.email == "unverified-staff@example.com"))
        target.verified = False
        session.commit()
    response = super_client.patch(f"/api/admin/users/{target_id}/role", json={"role": "admin"})
    assert response.status_code == 409


def test_missing_role_row_fails_closed_to_student(client_factory):
    client = client_factory("missing-role@example.com")
    with main.Session(main.engine) as session:
        user = session.scalar(main.select(main.User).where(main.User.email == "missing-role@example.com"))
        session.delete(session.get(main.UserRole, user.id))
        session.commit()
    assert client.get("/api/me").json()["role"] == "student"
    assert client.get("/api/admin/overview").status_code == 403


def test_admin_can_manage_profiles_sessions_and_attempts(client_factory):
    admin_client = client_factory("manager@example.com")
    student_client = client_factory("managed-student@example.com")
    admin_id = set_role("manager@example.com", "admin")
    student_id = set_role("managed-student@example.com", "student")

    updated = admin_client.put(f"/api/admin/users/{student_id}/profile", json=profile_data(
        full_name="Managed Student",
        class_name="HSC",
        institute="Managed Institute",
        bio="Managed by an administrator.",
        username="managed_student",
    ))
    assert updated.status_code == 200, updated.text
    assert updated.json()["profile"]["full_name"] == "Managed Student"
    assert student_client.get("/api/me").json()["profile"]["institute"] == "Managed Institute"

    collection_id = make_collection(student_client, "Attempt moderation", [mcq()])
    attempt = start_attempt(student_client, collection_id)
    attempt_id = attempt["id"]
    assert admin_client.delete(f"/api/admin/attempts/{attempt_id}").status_code == 200
    assert student_client.get(f"/api/attempts/{attempt_id}").status_code == 404

    assert admin_client.post(f"/api/admin/users/{admin_id}/session").status_code == 409
    assert admin_client.post(f"/api/admin/users/{student_id}/session").status_code == 200
    assert student_client.get("/api/home").status_code == 401

    actions = {entry["action"] for entry in admin_client.get("/api/admin/audit").json()["audit"]}
    assert {"user.profile_updated", "attempt.deleted", "user.session_revoked"} <= actions


def test_admin_can_toggle_registration_and_preserve_verification_resend(client_factory):
    admin_client = client_factory("settings-admin@example.com")
    set_role("settings-admin@example.com", "admin")
    assert admin_client.get("/api/admin/settings").json()["registration_enabled"] is True

    resend_client = TestClient(main.app)
    blocked_client = TestClient(main.app)
    enabled_client = TestClient(main.app)
    try:
        resend_payload = {"email": "resend@example.com", "password": PASSWORD, **profile_data(username="resend_user")}
        assert resend_client.post("/api/register", json=resend_payload).status_code == 200
        assert admin_client.put("/api/admin/settings", json={"registration_enabled": False}).status_code == 200
        # Existing unverified accounts can still request their verification link.
        assert resend_client.post("/api/register", json=resend_payload).status_code == 200

        blocked_payload = {"email": "blocked@example.com", "password": PASSWORD, **profile_data(username="blocked_user")}
        assert blocked_client.post("/api/register", json=blocked_payload).status_code == 503

        assert admin_client.put("/api/admin/settings", json={"registration_enabled": True}).status_code == 200
        enabled_payload = {"email": "enabled@example.com", "password": PASSWORD, **profile_data(username="enabled_user")}
        assert enabled_client.post("/api/register", json=enabled_payload).status_code == 200
        assert admin_client.put("/api/admin/settings", json={"support_email": "support@example.com"}).status_code == 200
        assert admin_client.put("/api/admin/settings", json={"support_email": None}).status_code == 200
        assert admin_client.get("/api/admin/settings").json()["support_email"] is None
        assert admin_client.put("/api/admin/settings", json={"site_name": "   "}).status_code == 422
    finally:
        resend_client.close()
        blocked_client.close()
        enabled_client.close()

    actions = {entry["action"] for entry in admin_client.get("/api/admin/audit").json()["audit"]}
    assert "settings.updated" in actions


def test_registration_requires_academic_details(link_sink):
    client = TestClient(main.app)
    try:
        response = client.post("/api/register", json={"email": "incomplete@example.com", "password": PASSWORD})
        assert response.status_code == 422
    finally:
        client.close()


def test_import_rejects_blank_required_content(client_factory):
    client = client_factory("blank-import@example.com")
    payload = {
        "schema_version": "1.0",
        "title": "   ",
        "questions": [{
            "type": "text", "question": "   ", "options": [], "answer": "   ",
            "accepted": [""], "tolerance": 0, "explanation": "", "marks": 1,
            "negative_marks": 0,
        }],
    }
    response = client.post("/api/collections", json=payload)
    assert response.status_code == 422
    assert client.get("/api/home").json()["collections"] == []


def test_unsafe_numeric_values_cannot_crash_scoring(client_factory):
    client = client_factory("numeric-safety@example.com")
    question = {
        "type": "numeric", "question": "Numeric answer", "options": [],
        "answer": "1e999999999", "accepted": [], "tolerance": 0,
        "explanation": "", "marks": 1, "negative_marks": 0,
    }
    response = client.post("/api/collections", json={
        "schema_version": "1.0", "title": "Unsafe numeric", "questions": [question],
    })
    assert response.status_code == 422

    # Legacy or directly imported rows must also fail closed instead of raising
    # decimal.Overflow when a different answer is submitted.
    collection_id = make_collection(client, "Legacy numeric", [mcq()])
    with main.Session(main.engine) as session:
        collection = session.get(main.Collection, collection_id)
        collection.questions = [{
            "type": "numeric", "question": "Legacy", "options": [],
            "answer": "1e999999999", "accepted": [], "tolerance": 0,
            "explanation": "", "marks": 1, "negative_marks": 0,
        }]
        session.commit()
    attempt = start_attempt(client, collection_id)
    url = f"/api/attempts/{attempt['id']}"
    assert client.put(url + "/answer", json={"index": 0, "value": "1"}).status_code == 200
    result = client.post(url + "/submit")
    assert result.status_code == 200, result.text
    assert result.json()["result"]["rows"][0]["status"] == "incorrect"


def test_unverified_staff_role_fails_closed(client_factory):
    client = client_factory("unverified-staff@example.com")
    user_id = set_role("unverified-staff@example.com", "admin")
    with main.Session(main.engine) as session:
        user = session.get(main.User, user_id)
        user.verified = False
        session.commit()
    assert client.get("/api/admin/overview").status_code == 403
    assert client.get("/api/me").json()["role"] == "student"


def test_production_registration_requires_email_configuration(monkeypatch):
    monkeypatch.setattr(main, "LOCAL", False)
    monkeypatch.delenv("BREVO_API_KEY", raising=False)
    monkeypatch.delenv("SENDER_EMAIL", raising=False)
    client = TestClient(main.app)
    try:
        response = client.post("/api/register", json={
            "email": "no-email-config@example.com", "password": PASSWORD,
            **profile_data(username="no_email_config"),
        })
        assert response.status_code == 503
        with main.Session(main.engine) as session:
            assert session.scalar(main.select(main.User).where(
                main.User.email == "no-email-config@example.com"
            )) is None
    finally:
        client.close()


def test_home_finalizes_expired_attempt(client_factory):
    client = client_factory("lazy-expiry@example.com")
    collection_id = make_collection(client, "Expiry", [mcq(answer="B", negative_marks=0)])
    attempt = start_attempt(client, collection_id, minutes=1)
    url = f"/api/attempts/{attempt['id']}"
    assert client.put(url + "/answer", json={"index": 0, "value": "B"}).status_code == 200
    with main.Session(main.engine) as session:
        stored = session.get(main.Attempt, attempt["id"])
        stored.deadline = main.time.time() - 1
        session.commit()
    home = client.get("/api/home")
    assert home.status_code == 200
    assert home.json()["attempts"][0]["score"] == 1
    assert client.get(url).json()["result"]["score"] == 1


def test_email_delivery_failure_is_retryable(monkeypatch):
    monkeypatch.setattr(main, "LOCAL", False)
    monkeypatch.setenv("BREVO_API_KEY", "test-only-key")
    monkeypatch.setenv("SENDER_EMAIL", "sender@example.com")
    def fail_send(*_):
        raise RuntimeError("simulated delivery failure")
    monkeypatch.setattr(main, "send_link", fail_send)
    client = TestClient(main.app)
    payload = {
        "email": "retry-email@example.com", "password": PASSWORD,
        **profile_data(username="retry_email"),
    }
    try:
        assert client.post("/api/register", json=payload).status_code == 503
        with main.Session(main.engine) as session:
            user = session.scalar(main.select(main.User).where(main.User.email == "retry-email@example.com"))
            assert user is not None and not user.verified
        monkeypatch.setattr(main, "send_link", lambda *_: None)
        assert client.post("/api/register", json=payload).status_code == 200
    finally:
        client.close()


def test_empty_legacy_collection_cannot_start(client_factory):
    client = client_factory("empty-collection@example.com")
    with main.Session(main.engine) as session:
        user = session.scalar(main.select(main.User).where(main.User.email == "empty-collection@example.com"))
        session.add(main.Collection(owner=user.id, title="Empty legacy", questions=[]))
        session.commit()
        collection_id = session.scalar(main.select(main.Collection.id).where(main.Collection.title == "Empty legacy"))
    response = client.post("/api/attempts", json={"collection_id": collection_id, "shuffle": False})
    assert response.status_code == 422


def test_stats_leaderboard_and_admin_summaries_use_real_aggregates(client_factory):
    owner = client_factory("aggregate-owner@example.com")
    other = client_factory("aggregate-other@example.com")
    collection_id = make_collection(owner, "Aggregate physics", [mcq(answer="B", negative_marks=0.25)])
    first = start_attempt(owner, collection_id)
    first_url = f"/api/attempts/{first['id']}"
    assert owner.put(first_url + "/answer", json={"index": 0, "value": "B"}).status_code == 200
    assert owner.post(first_url + "/submit").json()["result"]["score"] == 1
    second = start_attempt(owner, collection_id)
    second_url = f"/api/attempts/{second['id']}"
    assert owner.put(second_url + "/answer", json={"index": 0, "value": "A"}).status_code == 200
    assert owner.post(second_url + "/submit").json()["result"]["score"] == -0.25
    other_collection = make_collection(other, "Incomplete physics", [mcq()])
    start_attempt(other, other_collection)

    anonymous = TestClient(main.app)
    try:
        assert anonymous.get("/api/stats").json() == {
            "examinations": 2, "questions": 2, "students": 2, "attempts": 2,
        }
        students = anonymous.get("/api/leaderboard").json()["students"]
        assert len(students) == 1
        assert students[0]["attempts"] == 2
        assert students[0]["score"] == 0.75
        assert students[0]["best"] == 1
        assert set(students[0]) == {"id", "name", "attempts", "score", "best"}
    finally:
        anonymous.close()

    set_role("aggregate-owner@example.com", "super_admin")
    collections = owner.get("/api/admin/collections").json()["collections"]
    aggregate_collection = next(collection for collection in collections if collection["title"] == "Aggregate physics")
    assert aggregate_collection["count"] == 1
    assert aggregate_collection["owner_email"] == "aggregate-owner@example.com"
    attempts = owner.get("/api/admin/attempts").json()["attempts"]
    assert len(attempts) == 3
    owner_attempts = [attempt for attempt in attempts if attempt["owner_id"] == aggregate_collection["owner_id"]]
    assert len(owner_attempts) == 2
    assert all(attempt["completed"] for attempt in owner_attempts)
    assert {attempt["score"] for attempt in owner_attempts} == {1, -0.25}
    assert any(not attempt["completed"] for attempt in attempts)


def test_concurrent_super_admin_demotions_keep_one(client_factory):
    client_factory("race-a@example.com")
    client_factory("race-b@example.com")
    first_id = set_role("race-a@example.com", "super_admin")
    second_id = set_role("race-b@example.com", "super_admin")
    barrier = threading.Barrier(2)

    def demote(actor_id, target_id):
        with main.Session(main.engine) as session:
            actor = session.get(main.User, actor_id)
            barrier.wait(timeout=10)
            try:
                main.change_user_role(target_id, main.RoleUpdate(role="student"), actor, session)
                return 200
            except main.HTTPException as error:
                return error.status_code

    with ThreadPoolExecutor(max_workers=2) as pool:
        statuses = list(pool.map(lambda pair: demote(*pair), [(first_id, second_id), (second_id, first_id)]))
    assert sorted(statuses) == [200, 409]
    with main.Session(main.engine) as session:
        remaining = session.scalars(main.select(main.UserRole).where(
            main.UserRole.role == "super_admin"
        )).all()
        assert len(remaining) == 1


def test_alembic_upgrades_oldest_legacy_schema_without_data_loss(tmp_path):
    database = tmp_path / "oldest-legacy.db"
    with sqlite3.connect(database) as connection:
        connection.executescript("""
            CREATE TABLE users (id INTEGER PRIMARY KEY, email VARCHAR NOT NULL UNIQUE, password VARCHAR NOT NULL, verified BOOLEAN NOT NULL, session INTEGER NOT NULL);
            CREATE TABLE collections (id INTEGER PRIMARY KEY, owner INTEGER, title VARCHAR NOT NULL, questions JSON NOT NULL);
            CREATE TABLE attempts (id INTEGER PRIMARY KEY, owner INTEGER, title VARCHAR NOT NULL, snapshot JSON NOT NULL, answers JSON, deadline FLOAT, result JSON);
            INSERT INTO users VALUES (1, 'oldest@example.com', 'legacy-hash', 1, 0);
            INSERT INTO collections VALUES (1, 1, 'Legacy collection', '[]');
            INSERT INTO attempts VALUES (1, 1, 'Legacy collection', '[]', '{}', NULL, NULL);
        """)
    environment = os.environ.copy()
    environment.update({"DATABASE_URL": f"sqlite:///{database}", "APP_ENV": "development", "EKJAM_SKIP_CREATE_ALL": "1"})
    result = subprocess.run(
        [sys.executable, "-m", "alembic", "upgrade", "head"],
        cwd=Path(__file__).parent, env=environment, capture_output=True, text=True,
    )
    assert result.returncode == 0, result.stdout + result.stderr
    with sqlite3.connect(database) as connection:
        assert connection.execute("SELECT email FROM users").fetchall() == [("oldest@example.com",)]
        assert connection.execute("SELECT title, visibility FROM collections").fetchall() == [("Legacy collection", "private")]
        assert connection.execute("SELECT version_num FROM alembic_version").fetchone()[0] == "004_contribution_batches"
        assert connection.execute("SELECT name FROM sqlite_master WHERE type='table' AND name='question_bank_entries'").fetchone() is not None
    refused = subprocess.run(
        [sys.executable, "-m", "alembic", "downgrade", "base"],
        cwd=Path(__file__).parent, env=environment, capture_output=True, text=True,
    )
    assert refused.returncode != 0
    assert "Refusing destructive downgrade" in refused.stdout + refused.stderr
    with sqlite3.connect(database) as connection:
        assert connection.execute("SELECT email FROM users").fetchall() == [("oldest@example.com",)]

    empty_database = tmp_path / "empty-migration.db"
    empty_environment = os.environ.copy()
    empty_environment.update({"DATABASE_URL": f"sqlite:///{empty_database}", "APP_ENV": "development", "EKJAM_SKIP_CREATE_ALL": "1"})
    for command in (["upgrade", "head"], ["downgrade", "base"]):
        completed = subprocess.run(
            [sys.executable, "-m", "alembic", *command],
            cwd=Path(__file__).parent, env=empty_environment, capture_output=True, text=True,
        )
        assert completed.returncode == 0, completed.stdout + completed.stderr


def test_flexible_exam_migration_upgrades_previous_revision(tmp_path):
    database = tmp_path / "previous-production.db"
    with sqlite3.connect(database) as connection:
        connection.executescript("""
            CREATE TABLE collections (id INTEGER PRIMARY KEY, owner INTEGER, title VARCHAR NOT NULL, questions JSON NOT NULL);
            CREATE TABLE attempts (id INTEGER PRIMARY KEY, owner INTEGER, title VARCHAR NOT NULL, snapshot JSON NOT NULL, answers JSON, deadline FLOAT, result JSON);
            CREATE TABLE alembic_version (version_num VARCHAR(32) NOT NULL);
            INSERT INTO alembic_version VALUES ('001_production_schema');
            INSERT INTO collections VALUES (1, 1, 'Existing collection', '[]');
            INSERT INTO attempts VALUES (1, 1, 'Existing collection', '[]', '{}', NULL, NULL);
        """)
    environment = os.environ.copy()
    environment.update({"DATABASE_URL": f"sqlite:///{database}", "APP_ENV": "development", "EKJAM_SKIP_CREATE_ALL": "1"})
    result = subprocess.run(
        [sys.executable, "-m", "alembic", "upgrade", "head"],
        cwd=Path(__file__).parent, env=environment, capture_output=True, text=True,
    )
    assert result.returncode == 0, result.stdout + result.stderr
    with sqlite3.connect(database) as connection:
        collection_columns = {row[1] for row in connection.execute("PRAGMA table_info(collections)")}
        attempt_columns = {row[1] for row in connection.execute("PRAGMA table_info(attempts)")}
        assert {"exam_config"} <= collection_columns
        assert {"exam_config", "progress"} <= attempt_columns
        assert connection.execute("SELECT exam_config FROM collections").fetchone()[0] == "{}"
        assert connection.execute("SELECT exam_config, progress FROM attempts").fetchone() == ("{}", "{}")
        assert connection.execute("SELECT version_num FROM alembic_version").fetchone()[0] == "004_contribution_batches"
        assert connection.execute("SELECT name FROM sqlite_master WHERE type='table' AND name='question_bank_entries'").fetchone() is not None


def test_bootstrap_inspection_never_creates_missing_schema(tmp_path):
    database = tmp_path / "bootstrap-inspection.db"
    environment = os.environ.copy()
    environment["DATABASE_URL"] = f"sqlite:///{database}"
    environment.pop("EKJAM_SKIP_CREATE_ALL", None)
    result = subprocess.run(
        [sys.executable, "bootstrap_super_admin.py", "--inspect-schema"],
        cwd=Path(__file__).parent, env=environment, capture_output=True, text=True,
    )
    assert result.returncode != 0
    assert "missing tables" in result.stdout + result.stderr
    with sqlite3.connect(database) as connection:
        assert connection.execute(
            "SELECT name FROM sqlite_master WHERE type = 'table'"
        ).fetchall() == []


def test_public_catalog_publishing_permissions_and_answer_hiding(client_factory):
    student = client_factory("catalog-student@example.com")
    teacher = client_factory("catalog-teacher@example.com")
    set_role("catalog-teacher@example.com", "teacher")
    private_id = make_collection(student, "Private catalog item", [mcq()])
    payload = {
        "schema_version": "1.0", "title": "Public physics", "subject": "Physics",
        "description": "A live public examination", "difficulty": "Intermediate",
        "duration_minutes": 20, "published": True, "visibility": "public",
        "questions": [mcq(answer="B")],
    }
    assert student.post("/api/collections", json=payload).status_code == 403
    response = teacher.post("/api/collections", json=payload)
    assert response.status_code == 200, response.text
    public_id = response.json()["id"]
    anonymous = TestClient(main.app)
    try:
        catalog = anonymous.get("/api/exams").json()["examinations"]
        assert any(item["id"] == public_id for item in catalog)
        detail = anonymous.get(f"/api/exams/{public_id}")
        assert detail.status_code == 200
        assert "answer" not in detail.json()["questions"][0]
        assert "accepted" not in detail.json()["questions"][0]
        with main.Session(main.engine) as session:
            collection = session.get(main.Collection, public_id)
            question = dict(collection.questions[0])
            question["correct"] = "B"
            question["solution"] = "must-not-leak"
            collection.questions = [question]
            session.commit()
        detail = anonymous.get(f"/api/exams/{public_id}")
        assert "correct" not in detail.json()["questions"][0]
        assert "solution" not in detail.json()["questions"][0]
    finally:
        anonymous.close()
    other = client_factory("catalog-other@example.com")
    assert other.post("/api/attempts", json={"collection_id": private_id}).status_code == 404
    active = other.post("/api/attempts", json={"collection_id": public_id, "shuffle": False})
    assert active.status_code == 200
    assert "correct" not in active.json()["questions"][0]
    assert "solution" not in active.json()["questions"][0]


def test_competition_registration_and_schedule(client_factory):
    teacher = client_factory("competition-teacher@example.com")
    student = client_factory("competition-student@example.com")
    set_role("competition-teacher@example.com", "teacher")
    now = main.datetime.now(main.timezone.utc)
    response = teacher.post("/api/collections", json={
        "schema_version": "1.0", "title": "Live arena", "subject": "General",
        "questions": [mcq(answer="B")], "published": True, "visibility": "public",
        "is_competition": True, "starts_at": (now - main.timedelta(hours=1)).isoformat(),
        "ends_at": (now + main.timedelta(hours=1)).isoformat(), "duration_minutes": 15,
    })
    assert response.status_code == 200, response.text
    collection_id = response.json()["id"]
    assert student.post(f"/api/competitions/{collection_id}/register", json={}).status_code == 200
    assert student.post("/api/attempts", json={"collection_id": collection_id, "shuffle": False}).status_code == 200
    events = TestClient(main.app).get("/api/competitions").json()["competitions"]
    assert any(event["id"] == collection_id and event["registered"] is False for event in events)


def test_password_reset_revokes_sessions_and_accepts_new_password(client_factory, monkeypatch):
    client = client_factory("reset@example.com")
    links = {}
    monkeypatch.setattr(main, "send_reset_link", lambda email, link: links.__setitem__(email, link))
    assert client.post("/api/auth/forgot-password", json={"email": "reset@example.com"}).status_code == 200
    raw_token = parse_qs(urlparse(links["reset@example.com"]).query)["reset"][0]
    response = client.post("/api/auth/reset-password", json={"token": raw_token, "password": "newpassword123"})
    assert response.status_code == 200, response.text
    assert client.get("/api/me").status_code == 401
    new_client = TestClient(main.app)
    try:
        assert new_client.post("/api/login", json={"email": "reset@example.com", "password": "newpassword123"}).status_code == 200
        assert new_client.post("/api/auth/reset-password", json={"token": raw_token, "password": "anotherpassword"}).status_code == 400
    finally:
        new_client.close()

    def unexpected_delivery_error(*_):
        raise ValueError("unexpected provider failure")
    monkeypatch.setattr(main, "send_reset_link", unexpected_delivery_error)
    for address in ("reset@example.com", "unknown-reset@example.com"):
        response = client.post("/api/auth/forgot-password", json={"email": address})
        assert response.status_code == 200
        assert response.json()["message"].startswith("If an account matches")


def test_topic_and_timing_analytics(client_factory):
    client = client_factory("analytics@example.com")
    question = mcq(answer="B")
    question["topic"] = "Mechanics"
    collection_id = make_collection(client, "Analytics physics", [question])
    attempt = start_attempt(client, collection_id)
    url = f"/api/attempts/{attempt['id']}"
    client.put(url + "/answer", json={"index": 0, "value": "B"})
    client.post(url + "/submit")
    data = client.get("/api/analytics").json()
    assert data["summary"]["completed"] == 1
    assert data["topics"][0]["topic"] == "Mechanics"
    assert data["topics"][0]["accuracy"] == 100
    assert data["trend"][0]["score"] == 1


def test_public_profile_is_opt_in_and_aggregate_only(client_factory):
    client = client_factory("public-profile@example.com", username="public_user", public_visible=True)
    with main.Session(main.engine) as session:
        session.add(main.SiteSettings(id=1, public_profiles_enabled=True))
        session.commit()
    anonymous = TestClient(main.app)
    try:
        response = anonymous.get("/api/public/profiles/public_user")
        assert response.status_code == 200, response.text
        assert "public-profile@example.com" not in response.text
        assert "email" not in response.json()["profile"]
        with main.Session(main.engine) as session:
            session.get(main.SiteSettings, 1).public_profiles_enabled = False
            session.commit()
        assert anonymous.get("/api/public/profiles/public_user").status_code == 404
    finally:
        anonymous.close()
    assert client.get("/api/me").json()["profile"]["public_visible"] is True


def test_admin_pagination_and_health(client_factory):
    admin = client_factory("pagination-admin@example.com")
    client_factory("pagination-student-one@example.com")
    client_factory("pagination-student-two@example.com")
    set_role("pagination-admin@example.com", "super_admin")
    response = admin.get("/api/admin/users?page=1&page_size=1")
    assert response.status_code == 200
    assert len(response.json()["users"]) == 1
    assert response.json()["pagination"]["total"] == 3
    assert admin.get("/api/admin/health").json()["status"] == "ok"
    assert TestClient(main.app).get("/api/health").json()["status"] == "ok"


def test_unknown_login_and_mismatched_verification_token(client_factory):
    client = TestClient(main.app)
    try:
        response = client.post("/api/login", json={"email": "missing@example.com", "password": PASSWORD})
        assert response.status_code == 401
        assert response.json()["detail"] == "Wrong email or password"
    finally:
        client.close()

    client = client_factory("known@example.com")
    other = client_factory("other-token@example.com")
    with main.Session(main.engine) as session:
        other_user = session.scalar(main.select(main.User).where(main.User.email == "other-token@example.com"))
        other_user.verified = False
        session.commit()
        token = main.sign({"uid": other_user.id, "kind": "verify"}, 3600)
    response = client.post("/api/login", json={"email": "known@example.com", "password": PASSWORD, "token": token})
    assert response.status_code == 401
    assert "does not belong" in response.json()["detail"]


def test_unverified_staff_cannot_publish(client_factory):
    client = client_factory("revoked-teacher@example.com")
    set_role("revoked-teacher@example.com", "teacher")
    with main.Session(main.engine) as session:
        user = session.scalar(main.select(main.User).where(main.User.email == "revoked-teacher@example.com"))
        user.verified = False
        session.commit()
    response = client.post("/api/collections", json={
        "schema_version": "1.0", "title": "Revoked publishing", "questions": [mcq()],
        "published": True, "visibility": "public",
    })
    assert response.status_code == 403
    assert client.get("/api/teacher/overview").status_code == 403


def test_partial_profile_update_preserves_privacy_and_avatar(client_factory, monkeypatch):
    client = client_factory(
        "partial-profile@example.com", username="partial_profile", avatar=AVATAR,
        public_visible=True, show_institute=False, show_class=False, show_bio=False,
    )
    calls = []
    monkeypatch.setattr(main, "store_avatar", lambda value, *_: calls.append(value) or value)
    response = client.put("/api/profile", json={
        "full_name": "Partial Update", "class_name": "HSC", "institute": "Test Institute",
    })
    assert response.status_code == 200, response.text
    profile = response.json()["profile"]
    assert profile["avatar"] == AVATAR
    assert profile["public_visible"] is True
    assert profile["show_institute"] is False
    assert profile["show_class"] is False
    assert profile["show_bio"] is False
    assert calls == []


def test_public_profile_excludes_private_attempt_titles(client_factory):
    client = client_factory("private-profile@example.com", username="private_profile", public_visible=True)
    set_role("private-profile@example.com", "teacher")
    private_id = make_collection(client, "Private title must stay private", [mcq(answer="B", negative_marks=0)])
    private_attempt = start_attempt(client, private_id)
    client.put(f"/api/attempts/{private_attempt['id']}/answer", json={"index": 0, "value": "A"})
    client.post(f"/api/attempts/{private_attempt['id']}/submit")
    public_response = client.post("/api/collections", json={
        "schema_version": "1.0", "title": "Public profile result", "questions": [mcq(answer="B", negative_marks=0)],
        "published": True, "visibility": "public",
    })
    assert public_response.status_code == 200
    public_attempt = start_attempt(client, public_response.json()["id"])
    client.put(f"/api/attempts/{public_attempt['id']}/answer", json={"index": 0, "value": "B"})
    client.post(f"/api/attempts/{public_attempt['id']}/submit")
    with main.Session(main.engine) as session:
        session.add(main.SiteSettings(id=1, public_profiles_enabled=True))
        session.commit()
    anonymous = TestClient(main.app)
    try:
        response = anonymous.get("/api/public/profiles/private_profile")
        assert response.status_code == 200, response.text
        assert "Private title must stay private" not in response.text
        assert [row["title"] for row in response.json()["recent_attempts"]] == ["Public profile result"]
        assert response.json()["stats"]["completed_attempts"] == 1
        assert response.json()["stats"]["best_score"] == 1
    finally:
        anonymous.close()


def test_maintenance_mode_allows_login_and_blocks_workspace(client_factory, monkeypatch):
    client = client_factory("maintenance-login@example.com")
    with main.Session(main.engine) as session:
        session.add(main.SiteSettings(id=1, maintenance_mode=True))
        session.commit()
    monkeypatch.setattr(main, "PRODUCTION", True)
    response = client.post("/api/login", json={"email": "maintenance-login@example.com", "password": PASSWORD})
    assert response.status_code == 200, response.text
    anonymous = TestClient(main.app)
    try:
        assert anonymous.get("/api/home").status_code == 503
    finally:
        anonymous.close()


def test_google_callback_uses_verified_identity_and_issues_usable_session(monkeypatch):
    class FakeResponse:
        def __init__(self, payload):
            self.payload = payload
        def raise_for_status(self):
            return None
        def json(self):
            return self.payload

    monkeypatch.setattr(main.httpx, "post", lambda *_, **__: FakeResponse({"access_token": "test-access-token"}))
    monkeypatch.setattr(main.httpx, "get", lambda *_, **__: FakeResponse({
        "sub": "google-test-subject", "email": "oauth@example.com", "email_verified": True,
        "name": "OAuth Student",
    }))
    client = TestClient(main.app)
    try:
        state = main.sign({"kind": "oauth_state", "nonce": "test-nonce"}, 600)
        response = client.get(f"/api/auth/google/callback?code=test-code&state={state}", follow_redirects=False)
        assert response.status_code == 303, response.text
        assert response.headers["location"] == "/login?oauth=success"
        me = client.get("/api/me")
        assert me.status_code == 200, me.text
        assert me.json()["email"] == "oauth@example.com"
        assert me.json()["profile"]["full_name"] == "OAuth Student"
    finally:
        client.close()


def test_google_authorization_url_is_credential_driven(monkeypatch):
    monkeypatch.setattr(main, "GOOGLE_CLIENT_ID", "test-client")
    monkeypatch.setattr(main, "GOOGLE_CLIENT_SECRET", "test-secret")
    client = TestClient(main.app)
    try:
        response = client.get("/api/auth/google/start")
        assert response.status_code == 200
        assert response.json()["authorization_url"].startswith("https://accounts.google.com/")
        assert "state=" in response.json()["authorization_url"]
    finally:
        client.close()


def test_public_practice_filters_attempt_and_answer_privacy(client_factory):
    client = client_factory("practice-student@example.com")
    with main.Session(main.engine) as session:
        session.add_all([
            main.QuestionBankEntry(
                exam="Medical Admission", year=2025, subject="Physics", topic="Heat and thermodynamics",
                question="Which unit measures heat?", options=[{"id": "A", "text": "Joule"}, {"id": "B", "text": "Watt"}],
                answer="A", explanation="Private explanation", status="public", source="test", source_row=1,
            ),
            main.QuestionBankEntry(
                exam="Medical Admission", year=2024, subject="Chemistry", topic="Physical chemistry",
                question="Another year", options=[{"id": "A", "text": "One"}, {"id": "B", "text": "Two"}],
                answer="B", status="public", source="test", source_row=2,
            ),
            main.QuestionBankEntry(
                exam="MAT 26", year=2026, subject="Biology", topic="Cell biology",
                question="Pending question", options=[{"id": "A", "text": "One"}, {"id": "B", "text": "Two"}],
                answer="A", status="pending", source="community",
            ),
        ])
        session.commit()
    anonymous = TestClient(main.app)
    try:
        response = anonymous.get("/api/practice/questions?exam=Medical%20Admission&year=2025&subject=Physics")
        assert response.status_code == 200, response.text
        data = response.json()
        assert data["pagination"]["total"] == 1
        assert "answer" not in data["questions"][0]
        assert "explanation" not in data["questions"][0]
        topic_data = anonymous.get("/api/practice/questions?exam=Medical%20Admission&topic=Heat%20and%20thermodynamics").json()
        assert topic_data["pagination"]["total"] == 1
        assert topic_data["questions"][0]["topic"] == "Heat and thermodynamics"
        assert anonymous.get("/api/practice/questions?exam=MAT%2026").json()["pagination"]["total"] == 0
    finally:
        anonymous.close()

    started = client.post("/api/practice/attempts", json={
        "exam": "Medical Admission", "year": 2025, "subject": "Physics",
        "topic": "Heat and thermodynamics", "count": 1, "shuffle": False,
    })
    assert started.status_code == 200, started.text
    attempt = started.json()
    assert attempt["collection_id"] is None
    assert len(attempt["questions"]) == 1
    assert attempt["questions"][0]["topic"] == "Heat and thermodynamics"
    assert "answer" not in attempt["questions"][0]
    attempt_url = f"/api/attempts/{attempt['id']}"
    assert client.put(attempt_url + "/answer", json={"index": 0, "value": "A"}).status_code == 200
    finished = client.post(attempt_url + "/submit").json()
    assert finished["result"]["score"] == 1
    assert finished["questions"][0]["answer"] == "A"
    client.close()


def test_csv_import_flags_explicit_extraction_placeholders(tmp_path):
    import csv
    from import_questions import DEFAULT_SOURCE, LEGACY_SOURCE, convert_row, import_csv

    row = {
        "Year": "2025", "question": "Which unit measures heat?",
        "option 1": "Joule", "option 2": "Watt", "option 3": "Newton", "option 4": "Pascal",
        "answer": "a", "subject": "Unclassified", "topic": "Needs review",
        "sub topic": "Insufficient subject-specific wording in extracted row",
        "exact point": "", "type": "conceptual",
    }
    flagged = convert_row(row, 2, "Medical Admission", "csv:uploaded")
    assert flagged["status"] == "review"
    assert "Subject is unclassified" in flagged["review_note"]
    assert "Topic needs review" in flagged["review_note"]
    classified_row = {**row, "subject": "Physics", "topic": "Heat and thermodynamics", "sub topic": "Heat, temperature and gas laws"}
    classified = convert_row(classified_row, 3, "Medical Admission", DEFAULT_SOURCE)
    assert classified["status"] == "public"

    path = tmp_path / "questions.csv"
    with path.open("w", encoding="utf-8", newline="") as handle:
        writer = csv.DictWriter(handle, fieldnames=list(row))
        writer.writeheader()
        writer.writerows([row, classified_row])
    assert import_csv(path) == {"public": 1, "review": 1, "skipped": 0}
    with main.Session(main.engine) as session:
        entries = session.scalars(main.select(main.QuestionBankEntry).order_by(main.QuestionBankEntry.source_row)).all()
        assert [entry.status for entry in entries] == ["review", "public"]
        # Simulate the earlier preview identifier and an accidentally public
        # placeholder; the next import must reconcile it without duplicating.
        entries[0].source = LEGACY_SOURCE
        entries[0].status = "public"
        entries[0].review_note = ""
        session.commit()
    assert import_csv(path) == {"public": 0, "review": 0, "skipped": 2}
    with main.Session(main.engine) as session:
        entries = session.scalars(main.select(main.QuestionBankEntry).order_by(main.QuestionBankEntry.source_row)).all()
        assert len(entries) == 2
        assert entries[0].source == DEFAULT_SOURCE
        assert entries[0].status == "review"
        assert "Topic needs review" in entries[0].review_note


def test_student_contribution_is_public_only_after_admin_approval(client_factory):
    student = client_factory("contributor@example.com")
    reviewer = client_factory("reviewer@example.com")
    set_role("reviewer@example.com", "admin")
    payload = {
        "exam": "MAT 26", "year": 2026, "subject": "Biology", "topic": "Cell and molecular biology",
        "sub_topic": "Cell structure", "question": {**mcq(answer="A"), "topic": "Cell and molecular biology"},
    }
    response = student.post("/api/contributions", json=payload)
    assert response.status_code == 200, response.text
    entry_id = response.json()["id"]
    assert response.json()["status"] == "pending"
    assert student.get("/api/practice/questions?exam=MAT%2026").json()["pagination"]["total"] == 0

    pending = reviewer.get("/api/admin/contributions?status=pending")
    assert pending.status_code == 200, pending.text
    assert [row["id"] for row in pending.json()["contributions"]] == [entry_id]
    approved = reviewer.patch(f"/api/admin/contributions/{entry_id}", json={"action": "approve", "review_note": "Checked"})
    assert approved.status_code == 200, approved.text
    assert approved.json()["status"] == "public"
    public = student.get("/api/practice/questions?exam=MAT%2026")
    assert public.json()["pagination"]["total"] == 1
    assert "answer" not in public.json()["questions"][0]
    assert "contributor_email" not in public.json()["questions"][0]
    mine = student.get("/api/contributions/mine").json()["contributions"]
    assert mine[0]["status"] == "public"

    with main.Session(main.engine) as session:
        invalid = main.QuestionBankEntry(
            exam="Medical Admission", year=2025, subject="Unclassified", topic="Needs review",
            question="Placeholder row", options=[{"id": "A", "text": "One"}, {"id": "B", "text": "Two"}],
            answer="A", status="review", source="csv:uploaded", source_row=999,
        )
        session.add(invalid)
        session.commit()
        invalid_id = invalid.id
    blocked = reviewer.patch(f"/api/admin/contributions/{invalid_id}", json={"action": "approve"})
    assert blocked.status_code == 422
    with main.Session(main.engine) as session:
        assert session.get(main.QuestionBankEntry, invalid_id).status == "review"
    student.close()
    reviewer.close()


def test_bulk_contribution_is_reviewed_and_published_as_one_batch(client_factory):
    student = client_factory("bulk-contributor@example.com")
    reviewer = client_factory("bulk-reviewer@example.com")
    set_role("bulk-reviewer@example.com", "admin")

    def contribution(question_text, answer="A"):
        return {
            "exam": "Bulk Medical", "year": 2026, "subject": "Biology", "topic": "Human physiology",
            "sub_topic": "Organs", "question": {
                **mcq(answer=answer), "question": question_text, "topic": "Human physiology",
            },
        }

    response = student.post("/api/contributions/bulk", json={
        "questions": [contribution("First bulk question"), contribution("Second bulk question", "B")],
    })
    assert response.status_code == 200, response.text
    payload = response.json()
    batch_id = payload["batch_id"]
    assert payload["count"] == 2 and payload["status"] == "pending"
    assert student.get("/api/practice/questions?exam=Bulk%20Medical").json()["pagination"]["total"] == 0

    mine = student.get("/api/contributions/mine").json()
    assert len(mine["batches"]) == 1 and mine["batches"][0]["question_count"] == 2
    assert len(mine["contributions"]) == 2
    assert {row["batch_id"] for row in mine["contributions"]} == {batch_id}
    assert reviewer.get("/api/admin/contributions?status=pending").json()["contributions"] == []
    batches = reviewer.get("/api/admin/contribution-batches?status=pending").json()["batches"]
    assert len(batches) == 1 and batches[0]["id"] == batch_id
    detail = reviewer.get(f"/api/admin/contribution-batches/{batch_id}").json()
    assert len(detail["questions"]) == 2
    assert all("answer" in row for row in detail["questions"])

    first_entry = detail["questions"][0]
    blocked = reviewer.patch(f"/api/admin/contributions/{first_entry['id']}", json={"action": "approve"})
    assert blocked.status_code == 422
    approved = reviewer.patch(f"/api/admin/contribution-batches/{batch_id}", json={"action": "approve", "review_note": "Whole file checked"})
    assert approved.status_code == 200, approved.text
    assert approved.json()["status"] == "public"
    assert {row["status"] for row in approved.json()["questions"]} == {"public"}
    public = student.get("/api/practice/questions?exam=Bulk%20Medical").json()
    assert public["pagination"]["total"] == 2
    assert all("answer" not in row for row in public["questions"])

    rejected_response = student.post("/api/contributions/bulk", json={"questions": [contribution("Reject this file")]})
    rejected_id = rejected_response.json()["batch_id"]
    rejected = reviewer.patch(f"/api/admin/contribution-batches/{rejected_id}", json={"action": "reject"})
    assert rejected.status_code == 200
    assert rejected.json()["status"] == "rejected"
    assert rejected.json()["questions"][0]["status"] == "rejected"
    assert student.get("/api/practice/questions?exam=Bulk%20Medical").json()["pagination"]["total"] == 2

    invalid_batch = student.post("/api/contributions/bulk", json={"questions": [
        contribution("Valid row in an invalid file"),
        {**contribution("Invalid row in an invalid file"), "subject": "Unclassified"},
    ]})
    assert invalid_batch.status_code == 200, invalid_batch.text
    invalid_batch_id = invalid_batch.json()["batch_id"]
    blocked_batch = reviewer.patch(f"/api/admin/contribution-batches/{invalid_batch_id}", json={"action": "approve"})
    assert blocked_batch.status_code == 422
    with main.Session(main.engine) as session:
        statuses = session.scalars(
            main.select(main.QuestionBankEntry.status)
            .where(main.QuestionBankEntry.batch_id == invalid_batch_id)
        ).all()
        assert set(statuses) == {"pending"}
        assert session.get(main.ContributionBatch, invalid_batch_id).status == "pending"
    assert student.get("/api/practice/questions?exam=Bulk%20Medical").json()["pagination"]["total"] == 2
    student.close()
    reviewer.close()
