import os
os.environ["DATABASE_URL"] = "sqlite:////tmp/examify_test.db"
if os.path.exists("/tmp/examify_test.db"): os.remove("/tmp/examify_test.db")
from fastapi.testclient import TestClient
import main

def test_flow():
    links = []
    main.send_link = lambda e, l: links.append(l)
    c, creds = TestClient(main.app), {"email": "a@example.com", "password": "password123"}
    c.post("/api/register", json=creds)
    assert c.post("/api/login", json=creds).status_code == 401
    assert c.post("/api/login", json={**creds, "token": links[0].split("=")[1]}).status_code == 200
    q = {"type": "mcq", "question": "Unit of force?", "answer": "B", "negative_marks": .25,
         "options": [{"id": "A", "text": "J"}, {"id": "B", "text": "N"}]}
    col = c.post("/api/collections", json={"schema_version": "1.0", "title": "P", "questions": [q]}).json()
    a = c.post("/api/attempts", json={"collection_id": col["id"], "minutes": 1}).json()
    assert "answer" not in a["questions"][0]
    url = f"/api/attempts/{a['id']}"
    c.put(url + "/answer", json={"index": 0, "value": "A"})
    assert c.post(url + "/submit").json()["result"]["score"] == -0.25
    assert c.post(url + "/submit").json()["result"]["score"] == -0.25
    assert c.put(url + "/answer", json={"index": 0, "value": "B"}).status_code == 409
