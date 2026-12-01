import pytest

from app.tle import TLEError, parse_tle

ISS = '''ISS (ZARYA)
1 25544U 98067A   19156.50900463  .00003075  00000-0  59442-4 0  9992
2 25544  51.6433  59.2583 0008217  16.4489 347.6017 15.51174618173442'''


def test_standard_3le():
    result = parse_tle(ISS)
    assert len(result) == 1
    assert result[0].name == 'ISS (ZARYA)'
    assert result[0].norad_id == 25544


def test_standard_2le():
    result = parse_tle('\n'.join(ISS.splitlines()[1:]))
    assert result[0].name == 'NORAD 25544'


def test_multiple_sets_and_comment():
    result = parse_tle('# Example\n' + ISS + '\n\n' + ISS)
    assert len(result) == 2


def test_bad_checksum_is_rejected():
    lines = ISS.splitlines()
    lines[1] = lines[1][:-1] + ('1' if lines[1][-1] != '1' else '2')
    with pytest.raises(TLEError, match='checksum'):
        parse_tle('\n'.join(lines))


def test_mismatching_id_is_rejected():
    # Change ID on both sides? Only second line, checksum recalculated.
    lines = ISS.splitlines()
    bad = lines[2][:2] + '12345' + lines[2][7:68]
    checksum = (sum(int(c) for c in bad if c.isdigit()) + bad.count('-')) % 10
    with pytest.raises(TLEError, match='different NORAD'):
        parse_tle('\n'.join([lines[0], lines[1], bad + str(checksum)]))


def test_empty_or_truncated_rejected():
    with pytest.raises(TLEError):
        parse_tle('')
    with pytest.raises(TLEError):
        parse_tle('ISS (ZARYA)\n1 25544')


def test_limit_rejected():
    with pytest.raises(TLEError, match='No more than'):
        parse_tle(ISS + '\n' + ISS, max_pairs=1)
