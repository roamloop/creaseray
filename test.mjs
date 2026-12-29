// Run with node --test. No network access outside loopback, models, browser or npm required.
import test from "node:test";
import assert from "node:assert/strict";
import {
  mkdtempSync,
  realpathSync,
  readFileSync,
  writeFileSync,
  rmSync,
  readdirSync,
  mkdirSync,
  existsSync,
  symlinkSync,
} from "node:fs";
import { spawnSync, spawn } from "node:child_process";
import { createInterface } from "node:readline";
import { once } from "node:events";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { C, documentHTML, bundle, encodePNG, decodePNG, dispatch, strictRig } from "./creaseray.mjs";
const script = fileURLToPath(new URL("./creaseray.mjs", import.meta.url));
const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} vs ${b}`);
function temp(t) {
  const root = mkdtempSync(join(tmpdir(), "cr-test-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  return root;
}
function run(cwd, args, ok = true, input = "") {
  const cp = spawnSync(process.execPath, [script, ...args], {
    cwd,
    encoding: "utf8",
    timeout: 30000,
    input,
    env: { PATH: process.env.PATH },
  });
  assert.ifError(cp.error);
  assert.equal(cp.status, ok ? 0 : 1, cp.stderr);
  return cp;
}
const s = {
  left: 140,
  right: 76,
  height: 144,
  bend: 78,
  eye: [26, -34, 456],
  pixels: [120, 92, 160],
  gap: [3.5, 11],
};
function poster() {
  const img = C.image(90, 60);
  for (let j = 0; j < img.h; j++)
    for (let i = 0; i < img.w; i++) img.data[j * img.w + i] = 0xff304050 + (i << 8) + j;
  return img;
}
test("non-square pixel grids and a seam project like independent rays", () => {
  for (let bend of [-128, -90, -16.5, 0, 46, 89.5, 132]) {
    for (let E of [
      [26, -34, 456],
      [-118, 60, 590],
      [0, 0, 710],
    ]) {
      const screen = { ...s, eye: E, bend, window: [146, 89] };
      const g = C.geometry(screen);
      const a = (bend * Math.PI) / 360,
        [x, y, z] = E,
        d = Math.hypot(...E),
        r = Math.hypot(x, z);
      for (let i = 0; i < 2; i++) {
        let H = C.transform(g.uvs[i]);
        for (let u of [0, 0.03, 0.5, 0.94, 1])
          for (let v of [0, 0.62, 1]) {
            const l = i ? u * 76 + 11 : (1 - u) * 140 + 3.5;
            const px = l * Math.cos(a) * (i ? 1 : -1),
              py = 144 * (0.5 - v),
              pz = l * Math.sin(a);
            const f = (d * d) / (d * d - x * px - y * py - z * pz);
            const [o, q] = C.at(H, u, v);
            close(o, 0.5 + (f * (px * z - pz * x)) / r / 146);
            close(q, 0.5 - (f * (py * r - ((px * x + pz * z) * y) / r)) / d / 89);
          }
      }
    }
  }
});
test("fit preserves the picture ratio and a 3% margin on flat panels", () => {
  const b = { ...s, left: 90, right: 90, height: 120, bend: 0, eye: [0, 0, 600], gap: [0, 0] };
  const f = C.geometry(b, 1.5);
  close(f.aperture[2], 180 * 0.97);
  close(f.aperture[3], 120 * 0.97);
  const id = { ...b, left: 45, right: 45, height: 60, pixels: [45, 45, 60], window: [90, 60] };
  const src = poster();
  assert.deepEqual(C.warp(src, C.geometry(id)), src);
});
test("shifting the viewing position changes the exported strip", () => {
  const a = poster(),
    g = C.geometry(s, 1.5),
    g2 = C.geometry({ ...s, eye: [-50, 10, 260] }, 1.5);
  assert.notEqual(Buffer.compare(encodePNG(C.warp(a, g)), encodePNG(C.warp(a, g2))), 0);
});
test("a pure red left panel never bleeds into the blue right panel", () => {
  const img = C.image(212, 160);
  for (let i = 0; i < img.data.length; i++) img.data[i] = i % 212 < 120 ? 0xff0000ff : 0xffff0000;
  const colors = new Set(C.view(img, s.pixels, s, {}, 750, 500).data);
  assert.deepEqual(colors, new Set([0, 0xffff0000, 0xff0000ff]));
});
test("PNG round trip, truncated inputs and checksum", () => {
  const a = poster(),
    p = encodePNG(a);
  assert.deepEqual(decodePNG(p), a);
  assert.throws(() => decodePNG(p.subarray(0, p.length - 1)));
  p[p.length - 18] ^= 1;
  assert.throws(() => decodePNG(p), /Corrupt/);
});
test("validate the dimensions, cap allocations and reject hidden faces", () => {
  assert.deepEqual(strictRig({ ...s, window: null }), s);
  for (let item of [
    { left: 0 },
    { right: "90" },
    { height: -1 },
    { eye: [400, 0, 8] },
    { eye: [0, 1, NaN] },
    { gap: [0, -1] },
    { bend: 177 },
    { pixels: [50, 75.2, 60] },
    { pixels: [4096, 4096, 8192] },
    { window: [-1, 20] },
    { preset: "test" },
  ])
    assert.throws(() => strictRig({ ...s, ...item }));
  assert.throws(() => strictRig({}));
  assert.throws(() => bundle({ ...s, window: [23, 22] }, null));
});
test("parse an untextured OBJ quad including relative indices", () => {
  const verts = "v 0 0 0\nv 1 0 0\nv 1 1 1\nv 0 1 1\n";
  const obj = C.parseOBJ(verts + "f -4 -3 -2 -1\n");
  assert.deepEqual(obj, C.parseOBJ(verts + "f 1/1 2/2 3/3 4/4\n"));
  assert.throws(() => C.parseOBJ(verts + "f 1 2 9"));
  assert.throws(() => C.parseOBJ("v 0 0 0"));
  assert.throws(() => C.parseOBJ("v Inf 2 4\n"));
  assert.equal(bundle(s, obj).strip.h, 160);
});
test("PDFs use real sheet sizes, a valid xref and an in-memory image", () => {
  for (const [paper, mm] of [
    ["a4", [297, 210]],
    ["letter", [279.4, 215.9]],
  ]) {
    const bytes = bundle(s, poster(), 0.1, paper).files.get("fold.pdf");
    const pdf = Buffer.from(bytes).toString("latin1");
    const b = pdf.match(/\/MediaBox \[0 0 ([\d.]+) ([\d.]+)\]/);
    assert.ok(b);
    for (let i = 0; i < 2; i++) assert.ok(Math.abs((+b[i + 1] * 25.4) / 72 - mm[i]) < 0.001);
    const off = Number(pdf.match(/startxref\n(\d+)/)[1]);
    assert.equal(pdf.slice(off, off + 4), "xref");
    const refs = pdf.slice(off).split("\n");
    for (let i = 1; i <= 7; i++)
      assert.ok(pdf.slice(Number(refs[i + 2].slice(0, 10))).startsWith(i + " 0 obj"));
    assert.match(pdf, /\/I 4 0 R/);
    assert.doesNotMatch(pdf, /\/Author|\/URI/);
  }
});
test("one command makes a paper proof, leaves prior work untouched and accepts new artwork", (t) => {
  const r = temp(t);
  run(r, ["--try", "--out", "card"]);
  const f = join(r, "card"),
    p = join(f, "strip.png");
  assert.deepEqual(readdirSync(f).sort(), ["fold.pdf", "preview.html", "rig.json", "strip.png"]);
  const html = readFileSync(join(f, "preview.html"), "utf8");
  assert.ok(html.includes("折出一片海") && !html.includes(r));
  const old = readFileSync(p);
  assert.equal(decodePNG(old).w, 2400);
  run(r, ["--out", "card"], false);
  assert.deepEqual(old, readFileSync(p));
  writeFileSync(join(r, "image.png"), encodePNG(poster()));
  writeFileSync(join(r, "venue.json"), JSON.stringify(s));
  run(r, ["--art", "image.png", "--rig", "venue.json", "--out", "fresh"]);
  assert.deepEqual(
    readFileSync(join(r, "fresh", "strip.png")),
    encodePNG(C.warp(poster(), C.geometry(s, 1.5))),
  );
});
test("consistent numbered PNG frames in filename order, no partial directories", (t) => {
  const r = temp(t);
  mkdirSync(join(r, "src"));
  writeFileSync(join(r, "venue"), JSON.stringify(s));
  const args = ["--art", "src", "--rig", "venue", "--out", "play"];
  writeFileSync(join(r, "src", "02.png"), encodePNG(C.image(70, 70)));
  writeFileSync(join(r, "src", "01.png"), encodePNG(poster()));
  run(r, args, false);
  assert.deepEqual(readdirSync(r).sort(), ["src", "venue"]);
  writeFileSync(join(r, "src", "02.png"), encodePNG(C.image(90, 60, 0xff336633)));
  run(r, args);
  const a = readFileSync(join(r, "play", "frames", "0000.png"));
  assert.deepEqual(a, readFileSync(join(r, "play", "strip.png")));
  assert.notDeepEqual(a, readFileSync(join(r, "play", "frames", "0001.png")));
  run(r, ["--rig", "venue", "--frames", "2", "--out", "ray"]);
  assert.equal(readdirSync(join(r, "ray", "frames")).length, 2);
});
test("bad switches leave no output behind", (t) => {
  const r = temp(t);
  for (const args of [
    ["--frames", "1"],
    ["--frames", "1000"],
    ["--bind", "127.0.0.1"],
    ["--pair", "--bind", "0.0.0.0"],
    ["--phase", "2"],
    ["--try", "--try"],
    ["--mcp", "--open"],
    ["--art"],
  ])
    run(r, args, false);
  assert.deepEqual(readdirSync(r), []);
});
test("MCP legacy and discover, optional notifications and malformed input", (t) => {
  const r = temp(t),
    line = (method, id, params) => ({ jsonrpc: "2.0", method, id, params });
  const data = [
    line("initialize", 1, { protocolVersion: "2025-11-25" }),
    line("notifications/initialized"),
    line("server/discover", 2),
    line("tools/list", 3),
    line("tools/call", 4, { name: "wrong" }),
    line("ping", 5),
  ];
  const answer = run(r, ["--mcp"], true, "x\n" + data.map((d) => JSON.stringify(d)).join("\n") + "\n")
    .stdout.trim()
    .split("\n")
    .map((s) => JSON.parse(s));
  assert.equal(answer[0].error.code, -32700);
  assert.equal(answer[1].result.protocolVersion, "2025-11-25");
  assert.equal(answer[2].result.resultType, "complete");
  assert.equal(answer[3].result.tools[0].name, "creaseray_render");
  assert.equal(answer[4].error.code, -32602);
  assert.deepEqual(answer[5].result, {});
  assert.deepEqual(readdirSync(r), []);
});
test("MCP pinned mode accepts a filename only and returns a preview", (t) => {
  const r = temp(t);
  writeFileSync(join(r, "stamp.png"), encodePNG(poster()));
  const opts = { out: join(r, "proofs"), assets: realpathSync(r), rig: s };
  const call = (args) =>
    dispatch(
      {
        id: 3,
        jsonrpc: "2.0",
        method: "tools/call",
        params: { name: "creaseray_render", arguments: args },
      },
      opts,
    ).result;
  for (const args of [
    {},
    { asset: "../stamp.png" },
    { rig: s, asset: "stamp.png" },
    { asset: "bad.js" },
    { asset: null },
  ])
    assert.equal(call(args).isError, true);
  if (process.platform !== "win32") {
    symlinkSync(join(r, "stamp.png"), join(r, "alias.png"));
    assert.equal(call({ asset: "alias.png" }).isError, true);
  }
  assert.ok(!existsSync(opts.out));
  const a = call({ asset: "stamp.png" });
  assert.equal(a.isError, undefined);
  assert.deepEqual(a.structuredContent, JSON.parse(a.content[0].text));
  assert.equal(a.content[1].mimeType, "image/png");
  assert.deepEqual(a.structuredContent.stripSize, [212, 160]);
  const b = call({ asset: "stamp.png" });
  assert.notEqual(a.structuredContent.folder, b.structuredContent.folder);
  assert.deepEqual(JSON.parse(readFileSync(join(b.structuredContent.folder, "rig.json"))), s);
});
test("loopback rehearsal serves just the in-memory preview and clock", { timeout: 25000 }, async (t) => {
  const r = temp(t);
  const cp = spawn(process.execPath, [script, "--pair"], {
    cwd: r,
    stdio: ["ignore", "pipe", "pipe"],
    env: { PATH: process.env.PATH },
  });
  t.after(() => cp.kill());
  const lines = createInterface({ input: cp.stdout });
  let url = "";
  for await (const line of lines)
    if (line.startsWith("Left ")) {
      url = line.split(/\s+/)[1].split("#")[0];
      break;
    }
  assert.match(url, /^http:\/\/127\.0\.0\.1:\d+\/[0-9a-f]{36}\/$/);
  assert.match(await (await fetch(url)).text(), /CreaseRay/);
  assert.ok(Number(await (await fetch(url + "time")).text()) > 0);
  for (const p of [new URL("/", url), url + "rig.json", url + "preview.html"])
    assert.equal((await fetch(p)).status, 404);
  assert.equal((await fetch(url, { method: "POST" })).status, 404);
  const result = once(cp, "exit");
  cp.kill();
  await result;
});

// Non-symmetric dimensions make a swapped width, axis or sign observable.
const namedRig = {
  left: 140, right: 76, height: 144, bend: 78,
  eye: { forward_mm: 456, right_mm: 26, up_mm: -34 },
  gap: { right_mm: 11, left_mm: 3.5 },
  pixels: { height: 160, left_width: 120, right_width: 92 },
};
const wire = (opts, method, params) =>
  dispatch({ jsonrpc: "2.0", method, id: 11, params }, opts).result;

test("tools/list describes closed named objects in real units", () => {
  const tool = wire({}, "tools/list").tools[0];
  const schema = tool.inputSchema.properties.rig;
  for (const [key, value] of Object.entries({ ...namedRig, window: { width_mm: 84, height_mm: 56 } })) {
    if (typeof value !== "object") continue;
    let def = schema.properties[key];
    if (key === "window") {
      assert.ok(def.anyOf.some((m) => m.type === "null"));
      def = def.anyOf.find((m) => m.type === "object");
    }
    assert.equal(def.type, "object");
    assert.equal(def.additionalProperties, false);
    assert.deepEqual(new Set(def.required), new Set(Object.keys(value)));
    assert.deepEqual(new Set(Object.keys(def.properties)), new Set(def.required));
  }
  assert.equal(schema.properties.eye.properties.forward_mm.minimum, 1);
  assert.equal(schema.properties.pixels.properties.height.type, "integer");
  assert.ok(!schema.required.includes("window"));
});

test("a saved rig, a named rig and explicit auto-fit give the same rays", () => {
  assert.deepEqual(strictRig({ ...namedRig, window: null }), s);
  const old = { ...s, window: [84, 56] };
  const obj = { ...namedRig, window: { height_mm: 56, width_mm: 84 } };
  assert.deepEqual(strictRig(obj), old);
  assert.deepEqual(strictRig(old), old);
  assert.deepEqual(strictRig({ ...obj, eye: s.eye }), old);
  assert.deepEqual(bundle(obj, poster()).files.get("strip.png"), bundle(old, poster()).files.get("strip.png"));
});

test("named MCP call writes the original file format and exact raster", (t) => {
  const r = temp(t);
  writeFileSync(join(r, "stamp.png"), encodePNG(poster()));
  const opts = { out: join(r, "out"), assets: realpathSync(r) };
  const render = (rig) => wire(opts, "tools/call", {
    name: "creaseray_render", arguments: { asset: "stamp.png", rig },
  });
  for (const window of [undefined, null, { height_mm: 56, width_mm: 84 }]) {
    const resp = render(window === undefined ? namedRig : { ...namedRig, window });
    assert.equal(resp.isError, undefined, resp.content[0].text);
    const { folder, splitAfter, stripSize } = resp.structuredContent;
    const old = window ? { ...s, window: [84, 56] } : s;
    assert.equal(splitAfter, 120);
    assert.deepEqual(stripSize, [212, 160]);
    assert.deepEqual(JSON.parse(readFileSync(join(folder, "rig.json"))), old);
    assert.deepEqual(readFileSync(join(folder, "strip.png")), bundle(old, poster()).files.get("strip.png"));
  }
});

test("MCP rejects positional, incomplete, misspelled or ambiguous measurements before writing", (t) => {
  const opts = { out: join(temp(t), "out") };
  for (const bad of [
    ...["pixels", "gap", "eye"].map((k) => ({ [k]: s[k] })),
    { pixels: { left_width: 120, height: 160 } },
    { pixels: { ...namedRig.pixels, height: 2.1 } },
    { pixels: { ...namedRig.pixels, width: 92 } },
    { pixels: { ...namedRig.pixels, right_width: "92" } },
    { gap: null }, { gap: { left_mm: 0, right: 0 } },
    { eye: { ...namedRig.eye, forward_mm: 0 } },
    { window: [84, 56] }, { window: { height_mm: 56 } },
  ]) {
    const result = wire(opts, "tools/call", {
      name: "creaseray_render", arguments: { rig: { ...namedRig, ...bad } },
    });
    assert.equal(result.isError, true);
  }
  assert.equal(existsSync(opts.out), false);
});

test("CLI --rig reads both file shapes, including a fixed physical window", (t) => {
  const r = temp(t);
  writeFileSync(join(r, "stamp.png"), encodePNG(poster()));
  const old = { ...s, window: [84, 56] };
  const obj = { ...namedRig, window: { height_mm: 56, width_mm: 84 } };
  for (const [dir, rig] of Object.entries({ named: obj, legacy: old })) {
    writeFileSync(join(r, dir + ".json"), JSON.stringify(rig));
    run(r, ["--rig", dir + ".json", "--art", "stamp.png", "--out", dir]);
    assert.deepEqual(JSON.parse(readFileSync(join(r, dir, "rig.json"))), old);
  }
  for (const file of ["strip.png", "fold.pdf", "preview.html"])
    assert.deepEqual(readFileSync(join(r, "named", file)), readFileSync(join(r, "legacy", file)));
});

// Synthetic colours make these checks independent of a photo library.
function medallion(alpha = false, transparentRGB = 0) {
  const raw = new Uint32Array(128 * 128).fill(alpha ? transparentRGB : 0xfffafafa);
  for (let y = 0; y < 128; y++)
    for (let x = 0; x < 128; x++) {
      const r = Math.hypot(x - 63.5, y - 63.5);
      if (r < 44) raw[y * 128 + x] = 0xff1c22eb;
      if (r < 9) raw[y * 128 + x] = 0xfffafafa; // enclosed light patch
    }
  return C.fromPixels(128, 128, raw);
}
const wall = { ...C.cityRig, pixels: [288, 180, 162] };

test("opaque studio shot keeps a white highlight inside a red silhouette", () => {
  const a = C.analyse(medallion());
  assert.ok(a.good && a.stable && !a.hasAlpha);
  assert.equal(a.alpha[0], 0);
  assert.equal(a.alpha[64 * 128 + 64], 1);
  const sc = C.studio(wall, medallion(), 508);
  assert.equal(sc.mode, "pop");
  const out = sc.draw(0.2);
  let over = 0,
    shadow = 0;
  for (let i = 0; i < out.data.length; i++) {
    if (!sc.bg.edge[i]) continue;
    const c = out.data[i],
      old = sc.bg.o.data[i];
    if ((c & 255) > 110 && (c & 255) > 2 * ((c >> 16) & 255)) over++;
    if (((old >> 16) & 255) - ((c >> 16) & 255) > 10) shadow++;
  }
  assert.ok(over > 190 && shadow > 50, [over, shadow].join(","));
  const p = C.renderStrip(sc, 0.2),
    q = C.renderStrip(sc, 0.2, wall.pixels, 0.64);
  assert.deepEqual([p.w, p.h], [468, 162]);
  assert.ok(p.data.some((v, i) => v !== q.data[i]));
});

test("alpha survives PNG roundtrip and hidden RGB cannot leave a fringe", () => {
  const a = medallion(true, 0x00ff0000),
    b = medallion(true, 0x0000ff00);
  const round = decodePNG(encodePNG(a, true));
  assert.deepEqual(round.rgba, a.rgba);
  assert.deepEqual(round.data, a.data);
  const p = C.studio(wall, round, 364),
    q = C.studio(wall, b, 364);
  assert.ok(p.matte.hasAlpha && p.mode === "pop");
  const frame = p.draw(0.5),
    out = q.draw(0.5).data;
  assert.ok(!frame.data.some((v, i) => v !== out[i]));
});

test("a marked keep and remove seed on the same shot stay on the right sides of the cut", () => {
  const a = medallion();
  const marks = [
    [1, 0.51, 0.31, 0.021],
    [-1, 0.05, 0.81, 0.021],
  ];
  const sc = C.studio(wall, a, 408, { mode: "pop", guides: { strokes: [marks] } });
  assert.equal(sc.matte.guided, true);
  const pick = ([, x, y]) => sc.matte.alpha[Math.floor(y * 128) * 128 + Math.floor(x * 128)];
  assert.ok(pick(marks[0]) > 0.9 && pick(marks[1]) < 0.1);
  assert.throws(() => C.settings({ guides: { strokes: [[[1, 2, 3, 0.02]]] } }));
});

test("panorama spans both panels, covers at least 75% and contains no unpainted holes", () => {
  const pic = C.image(378, 79);
  for (let y = 0, p = 0; y < pic.h; y++)
    for (let x = 0; x < pic.w; x++, p++)
      pic.data[p] = 0xff000000 | ((228 - ((x + y) % 32)) << 16) | ((108 + y) << 8) | (110 + (x % 98));
  for (const input of [
    wall,
    { ...C.facade, pixels: wall.pixels },
    { ...C.card, pixels: wall.pixels },
  ]) {
    const sc = C.studio(input, pic, 624);
    assert.equal(sc.mode, "portal");
    const { edge } = sc.bg,
      open = edge.reduce((sum, k) => sum + (k ? 0 : 1), 0);
    const win = C.warp(
      { w: sc.bg.w, h: sc.bg.h, data: Uint32Array.from(edge, (k) => (k ? 0xff000000 : 0xffffffff)) },
      sc.g,
    );
    const cover = win.data.reduce((sum, c) => sum + ((c & 255) > 127 ? 1 : 0), 0) / win.data.length;
    assert.ok(cover >= 0.75 && cover <= 0.9, String(cover));
    for (const dir of [-1, 0, 1]) {
      const frame = sc.draw(0.24, dir);
      let ink = 0;
      for (let i = 0; i < frame.data.length; i++)
        if (!edge[i] && frame.data[i] !== sc.bg.o.data[i]) ink++;
      assert.equal(ink, open);
    }
    const still = C.studio(input, pic, 480, { depth: 0, mode: "portal" });
    const ref = still.draw(0.02, 1);
    assert.deepEqual(still.draw(0.58, -1), ref);
  }
});

test("the six-second scene loops, without modifying its original photo", () => {
  for (const a of [null, medallion(), poster()]) {
    const b = a?.data.slice();
    const sc = C.studio(wall, a, 384);
    const p = sc.draw(0),
      q = sc.draw(0.5),
      loop = sc.draw(1).data;
    assert.ok(p.data.some((v, i) => v !== q.data[i]));
    assert.ok(!p.data.some((v, i) => v !== loop[i]));
    assert.deepEqual(a?.data, b);
  }
});

test("the thin axis turns a horizontal wavefront sheet toward the viewer", () => {
  const obj = C.parseOBJ("v -1 0 -1\nv -1 0 1\nv 1 0 1\nv 1 0 -1\nf 1 2 3 4\n");
  assert.equal(C.meshCamera(obj).front, "y");
  const a = C.studio(wall, obj, 378);
  assert.equal(a.mode, "mesh");
  const shot = a.draw(0.2);
  const b = C.studio(wall, obj, 378, { metal: "jade" }).draw(0.2);
  assert.ok(shot.data.filter((c, i) => c !== b.data[i]).length > shot.data.length * 0.08);
});

test("authoring choices cannot move a measured window or mutate an existing file", (t) => {
  const img = medallion(),
    rig = { ...wall, window: [980, 980] };
  const fixed = bundle(rig, img),
    fitted = bundle(rig, img, 0.2, "a4", { mode: "fit" });
  assert.equal(fixed.mode, "fit");
  assert.deepEqual(fixed.files.get("strip.png"), fitted.files.get("strip.png"));
  assert.throws(() => bundle(rig, img, 0.2, "a4", { mode: "pop" }));
  const dir = temp(t);
  for (const arg of [
    ["--key", "1.5"],
    ["--depth", "-1"],
    ["--metal", "glass"],
    ["--mode", "unknown"],
    ["--strength", "nan"],
    ["--mcp", "--rig", "file", "--wall"],
  ])
    run(dir, arg, false);
  assert.deepEqual(readdirSync(dir), []);
});

test("host chooses a photo batch, tool selects the file, every frame shares the rig", (t) => {
  const dir = temp(t);
  writeFileSync(join(dir, "token.png"), encodePNG(medallion()));
  writeFileSync(join(dir, "venue"), JSON.stringify(wall));
  const runTool = (cmd) => {
    const invocations = [{ asset: "token.png", mode: "fit" }, { asset: "token.png" }];
    const input =
      invocations
        .map((args, id) =>
          JSON.stringify({
            jsonrpc: "2.0",
            id,
            method: "tools/call",
            params: { name: "creaseray_render", arguments: args },
          }),
        )
        .join("\n") + "\n";
    const results = run(dir, cmd, true, input)
      .stdout.trim()
      .split("\n")
      .map((x) => JSON.parse(x).result);
    assert.ok(results[0].isError);
    assert.ok(!results[1].isError);
    return results[1].structuredContent;
  };
  const record = runTool([
    "--mcp",
    "--assets",
    ".",
    "--rig",
    "venue",
    "--mode",
    "auto",
    "--frames",
    "3",
  ]);
  assert.equal(record.frames, 3);
  assert.equal(record.splitAfter, 288);
  assert.deepEqual(record.stripSize, [468, 162]);
  const get = (f) => readFileSync(join(record.folder, f));
  assert.deepEqual(get("strip.png"), get("frames/0000.png"));
  assert.notDeepEqual(get("strip.png"), get("frames/0001.png"));
  assert.deepEqual(JSON.parse(get("rig.json")), wall);
  const html = get("preview.html").toString();
  assert.ok(html.includes("connect-src 'none'") && html.includes("6 秒三镜短片"));
  assert.ok(!html.includes("token.png") && !html.includes(dir));
  const venue = runTool(["--mcp", "--wall", "--assets", "."]);
  assert.deepEqual(venue.eyeMm, C.cityRig.eye);
  assert.deepEqual(venue.stripSize, [2496, 864]);
  run(dir, ["--art", "token.png", "--wall", "--out", "outside"]);
  assert.deepEqual(
    readFileSync(join(venue.folder, "strip.png")),
    readFileSync(join(dir, "outside", "strip.png")),
  );
});
test("a vertical subject survives a graded sky and stops at the ledge", () => {
  const w = 157,
    h = 288;
  const raw = new Uint32Array(w * h);
  for (let i = 0; i < h; i++)
    for (let j = 0; j < w; j++) {
      const v = Math.floor(35 + i * 0.68);
      const sky = 0xff000000 | ((v + 61) << 16) | ((v + 33) << 8) | v;
      const span = (i / h) ** 2 * w * 0.4 + 2;
      raw[i * w + j] =
        i > h * 0.76
          ? (j * 7) % 67 < 31
            ? 0xff00c53a
            : 0xff137320
          : i >= h * 0.1 && Math.abs(j - w / 2) < span
            ? 0xff104abc
            : sky;
    }
  const img = C.fromPixels(w, h, raw),
    scene = C.studio(wall, img, 481);
  assert.ok(scene.matte.skyline && scene.matte.anchored);
  assert.equal(scene.mode, "pop");
  assert.ok(scene.matte.bounds[1] < 0.12);
  // The upper end interrupts the frame, and the lower end terminates behind it.
  const shot = scene.draw(0.2);
  let top = 0,
    bottom = 0;
  for (let i = 0; i < shot.data.length; i++) {
    if (!scene.bg.edge[i] || shot.data[i] === scene.bg.o.data[i]) continue;
    if (i < shot.data.length / 2) top++;
    else bottom++;
  }
  assert.ok(top > 4);
  assert.equal(bottom, 0);
});
test("a cropped bust can emerge over the upper rim while a wide landscape keeps its horizon", () => {
  const w = 243,
    h = 221;
  const raw = new Uint32Array(w * h);
  for (let i = 0; i < h; i++)
    for (let j = 0; j < w; j++) {
      const v = 26 + Math.floor((100 * j) / w);
      const background = 0xff000000 | ((v + 87) << 16) | ((v + 20) << 8) | v;
      const head = (j / w - 0.5) ** 2 / 0.069 + (i / h - 0.385) ** 2 / 0.104 < 1;
      const neck = i / h > 0.5 && Math.abs(j / w - 0.5) < 0.14 + (i / h - 0.5) * 0.25;
      raw[i * w + j] = head || neck ? 0xff358ce5 : background;
    }
  const im = C.fromPixels(w, h, raw),
    auto = C.studio(wall, im, 474);
  assert.equal(auto.mode, "pop");
  assert.equal(auto.matte.anchored, true);
  const thing = C.studio(wall, im, 474, { mode: "portal" });
  assert.equal(thing.mode, "portal");
  assert.notDeepEqual(thing.draw(0.2).data, thing.draw(0.65).data);
  assert.equal(C.studio(wall, im, 474, { mode: "fit" }).draw(0.18), im);
});

test("a few translucent specks do not make an opaque silhouette a ready-made cutout", () => {
  const n = 220,
    src = new Uint32Array(n * n).fill(0xfff8fafb);
  for (let y = 30; y < 190; y++)
    for (let x = 32; x < 188; x++) if (x < 84 || x > 128 || y < 113) src[y * n + x] = 0xff11100b;
  for (let x = 0; x < 8; x++) src[9 * n + 5 + 4 * x] = 0xcceceff4;
  src[85 * n + 49] = 0x80000000;
  const art = C.fromPixels(n, n, src);
  const sc = C.studio(C.cityRig, art, 428);
  assert.equal(sc.mode, "pop");
  assert.equal(sc.matte.hasAlpha, false);
  assert.ok(sc.matte.backlight > 0.8);
  assert.ok(sc.matte.alpha[5] < 0.01 && sc.matte.alpha[90 * n + 135] > 0.98);
  assert.ok(sc.matte.alpha[154 * n + 107] < 0.01);
  // Even a small number of partially clear pixels inside the subject
  // still changes the rendered picture, independent of the edge model.
  src[85 * n + 49] = 0xff000000;
  const flat = C.studio(C.cityRig, C.fromPixels(n, n, src), 428).draw(0.2);
  const sample = sc.draw(0.2);
  assert.ok(sample.data.some((v, i) => v !== flat.data[i]));
});

test("a closed outline carries a shaded foreground across a two-tone sweep", () => {
  const n = 288,
    src = new Uint32Array(n * n);
  for (let y = 0, i = 0; y < n; y++)
    for (let x = 0; x < n; x++, i++) {
      const a = x / n - 0.5,
        b = y / n - 0.5,
        v = y / n;
      const r = Math.hypot(a / 0.414, b / 0.398);
      // The above and below sweeps are different hues. The left side
      // of the object is much darker than the sunlit right side.
      const paint =
        r < 1
          ? [75 + 177 * (a + 0.5), 39 + 87 * (a + 0.5), 6]
          : [18 + 81 * v, 103 + 97 * v, 51 + 72 * v];
      src[i] = (0xff000000 | paint[0] | (paint[1] << 8) | (paint[2] << 16)) >>> 0;
    }
  const pic = C.fromPixels(n, n, src),
    sc = C.studio(C.cityRig, pic, 460);
  assert.equal(sc.mode, "pop");
  assert.equal(sc.matte.closed, true);
  // Against the nominal ellipse, allow a small antialiasing band.
  let symmetricDiff = 0,
    area = 0;
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const solid = Math.hypot((x / n - 0.5) / 0.414, (y / n - 0.5) / 0.398) < 1;
      area += solid;
      symmetricDiff += solid !== sc.matte.alpha[y * n + x] > 0.5;
    }
  assert.ok(symmetricDiff / area < 0.045);
  const mark = [-1, 0.57, 0.49, 0.039];
  const corrected = C.studio(C.cityRig, pic, 460, {
    mode: "pop",
    guides: { prior: "outline", strokes: [[mark]] },
  });
  const hit = (x, y) => corrected.matte.alpha[Math.floor(y * n) * n + Math.floor(x * n)];
  assert.ok(hit(0.57, 0.49) < 0.05);
  assert.ok(hit(0.19, 0.6) > 0.9 && hit(0.06, 0.95) < 0.1);
});

test("a cluttered foreground with no distinct closed boundary stays in the portal", () => {
  const w = 264,
    h = 194,
    src = new Uint32Array(w * h);
  for (let y = 0, k = 0; y < h; y++)
    for (let x = 0; x < w; x++, k++) {
      const t = ((x >> 4) * 3 + (y >> 4) * 7) % 5,
        v = (x * 37 + y * 53) % 64;
      src[k] = (0xff000000 | (v + 47 * t) | ((251 - v - 19 * t) << 8) | ((y + 11 * t) << 16)) >>> 0;
    }
  const sc = C.studio(C.cityRig, C.fromPixels(w, h, src), 425);
  assert.equal(sc.mode, "portal");
  assert.notEqual(sc.matte.closed, true);
});

test("cleanNeuralMask drops floating specks and supports smooth foreground depth slicing", () => {
  const w = 120,
    h = 120,
    alpha = new Uint8Array(w * h),
    depth = new Uint8Array(w * h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      // Main foreground hero on the right half (depth 230)
      if (x >= 55 && x <= 100 && y >= 20 && y <= 100) {
        alpha[i] = 255;
        depth[i] = 230;
      }
      // Secondary deeper object attached on the left (depth 110)
      else if (x >= 25 && x < 55 && y >= 40 && y <= 95) {
        alpha[i] = 255;
        depth[i] = 110;
      }
      // Stray 4x4 floating speck near corner
      else if (x >= 2 && x <= 5 && y >= 2 && y <= 5) {
        alpha[i] = 255;
        depth[i] = 200;
      }
    }
  const clean = C.cleanNeuralMask(alpha, w, h, depth, 0);
  assert.equal(clean[3 * w + 3], 0, "stray corner speck removed");
  assert.equal(clean[60 * w + 80], 255, "main foreground hero preserved");
  assert.equal(clean[60 * w + 35], 255, "secondary region preserved when depthCut=0");

  const sliced = C.cleanNeuralMask(alpha, w, h, depth, 0.5);
  assert.equal(sliced[60 * w + 80], 255, "closer foreground hero stays opaque");
  assert.equal(sliced[60 * w + 35], 0, "deeper secondary background peeled away");
});

test("two-layer pop-out backdrop and neural depthMap drive subject and portal relief", () => {
  const w = 96,
    h = 96,
    fgRaw = new Uint32Array(w * h),
    bgRaw = new Uint32Array(w * h),
    depthMap = new Uint8Array(w * h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      bgRaw[i] = (0xff000000 | 30 | (180 << 8) | (90 << 16)) >>> 0;
      const inHero = Math.hypot(x - 48, y - 48) < 26;
      fgRaw[i] = inHero ? ((0xff000000 | 220 | (60 << 8) | (40 << 16)) >>> 0) : 0;
      depthMap[i] = inHero ? 235 : 40;
    }
  const asset = C.fromPixels(w, h, fgRaw);
  asset.backdrop = C.fromPixels(w, h, bgRaw);
  asset.depthMap = depthMap;
  asset.depthW = w;
  asset.depthH = h;

  const popWithBg = C.studio(C.cityRig, asset, 320, { mode: "pop", backdrop: true });
  const popNoBg = C.studio(C.cityRig, asset, 320, { mode: "pop", backdrop: false });
  const a = popWithBg.draw(0.2, 0).data;
  const b = popNoBg.draw(0.2, 0).data;
  let diffs = 0;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) diffs++;
  assert.ok(diffs > 500, "recessed photo backdrop visibly illuminates interior alcove");

  const portal = C.studio(C.cityRig, asset, 320, { mode: "portal" });
  assert.equal(portal.mode, "portal");
  // When asset.data holds full-colour background and asset.rgba holds a cutout, Portal must render asset.data (not black cutout voids)
  asset.data = bgRaw.slice();
  const portalFull = C.studio(C.cityRig, asset, 320, { mode: "portal" }).draw(0.2, 0).data;
  let greenPx = 0;
  for (let i = 0; i < portalFull.length; i++) {
    const g = (portalFull[i] >> 8) & 255;
    const r = portalFull[i] & 255;
    if (g > r + 40) greenPx++;
  }
  assert.ok(greenPx > 5000, "portal mode uses full-colour asset.data even when neural cutout asset.rgba is attached");
});

test("onlineAI CSP is strictly opt-in and exported offline HTML stays connect-src none", () => {
  const offline = documentHTML(C.cityRig, null, 0.2, "a4");
  const online = documentHTML(C.cityRig, null, 0.2, "a4", {}, { onlineAI: true });
  const csp = (doc) => doc.match(/<meta http-equiv="Content-Security-Policy" content="([^"]+)">/)?.[1] || "";
  assert.ok(csp(offline).includes("connect-src 'none'"));
  assert.ok(!csp(offline).includes("https://huggingface.co"));
  assert.ok(csp(online).includes("https://huggingface.co"));
  assert.ok(online.includes("connect-src 'none'"), "embedded repack offline layout stays air-gapped");
});

test("cleanNeuralMask runs fast on 512px mask and applies manual Refine keep/remove strokes", () => {
  const w = 512,
    h = 384,
    alpha = new Uint8Array(w * h),
    depth = new Uint8Array(w * h);
  for (let y = 60; y < 320; y++) {
    for (let x = 140; x < 380; x++) {
      alpha[y * w + x] = 255;
      depth[y * w + x] = x > 240 ? 220 : 120;
    }
  }
  const t0 = performance.now();
  const strokes = [
    [[-1, 0.35, 0.5, 0.04]], // remove left attachment
    [[1, 0.1, 0.5, 0.04]], // keep missed detail on far left
  ];
  const out = C.cleanNeuralMask(alpha, w, h, depth, 0.25, strokes, w, h);
  const dt = performance.now() - t0;
  assert.ok(dt < 60, `cleanNeuralMask took ${dt.toFixed(1)}ms (expected fast O(N))`);
  assert.equal(out[192 * w + Math.round(0.35 * w)], 0, "remove stroke erased target pixel");
  assert.ok(out[192 * w + Math.round(0.1 * w)] > 200, "keep stroke restored detail pixel");
});

test("neuralAlpha preserves unpremultiplied edge colour without halo and keeps Fit/Portal full colour", () => {
  const w = 128,
    h = 128,
    raw = new Uint32Array(w * h),
    mask = new Uint8Array(w * h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      raw[i] = (0xff000000 | 140 | (95 << 8) | (55 << 16)) >>> 0; // warm fur brown
      const d = Math.hypot(x - 64, y - 64);
      mask[i] = d < 32 ? 255 : d < 42 ? Math.round(((42 - d) / 10) * 255) : 0;
    }
  const asset = C.fromPixels(w, h, raw);
  asset.neuralAlpha = { w, h, data: mask };
  const pop = C.studio(C.cityRig, asset, 320, { mode: "pop" });
  assert.equal(pop.matte.neural, true);
  const frame = pop.draw(0.2, 0).data;
  // Ensure no semi-transparent fur edge pixel was blown out to pure white (255,255,255)
  let blownWhite = 0;
  for (let i = 0; i < frame.length; i++) {
    const r = frame[i] & 255,
      g = (frame[i] >> 8) & 255,
      b = (frame[i] >> 16) & 255;
    if (r > 245 && g > 245 && b > 245) blownWhite++;
  }
  assert.ok(blownWhite < 200, `too many blown-out white edge pixels: ${blownWhite}`);
  const fit = C.studio(C.cityRig, asset, 320, { mode: "fit" }).draw(0.2, 0);
  assert.equal(fit.data[0], raw[0], "Fit mode preserves unmodified original pixel");
});

test("evalNeuralHero approves compact solid subjects, rejects fragmented lattices & corner slabs, and Auto respects it", () => {
  const w = 160,
    h = 160;
  const solid = new Uint8Array(w * h);
  for (let y = 30; y < 130; y++)
    for (let x = 50; x < 110; x++) solid[y * w + x] = 255;
  const sRes = C.evalNeuralHero(solid, w, h);
  assert.equal(sRes.heroReady, true, "compact hero passes quality gate");

  // Single-bottom-edge cropped portrait still passes Auto Pop-out
  const portrait = new Uint8Array(w * h);
  for (let y = 40; y < h; y++)
    for (let x = 55; x < 105; x++) portrait[y * w + x] = 255;
  const pRes = C.evalNeuralHero(portrait, w, h);
  assert.equal(pRes.heroReady, true, "cropped single-bottom-edge portrait passes");

  // Giant corner-anchored café table slab touching bottom + right edges fails Pop-out gate
  const slab = new Uint8Array(w * h);
  for (let y = 60; y < h; y++)
    for (let x = 60; x < w; x++) slab[y * w + x] = 255;
  const slabRes = C.evalNeuralHero(slab, w, h);
  assert.equal(slabRes.heroReady, false, "large corner-anchored slab routes to Portal");

  // Fragmented spoked lattice / sprawling foliage with high perimeter & holes
  const lattice = new Uint8Array(w * h);
  for (let y = 4; y < 156; y++)
    for (let x = 4; x < 156; x++)
      if ((x % 8 < 2) || (y % 8 < 2)) lattice[y * w + x] = 255;
  const lRes = C.evalNeuralHero(lattice, w, h);
  assert.equal(lRes.heroReady, false, "fragmented lattice auto-routes to full-scene Portal");

  // Verify C.studio(..., { mode: "auto" }) routes non-hero neural masks to Portal (even when clicked after Fit!)
  const raw = new Uint32Array(w * h).fill(0xff445566);
  const assetLattice = C.fromPixels(w, h, raw);
  assetLattice.neuralAlpha = { w, h, data: lattice };
  assert.equal(C.studio(C.cityRig, assetLattice, 320, { mode: "auto" }).mode, "portal", "Auto keeps lattice in Portal");

  const assetSlab = C.fromPixels(w, h, raw);
  assetSlab.neuralAlpha = { w, h, data: slab };
  assert.equal(C.studio(C.cityRig, assetSlab, 320, { mode: "auto" }).mode, "portal", "Auto keeps corner slab in Portal");

  const assetHero = C.fromPixels(w, h, raw);
  assetHero.neuralAlpha = { w, h, data: solid };
  assert.equal(C.studio(C.cityRig, assetHero, 320, { mode: "auto" }).mode, "pop", "Auto routes clean hero to Pop-out");

  // Ensure no stale version string remains in built HTML
  const html = documentHTML(C.cityRig, null, 0.2, "a4", {}, { onlineAI: true });
  assert.ok(!html.includes("CreaseRay 0.2"), "no stale CreaseRay 0.2 string in help dialog");
});
