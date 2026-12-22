import zipfile, os, shutil
z = zipfile.ZipFile(r'c:\Users\berke\OneDrive\Masaüstü\AAAA.zip')
proj = r'c:\Users\berke\OneDrive\Masaüstü\Makine Partisi'
out = os.path.join(proj, 'public', 'models', 'mp_local')
os.makedirs(os.path.join(out, 'cosmetics'), exist_ok=True)
os.makedirs(os.path.join(out, 'suits'), exist_ok=True)

def ext(src, dst):
    with z.open(src) as f, open(dst, 'wb') as o:
        shutil.copyfileobj(f, o)
    print('->', os.path.relpath(dst, proj))

ext('AAAA/models/character torso cut off/character torso cut off4.glb', os.path.join(out, 'character.glb'))
ext('AAAA/models/anim_lobby scene sitting poses1/anim_lobby scene sitting poses1.glb', os.path.join(out, 'sitting_poses.glb'))
ext('AAAA/models/anim_character torso cut off crawl idle1/anim_character torso cut off crawl idle1.glb', os.path.join(out, 'crawl_anims.glb'))
for n in z.namelist():
    if n.startswith('AAAA/models/character cosmetics/') and n.endswith('.glb'):
        name = os.path.basename(n).replace('cosmetic_', '').replace(' ', '_')
        ext(n, os.path.join(out, 'cosmetics', name))
    if n.startswith('AAAA/modules/character_customization/character_customization_textures/torso cut off/') and n.endswith('.png'):
        color = n.split('painted ')[1].split(' ')[0]
        ext(n, os.path.join(out, 'suits', color + '.png'))

gi = os.path.join(proj, '.gitignore')
line = 'public/models/mp_local/\n'
cur = open(gi).read() if os.path.exists(gi) else ''
if line not in cur:
    with open(gi, 'a') as f:
        f.write(('' if cur.endswith('\n') or not cur else '\n') + 'node_modules/\n' + line)
print('gitignore ok')
