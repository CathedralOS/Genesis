"""Run the actual desktop event handlers and compare Prism exports to the worker."""
import os
from pathlib import Path
import struct
import subprocess
import tempfile
import zlib

EDITOR = os.environ.get('GENESIS_DESKTOP', 'build/desktop/omega-program')
FONT = os.environ.get('GENESIS_FONT', '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf')
WORKER = 'build/engine-native/omega-program'


def chunk(kind, data):
    return struct.pack('>I', len(data)) + kind + data + struct.pack('>I', zlib.crc32(kind + data))


def fixture(w, h, channels):
    # Odd dimensions, partial alpha, and every direct PNG color type.
    kind = {1: 0, 2: 4, 3: 2, 4: 6}[channels]
    header = struct.pack('>IIBBBBB', w, h, 8, kind, 0, 0, 0)
    rows, expected = bytearray(), bytearray()
    for y in range(h):
        rows.append(0)
        for x in range(w):
            gray = (x + 3*y) % 256
            rgb = [gray, y % 256, x % 256] if channels >= 3 else [gray]*3
            a = [0, 1, 127, 128, 254, 255][x % 6] if channels in (2, 4) else 255
            rows.extend(rgb if channels >= 3 else [gray])
            if channels in (2, 4):
                rows.append(a)
            expected.extend([*rgb, a])
    png = (b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', header)
           + chunk(b'IDAT', zlib.compress(rows)) + chunk(b'IEND', b''))
    return png, expected


def rgba(file):
    return subprocess.check_output(['convert', file, '-depth', '8', 'rgba:-'])


def replay(w, h, src):
    # Match the center click in host.replay on a 746 by 520 viewport.
    rw, rh = min(746, 520*w//h), min(520, 746*h//w)
    x = (2*(373-(746-rw)//2)+1)*w//(2*rw)
    y = (2*(260-(520-rh)//2)+1)*h//(2*rh)
    pixels = w*h
    payload = (struct.pack('<4I', 13, w, h, 16+13*pixels) + src*2 + bytes(5*pixels)
               + struct.pack('<6I', 24, 1, 0, 64, x, y))
    result = subprocess.check_output([WORKER], input=struct.pack('<I', len(payload)) + payload)
    assert result[:4] == bytes(4)
    return result[16:16+4*pixels]


def verify(folder, w, h, channels):
    src = folder / f'input {channels}.png'
    png, pixels = fixture(w, h, channels)
    src.write_bytes(png)
    sentinel = Path(str(src)+'.edit-0001.png')
    sentinel.write_bytes(b'existing')
    subprocess.run([EDITOR, src, FONT, '--test'], check=True)
    assert src.read_bytes() == png and sentinel.read_bytes() == b'existing'
    edit = rgba(str(src)+'.edit-0002.png')
    mask = rgba(str(src)+'.mask-0001.png')
    assert edit == replay(w, h, pixels), f'worker mismatch on {channels} channels'
    assert edit != pixels
    assert mask == b''.join(bytes([255-a]*3+[255]) for a in edit[3::4])
    print(f'passed {w} x {h}, {channels} channels')


with tempfile.TemporaryDirectory() as tmp:
    folder = Path(tmp)
    for channels in range(1, 5):
        verify(folder, 251 if channels % 2 else 133, 187, channels)
    bad = folder / 'broken.png'
    bad.write_bytes(fixture(64, 64, 4)[0][:38])
    result = subprocess.run([EDITOR, bad, FONT, '--test'], capture_output=True)
    assert result.returncode == 3 and not list(folder.glob('broken.png.*'))
    print('passed invalid PNG rejection')
