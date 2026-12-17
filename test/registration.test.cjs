const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { NodeHelpers } = require("n8n-workflow");
const { BytePlusApi } = require("../dist/credentials/BytePlusApi.credentials.js");
const { node } = require("./helpers.cjs");

const credential = new BytePlusApi();
const registration = credential.properties.find((p) => p.name === "registrationNotice");

test("credential form and setup guides share the same BytePlus signup and API-key links", () => {
  assert.equal(registration.type, "notice");
  assert.equal(credential.properties[0], registration);
  const urls = Array.from(
    registration.displayName.matchAll(/href="([^"]+)"/g),
    (match) => new URL(match[1]),
  );
  assert.deepEqual(
    urls.map((url) => url.pathname),
    ["/auth/signup/", "/ark/region:ap-southeast-1/apiKey"],
  );
  for (const url of urls) {
    assert.equal(url.origin, "https://console.byteplus.com");
    assert.deepEqual(
      [...url.searchParams],
      [
        ["utm_source", "SFCRM"],
        ["utm_content", "8a45f4d6-85ff-e67d-2f68-dd2be72ea3a5"],
      ],
    );
  }
  for (const guide of ["../README.md", "../examples/seedance-product-video/README.md"]) {
    const contents = readFileSync(require.resolve(guide), "utf8");
    for (const url of urls) {
      assert.ok(
        contents.includes(`](${url.href})`),
        `Missing invitation link for ${url.pathname} in ${guide}`,
      );
    }
  }
});

test("the node shows the signup link before Resource on every operation that uses a credential", () => {
  const { properties, credentials, version } = node.description;
  const notice = properties.find((p) => p.name === "accountNotice");
  assert.ok(notice, "New users need a visible signup link before opening credential setup");
  assert.equal(notice.type, "notice");
  assert.equal(notice.default, "");
  assert.ok(properties.indexOf(notice) < properties.findIndex((p) => p.name === "resource"));
  const [signup] = registration.displayName.match(/<a [^>]+>Sign up for BytePlus ↗<\/a>/g) ?? [];
  assert.ok(signup, "The credential window needs a visible signup link");
  assert.match(signup, /href="https:\/\/console\.byteplus\.com\/auth\/signup\/\?/);
  assert.match(signup, /target="_blank"/);
  assert.match(signup, /rel="noopener noreferrer"/);
  assert.ok(notice.displayName.includes(signup));
  assert.equal(credentials[0].name, credential.name);
  for (const typeVersion of version) {
    for (const field of properties.filter((p) => p.name === "operation")) {
      const [resource] = field.displayOptions.show.resource;
      for (const { value: operation } of field.options) {
        const params = { resource, operation };
        const visible = (prop) =>
          NodeHelpers.displayParameter(params, prop, { typeVersion }, node.description);
        assert.equal(visible(notice), visible(credentials[0]), `${resource} / ${operation}`);
        assert.equal(visible(notice), operation !== "prepareSeed3D");
      }
    }
  }
});
