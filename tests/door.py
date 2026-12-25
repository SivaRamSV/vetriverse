# The 30 places, the 30-minute visits and the waiting line. Run: python3 tests/door.py
import sys, pathlib; sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[1] / 'brain'))
from door import Door
t=[1000.]; Door.PLACES=2; d=Door(lambda:t[0])
assert d.look('tick-aaa')['open']; assert d.enter('A')['ok'] and d.enter('B')['ok']
assert not d.enter('C')['ok']; assert not d.look('t1')['open']
assert d.look('t1',True)['position']==1 and d.look('t2',True)['position']==2
d.leave('A'); assert not d.enter('X')['ok'],'jumped the line'; assert d.look('t1')['open']; assert d.look('t2')['position']==1
assert not d.enter('X','t2')['ok']; assert d.enter('C','t1')['ok']
# stay: 30 min, checking in never extends
for _ in range(59): t[0]+=30; d.enter('C'); d.look('t2')
assert d.enter('C')['seconds_left']==30, d.enter('C')
t[0]+=31; d.look('t2'); assert not d.is_inside('C'); assert d.look('t2')['open']
# called but never came: place passes on
Door.PLACES=1; d=Door(lambda:t[0]); d.enter('A'); d.look('p1',True); d.look('p2',True); d.leave('A'); assert d.look('p1')['open']
for _ in range(13): t[0]+=10; d.look('p1'); r=d.look('p2')
assert r['open'],r
# closed page gives place back
d=Door(lambda:t[0]); d.enter('A'); t[0]+=151; assert not d.is_inside('A')
# one address can't fill the line
d=Door(lambda:t[0]); d.enter('A'); [d.look(f'z{i}',True,'9.9.9.9') for i in range(50)]; assert len(d.line)==5
print('door rules: all pass')
