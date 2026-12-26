import assert from 'node:assert/strict';

/** Keep evidence local and avoid inherited enterprise proxy or gate policy settings. */
export function localEnvironment(parent) {
  const blocked=new Set(['CI','NODE_OPTIONS','NODE_PATH','NODE_USE_ENV_PROXY','HTTP_PROXY','HTTPS_PROXY','ALL_PROXY','NO_PROXY','GH_TOKEN','TF_BUILD','CIRCLECI']);
  const prefixes=['OKPROOF_','DEMO_','GITHUB_','NODE_TEST_','CI_','GITLAB_','CIRCLE_','BITBUCKET_','BUILD_','SYSTEM_','AZURE_'];
  return Object.fromEntries(Object.entries(parent).filter(([raw])=>{
    const key=raw.toUpperCase(); // Windows environment keys are case-insensitive.
    return !blocked.has(key)&&!prefixes.some(prefix=>key.startsWith(prefix));
  }));
}
/** Count actual parsed, uniquely tagged native outcomes, not runner-specific footer comments. */
export function nativeCounts(outcomes) {
  const counts={tests:0,pass:0,fail:0,skipped:0};
  const ids=new Set();
  const allowed=new Set(['tenant-boundary','deterministic-allocation','idempotency','optimistic-revision','emergency-kill','audit-history']);
  for(const row of outcomes){
    const id=/\[okproof:701\.([a-z-]+)\]/.exec(row.title)?.[1];
    assert.ok(id&&allowed.has(id)&&!ids.has(id),'unexpected or duplicate native test identity');
    ids.add(id);
    assert.ok(['passed','failed','skipped'].includes(row.status),'unexpected native testcase status');
    counts.tests++;
    if(row.status==='passed')counts.pass++;
    else if(row.status==='failed')counts.fail++;
    else counts.skipped++;
  }
  return counts;
}
