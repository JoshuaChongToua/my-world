from app.main import app


def test_app_has_core_routes() -> None:
    paths = {route.path for route in app.routes}
    assert "/health" in paths
    assert "/worlds" in paths
    assert "/worlds/{id}" in paths
    assert "/worlds/{id}/fragments" in paths
    assert "/worlds/slug/{slug}" in paths
    assert "/fragments" in paths
    assert "/fragments/{id}" in paths
