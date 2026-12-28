from app.main import app


def test_app_has_core_routes() -> None:
    paths = {route.path for route in app.routes}
    assert "/health" in paths
    assert "/worlds" in paths
    assert "/worlds/{slug}" in paths
