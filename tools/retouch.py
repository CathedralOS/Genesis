"""Bundle a compiled Omega retouch program, its font and an optional PNG."""
import argparse
import base64
import gzip
import os
from pathlib import Path
import subprocess
import tempfile

root = Path(__file__).resolve().parents[1]
parser = argparse.ArgumentParser()
parser.add_argument('--wasm', type=Path, default=root/'build/web/retouch.wasm')
parser.add_argument('--sample', type=Path)
parser.add_argument('--output', type=Path, default=root/'build/Genesis-Retouch.html')
parser.add_argument('--font', type=Path, default=Path('/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf'))
args = parser.parse_args()


def pack(data):
    return base64.b64encode(gzip.compress(data, mtime=0)).decode('ascii')


with tempfile.TemporaryDirectory() as folder:
    subset = Path(folder)/'font.ttf'
    subprocess.run(['pyftsubset', args.font, '--unicodes=U+0020-007E,U+00A0-00FF,U+FFFD',
                    '--no-hinting', '--no-layout-closure', '--drop-tables+=FFTM',
                    '--output-file='+str(subset)], check=True)
    font = pack(subset.read_bytes())
    wasm = Path(folder)/'editor.wasm'
    # Suspend only at stdin. This works without SharedArrayBuffer, JSPI,
    # cross-origin isolation, a server or browser flags.
    subprocess.run([os.environ.get('WASM_OPT', 'wasm-opt'), '--enable-bulk-memory',
                    '--enable-simd', args.wasm, '-O3', '--asyncify',
                    '--pass-arg=asyncify-imports@wasi_snapshot_preview1.fd_read',
                    '-O2', '-o', wasm], check=True)
    code = pack(wasm.read_bytes())

page = (root/'tools/retouch.html').read_text()
page = page.replace('WASM_PAYLOAD', code).replace('FONT_PAYLOAD', font)
page = page.replace('IMAGE_PAYLOAD', pack(args.sample.read_bytes()) if args.sample else '')
args.output.parent.mkdir(parents=True, exist_ok=True)
args.output.write_text(page)
print(args.output, args.output.stat().st_size, 'bytes')
