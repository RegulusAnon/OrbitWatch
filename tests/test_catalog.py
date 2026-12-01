from app.catalog import Catalog, normalize_omm, operator_for
from app.config import Settings


def test_operator_inference():
    assert operator_for('STARLINK-1000') == 'SpaceX'
    assert operator_for('UNKNOWN TEST') == 'Unknown / unspecified'


def test_normalize_omm():
    result = normalize_omm({'NORAD_CAT_ID': 25544, 'OBJECT_NAME': 'ISS (ZARYA)',
                            'EPOCH': '2026-10-01T00:00:00'}, 'stations')
    assert result['format'] == 'omm'
    assert result['groups'] == ['stations']
    assert result['id'] == 25544


def test_dedupe_group_membership(tmp_path):
    c = Catalog(Settings(data_dir=tmp_path))
    x = normalize_omm({'NORAD_CAT_ID': 25544, 'OBJECT_NAME': 'ISS',
                       'EPOCH': '2026-11-01T00:00:00'}, 'stations')
    y = normalize_omm({'NORAD_CAT_ID': 25544, 'OBJECT_NAME': 'ISS',
                       'EPOCH': '2026-11-02T00:00:00'}, 'visual')
    c.by_group['stations'] = [x]
    c.by_group['visual'] = [y]
    value = c.all()[0]
    assert len(c.all()) == 1
    assert set(value['groups']) == {'stations', 'visual'}
    assert value['epoch'] == '2026-11-02T00:00:00'
