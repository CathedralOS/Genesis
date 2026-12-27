import {readFileSync,writeFileSync} from 'node:fs'
import {storedArchive} from '../src/frames.js'

// Embed the sample only in the optional portable build, outside the app script.
const html=readFileSync('build/Genesis.html','utf8')
const sample=readFileSync('build/Observatory.zip').toString('base64')
const page=html.replace('<body>','<body><script type="application/octet-stream" id="example">'+sample+'</script>')
const entries=[
  ['Genesis.html',Buffer.from(page)],
  ['__main__.py',readFileSync('tools/launch.py')],
  ['README.txt',Buffer.from(`Genesis

Extract the ZIP and open Genesis.html in Chrome or Edge.
If your browser blocks local files, use Python 3 to run the original ZIP.

    python3 Genesis.zip

On Windows, use py Genesis.zip. Leave the terminal open while editing.
If the browser doesn't open, copy the printed localhost URL into your browser.

Choose Open example to edit a ten-second sequence. Click the project name
to explore the graph or First contact to see the layered scene. Changes
stay in memory until you save a project ZIP or export a rendered file.
`)]
]
const parts=[]
for await(const part of storedArchive(entries.length,i=>entries[i])) parts.push(part)
writeFileSync('build/Genesis.zip',Buffer.concat(parts))
console.log('Built build/Genesis.zip')
