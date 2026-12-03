"""Copy a Maestro suite directory keeping only some numbered flows.
Usage: mksuite.py <src> <dest> only:01,06,08 | all-but:01
"""
import os, re, shutil, sys

src, dest, mode = sys.argv[1:4]
kind, _, lst = mode.partition(':')
nums = [x.strip() for x in lst.split(',') if x.strip()]
shutil.rmtree(dest, ignore_errors=True)
shutil.copytree(src, dest)
keep = []
for f in sorted(os.listdir(dest)):
    m = re.match(r'^(\d\d)_.*\.yaml$', f)
    if not m:
        continue
    wanted = (m.group(1) in nums) if kind == 'only' else (m.group(1) not in nums)
    if wanted:
        keep.append(f[:-5])
    else:
        os.remove(os.path.join(dest, f))
cfg = os.path.join(dest, 'config.yaml')
head = open(cfg, encoding='utf-8').read().partition('  flowsOrder:')[0]
open(cfg, 'w', encoding='utf-8').write(head + '  flowsOrder:\n' + ''.join(f'    - {k}\n' for k in keep))
print('suite:', ' '.join(keep))
