const assert = require("node:assert/strict");
const os = require("node:os");
const path = require("node:path");
const test = require("node:test");
const fs = require("fs-extra");
const { onPostBuild } = require("../gatsby-node");

async function site(t) {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), "redirects-"));
  t.after(() => fs.remove(directory));
  const output = path.join(directory, "public/.htaccess");
  return {
    output,
    source: path.join(directory, "static/.htaccess"),
    async build(redirects, options = {}) {
      const store = { getState: () => ({ program: { directory }, redirects }) };
      await onPostBuild({ store }, options);
      return fs.readFile(output, "utf8");
    },
  };
}

const redirect = { fromPath: "/old", toPath: "/new", isPermanent: true };

test("rebuilding without a static file replaces the previous redirects", async (t) => {
  const { build } = await site(t);
  const first = await build([redirect]);
  assert.ok(first.includes("RewriteRule ^old/?$ /new/ [R=301,L]"));
  assert.equal(await build([redirect]), first);
  const changed = await build([{ ...redirect, toPath: "/next" }]);
  assert.ok(changed.includes("/next/"));
  assert.ok(!changed.includes("/new/"));
  assert.ok(!(await build([])).includes("RewriteRule"));
});

test("static rules precede the redirects and the template stays unchanged", async (t) => {
  const { source, build } = await site(t);
  const rules = "Options -Indexes";
  await fs.outputFile(source, rules);
  const options = { prefix: "RewriteEngine On", suffix: "# Done" };
  const first = await build([redirect], options);
  assert.ok(first.startsWith(rules + "\n"));
  assert.ok(first.includes("RewriteEngine On\nRewriteRule ^old/?$ /new/ [R=301,L]\n# Done"));
  assert.equal(await build([redirect], options), first);
  assert.equal(await fs.readFile(source, "utf8"), rules);
});

test("rebuilding keeps public rules on both sides of the redirects", async (t) => {
  const { output, build } = await site(t);
  await fs.outputFile(output, "# Before\n");
  const first = await build([redirect]);
  await fs.appendFile(output, "# After\n");
  assert.equal(await build([redirect]), first + "# After\n");
});

test("an incomplete block cannot absorb unrelated rules", async (t) => {
  const { output, build } = await site(t);
  const rules = "# BEGIN gatsby-plugin-htaccess-redirects\nOptions -Indexes\n";
  await fs.outputFile(output, rules);
  await assert.rejects(build([redirect]), /markers/);
  assert.equal(await fs.readFile(output, "utf8"), rules);
});
