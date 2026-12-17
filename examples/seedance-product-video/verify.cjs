// Offline structure checks. No n8n installation, network or credentials needed.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

for (const edition of ['native', 'cloud']) {
  const file = path.join(__dirname, 'seedance-product-' + edition + '.json');
  const workflow = JSON.parse(fs.readFileSync(file, 'utf8'));
  const nodes = Object.fromEntries(workflow.nodes.map(n => [n.name, n]));
  const byName = name => {
    assert(nodes[name], 'Missing node ' + name);
    return nodes[name];
  };
  const exits = name => workflow.connections[name]?.main ?? [];
  const destinations = (name, branch) => exits(name)[branch]?.map(e => e.node) ?? [];
  const reachable = (name, seen = new Set()) => {
    if (seen.has(name)) return seen;
    byName(name);
    seen.add(name);
    for (const e of exits(name).flat()) reachable(e.node, seen);
    return seen;
  };
  const start = 'Submit a product photo';
  const submit = 'Create one video';
  const read = 'Check the same task';
  const pause = 'Pause between checks';
  const gate = 'Is the clip ready?';
  const receipt = 'Keep the task ID';
  const download = 'Download the MP4';
  const choice = 'New clip or task ID?';
  const model = 'dreamina-seedance-2-5-flash-261115';

  assert.equal(workflow.active, false);
  assert.deepEqual(workflow.pinData, {});
  assert.equal(Object.keys(nodes).length, workflow.nodes.length, 'Duplicate node names');
  assert.equal(new Set(workflow.nodes.map(n => n.id)).size, workflow.nodes.length, 'Duplicate node IDs');
  assert.equal(byName(start).parameters.authentication, 'basicAuth');
  assert.equal(workflow.settings.executionTimeout, 1200);
  const network = workflow.nodes.filter(n => /[.](httpRequest|bytePlus)$/.test(n.type));
  assert.deepEqual(network.map(n => n.name).sort(), [submit, read, download].sort());
  for (const {name, parameters} of network) {
    assert(!parameters.sendHeaders && !parameters.headerParameters, 'Unexpected headers on ' + name);
    assert(!parameters.additionalOptions?.callbackUrl, 'Unexpected external callback on ' + name);
  }
  const connected = reachable(start);
  for (const n of workflow.nodes) {
    assert(!n.credentials, 'Exported credential on ' + n.name);
    assert(!n.disabled && !n.retryOnFail);
    if (!n.type.endsWith('.stickyNote')) assert(connected.has(n.name));
  }
  assert.deepEqual(destinations(start, 0), [choice]);
  assert.deepEqual(destinations(choice, 0), [edition === 'native' ? submit : 'Read the first frame']);
  assert.deepEqual(destinations(choice, 1), [receipt]);
  assert.deepEqual(destinations(choice, 2), ['Explain the input rules']);
  assert.deepEqual(destinations(submit, 0), [receipt]);
  assert.deepEqual(destinations(receipt, 0), ['Task ID received?']);
  assert.deepEqual(destinations('Task ID received?', 0), [read]);
  assert.deepEqual(destinations('Task ID received?', 1), ['Avoid a second charge']);
  assert.deepEqual(destinations(pause, 0), [read]);
  assert.deepEqual(destinations(read, 0), [gate]);
  assert.deepEqual(destinations(gate, 0), [download]);
  assert.deepEqual(destinations(gate, 1), [pause]);
  assert.deepEqual(destinations(gate, 2), ['Show the task receipt']);
  assert.deepEqual(destinations(download, 0), ['Video file received?']);
  assert.deepEqual(destinations('Video file received?', 0), ['Preview the clip']);
  assert.deepEqual(destinations('Video file received?', 1), ['Recover the download']);
  assert(!reachable(receipt).has(submit), 'Recovery must never submit another video');
  assert(!reachable('Explain the input rules').has(submit));
  assert.equal(byName(download).parameters.authentication, 'none');
  assert.equal(byName(download).parameters.options.redirect.redirect.followRedirects, false);
  assert.equal(byName(download).parameters.options.response.response.outputPropertyName, 'video');

  const create = byName(submit).parameters;
  const check = byName(read).parameters;
  if (edition === 'native') {
    for (const name of [submit, read]) {
      assert.equal(byName(name).type, 'n8n-nodes-byteplus.bytePlus');
      assert.equal(byName(name).typeVersion, 2);
    }
    assert.equal(create.operation, 'generateVideo');
    assert.equal(create.model, model);
    assert.equal(create.generateAudio, false);
    assert.equal(create.additionalOptions.waitForCompletion, false);
    assert.equal(create.duration, 6);
    assert.equal(create.imageUrl, 'binary:photo');
    assert.equal(check.operation, 'getVideoTask');
  } else {
    assert.deepEqual(destinations('Read the first frame', 0), [submit]);
    assert.equal(create.method, 'POST');
    assert(create.jsonBody.includes(model) && create.jsonBody.includes('duration:6,'));
    assert(create.jsonBody.includes('generate_audio:false'));
    assert.equal(check.method, 'GET');
    assert.equal(create.url, 'https://ark.ap-southeast.bytepluses.com/api/v3/contents/generations/tasks');
    assert.equal(check.url, "={{ '" + create.url + "/' + $('Keep the task ID').first().json.taskId }}");
    for (const p of [create, check]) {
      assert.equal(p.authentication, 'predefinedCredentialType');
      assert.equal(p.nodeCredentialType, 'bytePlusApi');
      assert.equal(p.options.redirect.redirect.followRedirects, false);
    }
  }
  assert(JSON.stringify(check).includes("$('Keep the task ID').first().json.taskId"));
  const timing = byName(pause).parameters;
  assert.equal(timing.unit, 'seconds');
  assert.equal(timing.amount, '={{ $runIndex === 0 ? 15 : 75 }}');
  const condition = byName(gate).parameters.rules.values[1].conditions.conditions[0].leftValue;
  assert(condition.includes('$runIndex < 12'));
  assert(condition.includes(' < 825000'));
  console.log(edition + ' passed. The lookup loop cannot reach generation.');
}
