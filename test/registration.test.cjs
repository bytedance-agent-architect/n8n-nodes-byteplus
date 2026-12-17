const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { BytePlusApi } = require("../dist/credentials/BytePlusApi.credentials.js");

test("signup and API-key links use the n8n sales invitation in the credential form and README", () => {
  const notice = new BytePlusApi().properties.find((p) => p.name === "registrationNotice");
  const urls = Array.from(notice.displayName.matchAll(/href="([^"]+)"/g), (match) => new URL(match[1]));
  const readme = readFileSync(require.resolve("../README.md"), "utf8");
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
    assert.ok(readme.includes(`](${url.href})`));
  }
});
