import bpy, os, sys
SRC = sys.argv[sys.argv.index('--') + 1]
DST = sys.argv[sys.argv.index('--') + 2]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=SRC)
mesh = next(o for o in bpy.data.objects if o.type == 'MESH' and o.data.name.startswith('Cylinder_007') or o.name.startswith('scientist mesh'))
arm = mesh.find_armature() or mesh.parent
keep = {mesh, arm}
for o in list(bpy.data.objects):
    if o not in keep:
        bpy.data.objects.remove(o, do_unlink=True)
for a in list(bpy.data.actions):
    bpy.data.actions.remove(a)
arm.animation_data_clear()
from mathutils import Matrix
print('ARM WORLD BEFORE', arm.matrix_world)
arm.parent = None
arm.matrix_world = Matrix.Identity(4)
print('KEEP', mesh.name, arm.name, len(arm.data.bones))
bpy.ops.export_scene.gltf(filepath=DST, export_format='GLB', export_animations=False, export_yup=True)
print('EXPORTED', DST)
