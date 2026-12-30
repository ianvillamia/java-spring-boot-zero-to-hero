// Requires Arial. From this directory, run:
// deps=$(mktemp -d)
// npm install --prefix "$deps" @resvg/resvg-js@2.6.2
// NODE_PATH="$deps/node_modules" node banner.cjs
const { readFileSync, writeFileSync } = require('node:fs')
const { join } = require('node:path')
const { Resvg } = require('@resvg/resvg-js')

const art = readFileSync(join(__dirname, 'banner-art.png'), 'base64')
const svg = `<svg xmlns="http://www.w3.org/2000/svg"
  xmlns:xlink="http://www.w3.org/1999/xlink" width="1280" height="640">
  <image width="1280" height="640" preserveAspectRatio="xMidYMid slice"
    xlink:href="data:image/png;base64,${art}"/>
  <g font-family="Arial" font-weight="bold" fill="#f7faff">
    <text x="72" y="256" font-size="62">Java Spring Boot:</text>
    <text x="70" y="346" font-size="84" fill="#82ef70">Zero to Hero</text>
  </g>
  <g font-family="Arial" font-size="32" fill="#dbe5f5">
    <text x="74" y="413">Lessons, quizzes, typing drills,</text>
    <text x="74" y="454">and an AI grader.</text>
  </g>
</svg>`

const png = new Resvg(svg).render().asPng()
if (png.length >= 1_000_000) throw new Error('Banner exceeds 1 MB')
writeFileSync(join(__dirname, 'banner.png'), png)
