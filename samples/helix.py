"""Render a half-turn of a symmetric kinetic sculpture in Blender 4.3."""
import bpy
import math
import os
from mathutils import Euler, Quaternion

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.engine = 'CYCLES'
scene.cycles.samples = 24
scene.cycles.use_denoising = False
scene.cycles.max_bounces = 4
scene.render.resolution_x = scene.render.resolution_y = 392
scene.render.resolution_percentage = 100
scene.render.image_settings.file_format = 'PNG'
scene.render.image_settings.color_mode = 'RGBA'
scene.render.image_settings.color_depth = '8'
scene.render.film_transparent = True
scene.render.fps = 15
scene.view_settings.view_transform = 'AgX'
scene.view_settings.look = 'AgX - Medium High Contrast'
world = bpy.data.worlds.new('Soft studio')
scene.world = world
world.color = (0.06, 0.075, 0.14)

def aim(obj):
    obj.rotation_euler = (-obj.location).to_track_quat('-Z', 'Y').to_euler()

bpy.ops.object.camera_add(location=(3, -12, 4.6))
cam = scene.camera = bpy.context.object
aim(cam)
cam.data.type = 'ORTHO'
cam.data.ortho_scale = 6.9

def panel(pos, energy, color, width, height):
    bpy.ops.object.light_add(type='AREA', location=pos)
    light = bpy.context.object
    light.data.shape = 'RECTANGLE'
    light.data.size = width
    light.data.size_y = height
    light.data.energy = energy
    light.data.color = color
    aim(light)

panel((-4,-4,6), 1000, (0.74,0.9,1), 4, 6)
panel((4,1,3), 1600, (0.15,0.6,1), 1.1, 6)
panel((-3,2,1), 1400, (1,0.11,0.32), 2, 7)
panel((0,-5,-2), 620, (0.84,0.28,1), 3, 0.75)
panel((1,-2,6), 950, (1,0.9,0.74), 1, 3)
panel((5,-4,-1), 650, (0.7,1,1), 0.6, 5)

bpy.ops.object.empty_add(type='PLAIN_AXES')
spindle = bpy.context.object

# All vanes share an axis, a symmetric profile and a fixed angular pitch.
for i in range(25):
    t = i/24
    bpy.ops.mesh.primitive_cube_add(size=2)
    vane = bpy.context.object
    vane.parent = spindle
    vane.location.z = (t-.5)*4.48
    vane.rotation_euler.z = t * 1.46 * math.pi
    vane.scale = (1.75 + .56*math.sin(t*math.pi), .57, .071)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    bevel = vane.modifiers.new('Polished edge','BEVEL')
    bevel.width = .066
    bevel.segments = 7
    bevel.harden_normals = True
    mat = bpy.data.materials.new('Vane %02d'%i)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get('Principled BSDF')
    bsdf.inputs['Base Color'].default_value = (.12 + .48*(1-t)**3, .085 + .43*t**3, .87, 1)
    bsdf.inputs['Metallic'].default_value = .78
    bsdf.inputs['Roughness'].default_value = .21
    bsdf.inputs['Coat Weight'].default_value = .4
    vane.data.materials.append(mat)

folder = os.path.abspath('build/helix')
os.makedirs(folder, exist_ok=True)
tilt = Euler((math.radians(-6),math.radians(19),0)).to_quaternion()
spindle.rotation_mode = 'QUATERNION'
for frame in range(int(os.getenv('HELIX_FIRST',0)),int(os.getenv('HELIX_END',30))):
    spindle.rotation_quaternion = tilt @ Quaternion((0,0,1), frame * math.pi / 30)
    scene.render.filepath = os.path.join(folder, 'vane-%04d.png'%frame)
    bpy.ops.render.render(write_still=True)
