from datetime import datetime, timezone

import pytest
from app.orbits import details, parse_utc, next_passes
from app.tle import parse_tle

ISS = '''ISS (ZARYA)
1 25544U 98067A   19156.50900463  .00003075  00000-0  59442-4 0  9992
2 25544  51.6433  59.2583 0008217  16.4489 347.6017 15.51174618173442'''


def old_record():
    record = parse_tle(ISS)[0]
    return {'id': record.norad_id, 'name': record.name, 'format': 'tle',
            'line1': record.line1, 'line2': record.line2}


def test_time_is_utc():
    assert parse_utc('2026-12-01T06:00:00+03:00').hour == 3
    assert parse_utc('2026-12-01T03:00:00Z').tzinfo == timezone.utc
    with pytest.raises(ValueError):
        parse_utc('2026-12-01T03:00:00')


def test_iss_sgp4_at_element_epoch():
    at = datetime(2019, 6, 5, 12, 12, tzinfo=timezone.utc)
    data = details(old_record(), at, 0.0, 0.0)
    assert data['id'] == 25544
    assert 300 < data['altitude_km'] < 500
    assert 7 < data['velocity_km_s'] < 8
    assert 90 < data['period_minutes'] < 100
    assert -90 <= data['latitude_deg'] <= 90
    assert -180 <= data['longitude_deg'] <= 180
    assert 'elevation_deg' in data['observer']


def test_pass_prediction_interface():
    passes = next_passes(old_record(), 40.0, -74.0,
                         datetime(2019, 6, 5, tzinfo=timezone.utc), 48, 5)
    assert isinstance(passes, list)
    for p in passes:
        assert p['rise'] < p['set']
        assert p['max_elevation_deg'] >= 5
