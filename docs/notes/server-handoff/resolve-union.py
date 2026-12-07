"""Resolve simple conflict hunks in a file as the union of both sides (ours first, then theirs).

Usage: python resolve-union.py <path>
Only touches lines between conflict markers; keeps the file's own line endings.
"""
import sys

path = sys.argv[1]
with open(path, 'rb') as f:
    data = f.read()
lines = data.split(b'\n')
out = []
state = 0
seen = set()
for line in lines:
    s = line.rstrip(b'\r')
    if s.startswith(b'<<<<<<< '):
        state = 1
        seen = set()
        continue
    if state and s == b'=======':
        state = 2
        continue
    if state and s.startswith(b'>>>>>>> '):
        state = 0
        continue
    if state:
        key = s.strip()
        if key in seen:
            continue
        seen.add(key)
    out.append(line)
with open(path, 'wb') as f:
    f.write(b'\n'.join(out))
print('resolved', path)
