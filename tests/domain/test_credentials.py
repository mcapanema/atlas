import pytest

from app.domain.credentials.entities import Credential, Integration


def test_labels() -> None:
    assert [i.label for i in Integration] == ["Linear", "GitHub", "OpenRouter", "Datadog", "Jira"]


def test_hint_is_the_last_four_characters() -> None:
    assert Credential(Integration.LINEAR, "lin_api_abcd1234").hint == "…1234"


def test_short_secret_hides_its_hint() -> None:
    assert Credential(Integration.LINEAR, "short_key").hint == "…"


def test_application_key_hint_is_its_last_four_characters() -> None:
    credential = Credential(
        Integration.DATADOG,
        "dd_api_key_0000aaaa",
        application_key="dd_app_key_0000bbbb",
        site="datadoghq.com",
    )
    assert (credential.hint, credential.application_key_hint) == ("…aaaa", "…bbbb")


def test_application_key_hint_is_none_without_an_application_key() -> None:
    assert Credential(Integration.LINEAR, "lin_api_abcd1234").application_key_hint is None


@pytest.mark.parametrize("secret", ["", "   "])
def test_blank_secret_is_rejected(secret: str) -> None:
    with pytest.raises(ValueError, match="secret"):
        Credential(Integration.LINEAR, secret)


def test_github_needs_an_owner() -> None:
    with pytest.raises(ValueError, match="owner"):
        Credential(Integration.GITHUB, "ghp_x")


def test_openrouter_needs_a_model() -> None:
    with pytest.raises(ValueError, match="model"):
        Credential(Integration.OPENROUTER, "sk-or-x")


def test_linear_takes_neither_owner_nor_model() -> None:
    with pytest.raises(ValueError, match="owner"):
        Credential(Integration.LINEAR, "lin", owner="acme")
    with pytest.raises(ValueError, match="model"):
        Credential(Integration.LINEAR, "lin", model="m")


def test_valid_github_and_openrouter() -> None:
    assert Credential(Integration.GITHUB, "ghp_x", owner="acme").owner == "acme"
    assert Credential(Integration.OPENROUTER, "sk", model="m").model == "m"


def test_repr_never_shows_the_secret() -> None:
    assert "lin_api_abcd1234" not in repr(Credential(Integration.LINEAR, "lin_api_abcd1234"))


def test_datadog_credential_requires_application_key_and_known_site() -> None:
    with pytest.raises(ValueError, match="application_key"):
        Credential(Integration.DATADOG, "dd", site="datadoghq.com")
    with pytest.raises(ValueError, match="site"):
        Credential(Integration.DATADOG, "dd", application_key="app", site="example.com")
    with pytest.raises(ValueError, match="site"):
        Credential(Integration.DATADOG, "dd", application_key="app")


def test_application_key_and_site_only_apply_to_datadog() -> None:
    with pytest.raises(ValueError, match="application_key"):
        Credential(Integration.GITHUB, "ghp", owner="acme", application_key="app")
    with pytest.raises(ValueError, match="site"):
        Credential(Integration.GITHUB, "ghp", owner="acme", site="datadoghq.com")


def test_application_key_stays_out_of_the_repr() -> None:
    credential = Credential(
        Integration.DATADOG, "api-secret", application_key="app-secret", site="datadoghq.eu"
    )
    assert "app-secret" not in repr(credential)
    assert "api-secret" not in repr(credential)


def test_jira_credential_requires_owner_and_site() -> None:
    with pytest.raises(ValueError, match="owner"):
        Credential(Integration.JIRA, "tok", site="acme.atlassian.net")
    with pytest.raises(ValueError, match="site"):
        Credential(Integration.JIRA, "tok", owner="a@acme.com")
    ok = Credential(Integration.JIRA, "tok", owner="a@acme.com", site="acme.atlassian.net")
    assert (ok.owner, ok.site) == ("a@acme.com", "acme.atlassian.net")


def test_jira_site_must_be_atlassian_cloud() -> None:
    for site in ("acme.example.com", "atlassian.net", "-x.atlassian.net", "a.b.atlassian.net"):
        with pytest.raises(ValueError, match="site"):
            Credential(Integration.JIRA, "tok", owner="a@acme.com", site=site)


def test_jira_site_must_fit_its_column_and_rejects_a_trailing_newline() -> None:
    too_long = "a" * 51 + ".atlassian.net"
    assert len(too_long) == 65
    for site in (too_long, "acme.atlassian.net\n"):
        with pytest.raises(ValueError, match="site"):
            Credential(Integration.JIRA, "tok", owner="a@acme.com", site=site)
    ok = "a" * 50 + ".atlassian.net"
    assert Credential(Integration.JIRA, "tok", owner="a@acme.com", site=ok).site == ok


def test_owner_rejected_for_linear() -> None:
    with pytest.raises(ValueError, match="owner"):
        Credential(Integration.LINEAR, "lin", owner="a@acme.com")
