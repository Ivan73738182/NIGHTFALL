#!/usr/bin/env python3
"""ИГРОК.glb → public/models/player.glb.

Режет одну сетку на голову, туловище, руки и ноги, чтобы их можно было двигать.
Вершины, нормали и UV копируются байт в байт — меняются только списки треугольников.
Текстуры уменьшаются до 1024 px (память телефона).

Запуск: python3 scripts/split-player.py ИГРОК.glb
"""
import io
import json
import struct
import sys

import numpy as np
from PIL import Image

PARTS = ['Torso', 'Head', 'ArmL', 'ArmR', 'LegL', 'LegR']


def part_of(center):
    """Лицо модели смотрит в +X, её правая сторона — +Z."""
    _, y, z = center
    if y > 0.29:
        return 'Head'
    if abs(z) > 0.075 and y > -0.08:
        return 'ArmR' if z > 0 else 'ArmL'
    if y < -0.04:
        return 'LegR' if z > 0 else 'LegL'
    return 'Torso'


def main(source, target='public/models/player.glb'):
    data = open(source, 'rb').read()
    size = struct.unpack('<I', data[12:16])[0]
    doc = json.loads(data[20:20 + size])
    blob = data[28 + size:]

    def view_bytes(i):
        v = doc['bufferViews'][i]
        start = v.get('byteOffset', 0)
        return blob[start:start + v['byteLength']]

    def read(i):
        a = doc['accessors'][i]
        v = doc['bufferViews'][a['bufferView']]
        kind = {5123: np.uint16, 5125: np.uint32, 5126: np.float32}[a['componentType']]
        width = {'SCALAR': 1, 'VEC3': 3}[a['type']]
        start = v.get('byteOffset', 0) + a.get('byteOffset', 0)
        stride = v.get('byteStride', 0) or np.dtype(kind).itemsize * width
        return np.array([np.frombuffer(blob, kind, width, start + n * stride) for n in range(a['count'])])

    primitive = doc['meshes'][0]['primitives'][0]
    position = read(primitive['attributes']['POSITION']).astype(float)
    triangles = read(primitive['indices']).reshape(-1, 3)

    # Связные куски сетки: совпадающие вершины на швах UV считаются одной.
    _, weld = np.unique(np.round(position / 2e-4).astype(int), axis=0, return_inverse=True)
    weld = weld.ravel()
    parent = list(range(weld.max() + 1))

    def root(x):
        while parent[x] != x:
            parent[x] = parent[parent[x]]
            x = parent[x]
        return x

    for a, b, c in weld[triangles]:
        parent[root(a)] = root(b)
        parent[root(b)] = root(c)
    island = np.array([root(weld[t[0]]) for t in triangles])
    owner = {}
    for i in set(island):
        points = position[triangles[island == i].ravel()]
        owner[i] = part_of((points.min(0) + points.max(0)) / 2)

    out = bytearray()
    views = []

    def add_view(raw, **extra):
        while len(out) % 4:
            out.append(0)
        views.append({'buffer': 0, 'byteOffset': len(out), 'byteLength': len(raw), **extra})
        out.extend(raw)
        return len(views) - 1

    accessors = []
    attributes = {}
    for name, i in primitive['attributes'].items():
        accessor = dict(doc['accessors'][i])
        old = doc['bufferViews'][accessor['bufferView']]
        extra = {k: old[k] for k in ('byteStride', 'target') if k in old}
        accessor['bufferView'] = add_view(view_bytes(accessor['bufferView']), **extra)
        attributes[name] = len(accessors)
        accessors.append(accessor)

    meshes, nodes = [], []
    for name in PARTS:
        index = triangles[[owner[i] == name for i in island]].ravel().astype(np.uint16)
        accessors.append({'bufferView': add_view(index.tobytes(), target=34963),
                          'componentType': 5123, 'count': int(index.size), 'type': 'SCALAR'})
        meshes.append({'name': name, 'primitives': [
            {'attributes': attributes, 'indices': len(accessors) - 1, 'material': 0}]})
        nodes.append({'name': name, 'mesh': len(meshes) - 1})
        print(f'{name}: {index.size // 3} треугольников')

    images = []
    for n, image in enumerate(doc['images']):
        picture = Image.open(io.BytesIO(view_bytes(image['bufferView']))).convert('RGB')
        picture = picture.resize((1024, 1024), Image.LANCZOS)
        encoded = io.BytesIO()
        png = image['mimeType'] == 'image/png'
        picture.save(encoded, 'PNG' if png else 'JPEG', **({'optimize': True} if png else {'quality': 93}))
        images.append({'name': ['color', 'orm', 'normal'][n], 'mimeType': image['mimeType'],
                       'bufferView': add_view(encoded.getvalue())})

    while len(out) % 4:
        out.append(0)
    result = {key: doc[key] for key in ('asset', 'extensionsUsed', 'extensionsRequired', 'materials', 'textures')
              if key in doc}
    result.update(scene=0, scenes=[{'nodes': list(range(len(nodes)))}], nodes=nodes, meshes=meshes,
                  images=images, accessors=accessors, bufferViews=views, buffers=[{'byteLength': len(out)}])
    text = json.dumps(result, separators=(',', ':')).encode()
    text += b' ' * (-len(text) % 4)
    with open(target, 'wb') as file:
        file.write(struct.pack('<III', 0x46546C67, 2, 28 + len(text) + len(out)))
        file.write(struct.pack('<II', len(text), 0x4E4F534A) + text)
        file.write(struct.pack('<II', len(out), 0x004E4942) + bytes(out))


if __name__ == '__main__':
    main(*sys.argv[1:])
