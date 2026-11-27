"""Tests de historian.py : conversion des messages MQTT en points InfluxDB, distances."""
import pytest

import historian


def line(point) -> str:
    """Ligne « line protocol » envoyée à InfluxDB (format texte des points)."""
    return point.to_line_protocol()


class TestConversions:
    def test_mesure_horodatee_en_secondes(self):
        # Piège du lab corrigé : nos horodatages sont en SECONDES. Sans le préciser,
        # InfluxDB les lirait comme des nanosecondes et tout serait daté de 1970.
        bucket, point = historian.telemetry("box-01", {"ts": 1795768845, "temp_c": 24.6, "hum_pct": 65, "press_hpa": 1015.0})
        assert bucket == "meteo"
        text = line(point)
        assert text.startswith("telemetry,device=box-01 ")
        assert "temp_c=24.6" in text and "press_hpa=1015" in text
        assert text.endswith(" 1795768845")

    def test_couleur_des_leds_en_nombre(self):
        _, point = historian.state("box-01", {"ts": 10, "level": "red", "source": "remote", "reasons": ["storm"]})
        text = line(point)
        assert "led_state,device=box-01,source=remote" in text
        assert "level=2i" in text and 'reasons="storm"' in text

    def test_last_will_sans_horodatage(self):
        # Le Last Will {"online": false} n'a pas de ts : il est daté de sa réception.
        _, point = historian.status("box-01", {"online": False})
        assert "online=false" in line(point)

    def test_positions_dans_leur_propre_bucket(self):
        # Les positions vont dans le bucket gardé 7 jours seulement (RGPD).
        bucket, point = historian.position(
            "box-01", {"session_id": "s-1", "ts": 5, "lat": 45.0, "lon": 6.0, "acc_m": 8, "alt_m": None}
        )
        assert bucket == "positions"
        assert "alt_m" not in line(point)

    def test_session_id_est_un_champ_pas_un_tag(self):
        # Un tag aux valeurs toujours nouvelles ferait grossir l'index sans fin.
        _, point = historian.session(
            "box-01",
            {"event": "end", "session_id": "s-42", "ts": 9, "lat": 45.0, "lon": 6.0, "reason": "alert"},
        )
        text = line(point)
        tags = text.split(" ")[0]
        assert "session_id" not in tags
        assert 'session_id="s-42"' in text

    def test_message_hors_contrat_rejete(self):
        with pytest.raises(KeyError):
            historian.telemetry("box-01", {"ts": 1, "temp_c": 20})


class TestCalculs:
    def test_distance_paris_lyon(self):
        assert historian.distance_km([(48.8566, 2.3522), (45.764, 4.8357)]) == pytest.approx(392, abs=2)

    def test_distance_trace_vide_ou_un_point(self):
        assert historian.distance_km([]) == 0
        assert historian.distance_km([(45.0, 6.0)]) == 0

    def test_date_pour_flux(self):
        assert historian.rfc3339(0) == "1970-01-01T00:00:00Z"
        assert historian.rfc3339(1795768845) == "2026-11-27T08:40:45Z"
