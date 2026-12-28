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
import { C, bundle, encodePNG, decodePNG, dispatch, strictRig } from "./creaseray.mjs";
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
