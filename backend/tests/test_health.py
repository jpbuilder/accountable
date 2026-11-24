import pytest


def test_health_returns_ok(client):
    response = client.get("/api/health")
    assert response.status_code == 200
    assert response.text == "ok"


@pytest.mark.parametrize("host", ["localhost", "localhost:5173", "127.0.0.1:8000"])
def test_requests_to_this_computer_are_answered(client, host):
    assert client.get("/api/health", headers={"Host": host}).status_code == 200


@pytest.mark.parametrize("host", ["evil.example", "evil.example:8000", "192.168.1.20:8000"])
def test_requests_under_another_host_name_are_refused(client, host):
    # A page that points its own domain at 127.0.0.1 (DNS rebinding) cannot read or change data.
    assert client.get("/api/contacts", headers={"Host": host}).status_code == 400
    assert client.delete("/api/organizations/1", headers={"Host": host}).status_code == 400
