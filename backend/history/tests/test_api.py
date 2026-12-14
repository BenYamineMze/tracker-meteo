"""Tests de api.py : mots de passe (format Mosquitto), droits par compte, entrées refusées."""
import base64
import hashlib

import pytest

import api


def mosquitto_line(user: str, password: str, salt: bytes = b"sel-de-test!", iterations: int = 101) -> str:
    """Ligne du fichier passwd au format de Mosquitto 2 : $7$ = PBKDF2-SHA512."""
    digest = hashlib.pbkdf2_hmac("sha512", password.encode(), salt, iterations, dklen=64)
    return f"{user}:$7${iterations}${base64.b64encode(salt).decode()}${base64.b64encode(digest).decode()}"


@pytest.fixture
def accounts(tmp_path, monkeypatch):
    """Faux fichiers passwd et acl-app, utilisés à la place des vrais."""
    passwd = tmp_path / "passwd"
    passwd.write_text(mosquitto_line("mze", "bon-mot-de-passe") + "\n" + mosquitto_line("proche", "autre") + "\n")
    acl = tmp_path / "acl-app"
    acl.write_text(
        "user mze\n"
        "topic read  devices/box-01/#\n"
        "topic write devices/box-01/cmd\n"
        "topic readwrite share/#\n"
        "\n"
        "user proche\n"
        "topic read share/#\n"
        "topic write share/+/request\n"
    )
    monkeypatch.setattr(api, "PASSWD_FILE", passwd)
    monkeypatch.setattr(api, "ACL_APP_FILE", acl)


class TestMotsDePasse:
    def test_bon_mot_de_passe(self, accounts):
        assert api.check_password("mze", "bon-mot-de-passe")

    def test_mauvais_mot_de_passe_ou_compte_inconnu(self, accounts):
        assert not api.check_password("mze", "faux")
        assert not api.check_password("inconnu", "bon-mot-de-passe")
        # Le mot de passe d'un compte ne marche pas pour un autre.
        assert not api.check_password("proche", "bon-mot-de-passe")


class TestDroits:
    def test_le_sportif_lit_son_boitier(self, accounts):
        assert api.readable_devices("mze") == {"box-01"}

    def test_le_proche_n_a_aucun_boitier(self, accounts):
        # Il ne lit que share/# : pas d'historique de sorties (403 dans l'API).
        assert api.readable_devices("proche") == set()


class TestEntrees:
    @pytest.mark.parametrize("value", ["s-1795704355", "s-1"])
    def test_identifiant_de_sortie_valide(self, value):
        assert api.SESSION_ID.match(value)

    @pytest.mark.parametrize(
        "value",
        ['s-1") |> drop()', "s-", "x-123", "s-123/../x", "s-1234567890123"],
    )
    def test_identifiant_piege_refuse(self, value):
        # Aucun identifiant hors format n'atteint une requête Flux : pas d'injection.
        assert not api.SESSION_ID.match(value)

    def test_lieu_affiche_sans_adresse(self):
        # 2026-11-26 14:45:55 UTC = 15:45 à Paris : seule l'heure est montrée, jamais le lieu.
        assert api.place_label(1795704355) == "Départ à 15:45"


class FausseRequete:
    """Juste ce que client_ip() lit d'une requête HTTP."""

    client_address = ("172.18.0.5", 1234)

    def __init__(self, forwarded=None):
        self.headers = {"X-Forwarded-For": forwarded} if forwarded else {}


class TestAdresseDuClient:
    def test_sans_proxy_l_en_tete_est_ignore(self, monkeypatch):
        # Sinon, il suffirait de changer d'en-tête à chaque essai pour contourner le blocage.
        monkeypatch.setattr(api, "BEHIND_PROXY", False)
        assert api.Handler.client_ip(FausseRequete("1.2.3.4")) == "172.18.0.5"

    def test_derriere_caddy_on_prend_l_adresse_qu_il_a_vue(self, monkeypatch):
        monkeypatch.setattr(api, "BEHIND_PROXY", True)
        assert api.Handler.client_ip(FausseRequete("9.9.9.9, 1.2.3.4")) == "1.2.3.4"
        assert api.Handler.client_ip(FausseRequete()) == "172.18.0.5"
