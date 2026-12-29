import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { resolve, dirname } from 'node:path';

const documents = ['README.md','README.zh-CN.md','CONTRIBUTING.md','CHANGELOG.md',
  'docs/api.md','docs/geometry.md','docs/yards.md','docs/tandem.md','docs/provenance.md'];

test('relative documentation links and diagrams exist',()=>{
  for(const name of documents) {
    const body = readFileSync(name,'utf8');
    for(const match of body.matchAll(/\]\(([^)]+)\)/g)){
      if (/^(https?:|#)/.test(match[1])) continue;
      const dest = resolve(dirname(name),match[1].split('#')[0]);
      assert.ok(existsSync(dest),name+' → '+match[1]);
    }
  }
});
for (const [name,expected] of [
  ['docs/tandem.md',['9 tandem 3\n16 conflict 0\n24 independent 3']],
  ['README.md',['curved_wye 7.96 1']],
  ['README.zh-CN.md',['curved_wye 7.96 1']],
  ['docs/api.md',['8 0','0 1 true true','0 true','true 3\nfalse motion-conflict,flange-blocked']],
]) test('the runnable examples in '+name,()=>{
  const examples=[...readFileSync(name,'utf8').matchAll(/```js\r?\n([\s\S]*?)```/g)];
  assert.equal(examples.length,expected.length);
  examples.forEach((m,i)=>{
    const actual=execFileSync(process.execPath,['--input-type=module'],{input:m[1],encoding:'utf8'});
    assert.equal(actual.trim(),expected[i]);
  });
});
