// Run the actual packaged entry point with two independent directory settings.
// Keep all generated artwork and client paths in the temporary test directory.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { readFile, writeFile, mkdir, readdir } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { encodePNG, decodePNG } from '../creaseray.mjs'
import { temporary, json } from './studio-kit.mjs'
const read = async path => JSON.parse(await readFile(path, 'utf8'))
const summary = await temporary(async dir => {
  const server = await read('server.json')
  const pkg = await read('package.json')
  assert.equal(server.name, 'io.github.roamloop/creaseray')
  assert.equal(server.version, pkg.version)
  const [{ registryType, fileSha256, identifier, transport }] = server.packages
  assert.equal(registryType, 'mcpb')
  assert.equal(transport.type, 'stdio')
  const filename = `creaseray-${server.version}.mcpb`
  assert.ok(identifier.endsWith('/v' + pkg.version + '/' + filename))
  const path = resolve('release', filename)
  const file = await readFile(path)
  assert.equal(createHash('sha256').update(file).digest('hex'), fileSha256)
  const entries = execFileSync('unzip', ['-Z1', path], { encoding: 'utf8' }).trim().split('\n')
  assert.deepEqual(entries, ['manifest.json', 'creaseray.mjs', 'LICENSE', 'SKILL.md', 'agents/openai.yaml'])
  const root = join(dir, 'bundle')
  execFileSync('unzip', ['-q', path, '-d', root])
  for (const name of entries) assert.deepEqual(await readFile(join(root, name)), await readFile(name))
  const manifest = await read(join(root, 'manifest.json'))
  const { command, args } = manifest.server.mcp_config
  assert.equal(command, 'node')
  assert.equal(manifest.version, pkg.version)
  const art = join(dir, 'test art'),
    proofs = join(dir, 'local proofs')
  await mkdir(art)
  await mkdir(proofs)
  const commandArgs = args.map(v =>
    v
      .replace('${__dirname}', root)
      .replace('${user_config.art}', art)
      .replace('${user_config.proofs}', proofs)
  )
  const cli = (args, input) =>
    execFileSync(process.execPath, args, { cwd: dir, input, encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 })
  const entry = join(root, manifest.server.entry_point)
  assert.equal(cli([entry, '--version']).trim(), pkg.version)
  const rig = {
    left: 220,
    right: 160,
    height: 147,
    bend: -80,
    eye: { forward_mm: 580, right_mm: 30, up_mm: -42 },
    gap: { left_mm: 2, right_mm: 4 },
    pixels: { left_width: 256, right_width: 192, height: 180 }
  }
  const pixels = (dx = 0) =>
    encodePNG({
      w: 96,
      h: 80,
      data: Uint32Array.from({ length: 96 * 80 }, (_, i) =>
        Math.hypot((i % 96) - 40 - dx, Math.floor(i / 96) - 37) < 22 ? 0xff308bff : 0xff403322
      )
    })
  await writeFile(join(art, 'test.png'), pixels())
  const obj = 'v -1 0 0\nv 1 0 0\nv 0 1 0\nv 0 0 1\nf 1 3 2\nf 1 2 4\nf 3 1 4\nf 2 3 4\n'
  await writeFile(join(art, 'model.obj'), obj)
  const rpc = (args, params) => {
    const calls = [
      [
        'initialize',
        {
          protocolVersion: '2025-11-25',
          clientInfo: { name: 'Local test', version: '1' },
          capabilities: {}
        }
      ],
      ['notifications/initialized'],
      ['tools/list'],
      ['tools/call', { name: 'creaseray_render', arguments: params }],
      ['ping']
    ]
    const input =
      calls
        .map(([method, params], i) =>
          JSON.stringify({ jsonrpc: '2.0', method, params, id: i === 1 ? undefined : i })
        )
        .join('\n') + '\n'
    const answers = cli(args, input)
      .trim()
      .split('\n')
      .map(line => JSON.parse(line))
    assert.deepEqual(
      answers.map(v => v.id),
      [0, 2, 3, 4]
    )
    assert.equal(answers[0].result.serverInfo.version, pkg.version)
    const tool = answers[1].result.tools[0]
    assert.equal(tool.name, 'creaseray_render')
    const result = answers[2].result
    assert.ok(!result.isError, result.content[0].text)
    assert.ok(result.content.some(v => v.type === 'image' && v.data.length > 256))
    return { data: result.structuredContent, keys: Object.keys(tool.inputSchema.properties).sort() }
  }
  const free = rpc(commandArgs, { asset: 'test.png', rig })
  assert.deepEqual(free.keys, ['asset', 'rig'])
  assert.deepEqual(free.data.stripSize, [448, 180])
  assert.equal(free.data.splitAfter, 256)
  assert.deepEqual(free.data.files.sort(), ['fold.pdf', 'preview.html', 'rig.json', 'strip.png'])
  const config = join(free.data.folder, 'rig.json')
  const pinned = rpc([...commandArgs, '--rig', config, '--frames', '3', '--metal', 'jade'], {
    asset: 'model.obj'
  })
  assert.deepEqual(pinned.keys, ['asset'])
  assert.equal(pinned.data.frames, 3)
  assert.notEqual(free.data.folder, pinned.data.folder)
  const frames = async root => {
    const files = await readdir(join(root, 'frames'))
    assert.deepEqual(files.sort(), ['0000.png', '0001.png', '0002.png'])
    const data = await Promise.all(files.map(f => readFile(join(root, 'frames', f))))
    assert.deepEqual(data[0], await readFile(join(root, 'strip.png')))
    assert.notDeepEqual(data[0], data[1])
    for (const raw of data) {
      const { w, h } = decodePNG(raw)
      assert.deepEqual([w, h], [448, 180])
    }
  }
  await frames(pinned.data.folder)
  const source = join(dir, 'frames')
  await mkdir(source)
  for (const offset of [2, 0, 1]) await writeFile(join(source, offset + '.png'), pixels(offset * 9))
  cli([entry, '--art', source, '--rig', config, '--mode', 'fit', '--out', 'sequence'])
  await frames(join(dir, 'sequence'))
  assert.deepEqual(
    await readFile(join(dir, 'sequence/strip.png')),
    await readFile(join(free.data.folder, 'strip.png'))
  )
  for (const mode of ['auto', 'portal', 'pop']) {
    cli([
      entry,
      '--art',
      join(art, 'test.png'),
      '--rig',
      config,
      '--mode',
      mode,
      '--strength',
      '0.7',
      '--depth',
      '0.4',
      '--key',
      '0.45',
      '--phase',
      '0.6',
      '--out',
      mode
    ])
    assert.match(await readFile(join(dir, mode, 'preview.html'), 'utf8'), /connect-src 'none'/)
  }
  return {
    version: pkg.version,
    file: filename,
    bytes: file.length,
    fileSha256,
    entries,
    transport: transport.type,
    named: free.keys,
    pinned: pinned.keys,
    strip: free.data.stripSize,
    split: free.data.splitAfter,
    objFrames: 3,
    sequenceFrames: 3,
    photoModes: ['auto', 'portal', 'pop', 'fit'],
    published: false
  }
})
await json('proof/mcp.json', summary)
console.log('Unpacked bundle, configured stdio, PNG, OBJ, PNG sequence and four image modes passed.')
